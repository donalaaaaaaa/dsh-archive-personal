use std::cell::RefCell;
use std::fs::File;
use std::io::{self, BufRead, BufReader, BufWriter, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::OnceLock;

use memchr::{memchr, memchr_iter, memmem};
use serde::Deserialize;

use crate::core::types::{MessageRole, SessionHeader, TextMessage};

pub const ZSTD_MAGIC: u32 = 0xfd2f_b528;
const MAX_ZSTD_DECOMPRESS_BYTES: usize = 128 * 1024 * 1024;

static USER_MSG_FINDER: OnceLock<memmem::Finder<'static>> = OnceLock::new();
static ASSISTANT_MSG_FINDER: OnceLock<memmem::Finder<'static>> = OnceLock::new();

#[inline]
fn user_finder() -> &'static memmem::Finder<'static> {
    USER_MSG_FINDER.get_or_init(|| memmem::Finder::new(b"\"user/message\""))
}

#[inline]
fn assistant_finder() -> &'static memmem::Finder<'static> {
    ASSISTANT_MSG_FINDER.get_or_init(|| memmem::Finder::new(b"\"assistant/message\""))
}

thread_local! {
    static ZSTD_DECOMPRESSOR: RefCell<zstd::bulk::Decompressor<'static>> = RefCell::new(
        zstd::bulk::Decompressor::new().expect("zstd decompressor init")
    );
}

#[derive(Deserialize)]
struct RawEventLine<'a> {
    #[serde(rename = "type", borrow)]
    kind: &'a str,
    seq: u64,
    #[serde(default)]
    data: Option<RawEventData>,
}

#[derive(Deserialize)]
struct RawEventData {
    #[serde(default)]
    message: Option<RawMessageBody>,
    #[serde(default)]
    content: Option<RawContent>,
    #[serde(default)]
    source: Option<RawSource>,
}

#[derive(Deserialize)]
struct RawMessageBody {
    #[serde(default)]
    content: Option<RawContent>,
    #[serde(default)]
    source: Option<RawSource>,
}

#[derive(Deserialize)]
struct RawSource {
    #[serde(default)]
    kind: Option<String>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum RawContent {
    Text(String),
    Blocks(Vec<RawContentBlock>),
}

#[derive(Deserialize)]
struct RawContentBlock {
    #[serde(rename = "type", default)]
    kind: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

fn extract_message_from_line(line: &[u8]) -> Option<TextMessage> {
    let ev: RawEventLine<'_> = serde_json::from_slice(line).ok()?;
    let role = match ev.kind {
        "user/message" => MessageRole::User,
        "assistant/message" => MessageRole::Assistant,
        _ => return None,
    };
    let data = ev.data?;
    let (content, source) = if let Some(msg) = data.message {
        (msg.content, msg.source)
    } else {
        (data.content, data.source)
    };
    if role == MessageRole::User {
        if let Some(src) = source {
            if let Some(k) = src.kind.as_deref() {
                if !k.is_empty() && k != "user" {
                    return None;
                }
            }
        }
    }
    let text = match content? {
        RawContent::Text(s) => s,
        RawContent::Blocks(blocks) => {
            let mut joined = String::new();
            for b in blocks {
                if b.kind.as_deref() == Some("text") {
                    if let Some(t) = b.text {
                        if !joined.is_empty() {
                            joined.push('\n');
                        }
                        joined.push_str(&t);
                    }
                }
            }
            joined
        }
    };
    if text.trim().is_empty() {
        return None;
    }
    Some(TextMessage {
        seq: ev.seq,
        role,
        text,
    })
}

/// Validates the first JSONL header line and parses only `user/message` / `assistant/message` lines
/// via SIMD byte scanning — skipping 85%–95% of tool/reasoning lines with zero allocation.
pub fn extract_conversation_from_jsonl_bytes(raw: &[u8]) -> Option<(SessionHeader, Vec<TextMessage>)> {
    let first_nl = memchr(b'\n', raw);
    let header_slice = match first_nl {
        Some(idx) => &raw[..idx],
        None => raw,
    };
    let header_trimmed = trim_ascii_whitespace(header_slice);
    if !header_trimmed.starts_with(b"{") {
        return None;
    }
    let header: SessionHeader = serde_json::from_slice(header_trimmed).ok()?;
    if header.id.is_empty() && header.kind.as_deref() != Some("session/header") {
        return None;
    }

    let Some(nl_idx) = first_nl else {
        return Some((header, Vec::new()));
    };
    let rest = &raw[nl_idx + 1..];
    let uf = user_finder();
    let af = assistant_finder();

    let mut messages = Vec::with_capacity(16);
    let mut start = 0usize;
    for end in memchr_iter(b'\n', rest) {
        if end > start {
            let line = &rest[start..end];
            if uf.find(line).is_some() || af.find(line).is_some() {
                if let Some(msg) = extract_message_from_line(line) {
                    messages.push(msg);
                }
            }
        }
        start = end + 1;
    }
    if start < rest.len() {
        let line = &rest[start..];
        if uf.find(line).is_some() || af.find(line).is_some() {
            if let Some(msg) = extract_message_from_line(line) {
                messages.push(msg);
            }
        }
    }
    Some((header, messages))
}

#[inline]
fn trim_ascii_whitespace(mut s: &[u8]) -> &[u8] {
    while let Some(&first) = s.first() {
        if first.is_ascii_whitespace() {
            s = &s[1..];
        } else {
            break;
        }
    }
    while let Some(&last) = s.last() {
        if last.is_ascii_whitespace() {
            s = &s[..s.len() - 1];
        } else {
            break;
        }
    }
    s
}

/// Scans the exact byte range of the first ZSTD frame in `buf` without decompressing anything.
pub fn scan_first_zstd_frame(buf: &[u8]) -> Result<(usize, usize), String> {
    if buf.len() < 4 {
        return Err("会话工件数据过短，无法读取 zstd 头部".to_string());
    }
    let magic = u32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]);
    if magic != ZSTD_MAGIC {
        return Err("会话工件不是合法的 zstd 格式".to_string());
    }
    let mut offset = 4usize;
    if offset >= buf.len() {
        return Err("会话工件 zstd 帧不完整".to_string());
    }
    let desc = buf[offset];
    offset += 1;
    if (desc & 0x18) != 0 {
        return Err("zstd 帧包含保留位".to_string());
    }
    let fcs = desc >> 6;
    let single = (desc & 0x20) != 0;
    let checksum = (desc & 0x04) != 0;
    let dict = desc & 0x03;
    let header_bytes = (if single { 0usize } else { 1 })
        + (if dict == 3 { 4 } else { dict as usize })
        + (if fcs == 0 {
            if single { 1 } else { 0 }
        } else {
            1usize << fcs
        });
    if buf.len() - offset < header_bytes {
        return Err("zstd 头部被截断".to_string());
    }
    offset += header_bytes;
    loop {
        if buf.len() - offset < 3 {
            return Err("zstd 块结构截断".to_string());
        }
        let bh = (buf[offset] as u32)
            | ((buf[offset + 1] as u32) << 8)
            | ((buf[offset + 2] as u32) << 16);
        offset += 3;
        let bt = (bh >> 1) & 0x03;
        if bt == 0x03 {
            return Err("zstd 包含未知保留块类型".to_string());
        }
        let size = if bt == 0x01 { 1 } else { (bh >> 3) as usize };
        if buf.len() - offset < size {
            return Err("zstd 块负载被截断".to_string());
        }
        offset += size;
        if (bh & 1) != 0 {
            break;
        }
    }
    if checksum {
        if buf.len() - offset < 4 {
            return Err("zstd 校验和被截断".to_string());
        }
        offset += 4;
    }
    Ok((0, offset))
}

/// Decompresses all concatenated zstd frames in `src` using a thread-local reusable decompressor.
pub fn decompress_zstd_all(src: &[u8]) -> io::Result<Vec<u8>> {
    if src.len() < 4 || u32::from_le_bytes([src[0], src[1], src[2], src[3]]) != ZSTD_MAGIC {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "invalid zstd magic"));
    }
    // Streaming zstd decoder handles multi-frame concatenated zstd streams natively.
    let mut decoder = zstd::stream::read::Decoder::new(src)?;
    let mut out = Vec::with_capacity(src.len().saturating_mul(3).min(4 * 1024 * 1024));
    let mut handle = (&mut decoder).take(MAX_ZSTD_DECOMPRESS_BYTES as u64);
    handle.read_to_end(&mut out)?;
    Ok(out)
}

/// Decompresses a single zstd frame fast via thread-local bulk decompressor, falling back to stream decoder.
pub fn decompress_single_zstd_frame(frame: &[u8]) -> io::Result<Vec<u8>> {
    ZSTD_DECOMPRESSOR.with(|cell| {
        let mut dctx = cell.borrow_mut();
        let cap = (frame.len().saturating_mul(4)).clamp(4096, 4 * 1024 * 1024);
        match dctx.decompress(frame, cap) {
            Ok(v) => Ok(v),
            Err(_) => decompress_zstd_all(frame),
        }
    })
}

/// Compresses a single zstd frame with checksum enabled (matches DSH `ZSTD_c_checksumFlag: 1`).
pub fn compress_zstd_frame_with_checksum(data: &[u8]) -> io::Result<Vec<u8>> {
    let mut encoder = zstd::stream::write::Encoder::new(Vec::with_capacity(data.len() / 2 + 64), 3)?;
    encoder.include_checksum(true)?;
    encoder.write_all(data)?;
    encoder.finish()
}

/// Fast header-only read from disk without reading or decompressing the entire transcript!
pub fn read_session_header_from_file(path: &Path) -> io::Result<SessionHeader> {
    let is_zstd = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("zstd"));
    let file = File::open(path)?;
    if is_zstd {
        let mut reader = BufReader::new(zstd::stream::read::Decoder::new(file)?);
        let mut line = String::with_capacity(512);
        reader.read_line(&mut line)?;
        serde_json::from_str(line.trim())
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))
    } else {
        let mut reader = BufReader::with_capacity(4096, file);
        let mut line = String::with_capacity(512);
        reader.read_line(&mut line)?;
        serde_json::from_str(line.trim())
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))
    }
}

/// Fast full transcript extraction from a `.jsonl` or `.jsonl.zstd` file on disk.
pub fn read_conversation_from_file(path: &Path) -> io::Result<(SessionHeader, Vec<TextMessage>)> {
    let is_zstd = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("zstd"));
    let raw = std::fs::read(path)?;
    let decoded;
    let slice: &[u8] = if is_zstd {
        decoded = decompress_zstd_all(&raw)?;
        &decoded
    } else {
        &raw
    };
    extract_conversation_from_jsonl_bytes(slice)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "invalid session jsonl format"))
}

/// Rewrites ONLY the first-line `cwd` field directly from `src_path` to `dst_path` using streaming I/O:
/// - For `.jsonl`: reads only header line, writes updated header line, then copies remaining raw bytes
///   directly via `io::copy` (near zero memory usage even on 100MB+ transcripts!).
/// - For `.jsonl.zstd`: parses only the first zstd frame boundary, decompresses and rewrites ONLY
///   frame 0 (with checksum enabled), then streams remaining compressed frames verbatim without
///   decompressing or recompressing them!
pub fn rewrite_session_artifact_cwd_streaming(
    src_path: &Path,
    dst_path: &Path,
    expected_id: &str,
    target_cwd: &str,
    is_zstd: bool,
) -> Result<(), String> {
    let mut src = File::open(src_path).map_err(|e| format!("无法打开源会话文件: {e}"))?;
    let dst = File::create(dst_path).map_err(|e| format!("无法创建暂存会话文件: {e}"))?;
    let mut writer = BufWriter::with_capacity(64 * 1024, dst);

    if is_zstd {
        // Read up to 256 KiB to locate first frame (session header frame is typically < 1 KiB).
        let file_len = src.metadata().map(|m| m.len() as usize).unwrap_or(0);
        let probe_len = file_len.min(256 * 1024);
        let mut probe = vec![0u8; probe_len];
        src.read_exact(&mut probe)
            .map_err(|e| format!("读取 zstd 首帧失败: {e}"))?;
        let (_, frame_end) = match scan_first_zstd_frame(&probe) {
            Ok(r) => r,
            Err(_) if file_len > probe_len => {
                // Fallback for unusually large first frame
                src.seek(SeekFrom::Start(0))
                    .map_err(|e| format!("seek 失败: {e}"))?;
                let mut full = Vec::with_capacity(file_len);
                src.read_to_end(&mut full)
                    .map_err(|e| format!("读取完整 zstd 失败: {e}"))?;
                let (_, end) = scan_first_zstd_frame(&full)?;
                probe = full;
                (0, end)
            }
            Err(e) => return Err(e),
        };
        let decompressed = decompress_single_zstd_frame(&probe[..frame_end])
            .map_err(|e| format!("解压 zstd 首帧失败: {e}"))?;
        let nl = memchr(b'\n', &decompressed);
        let (header_bytes, rest_in_frame) = match nl {
            Some(pos) => (&decompressed[..pos], &decompressed[pos + 1..]),
            None => (decompressed.as_slice(), &[][..]),
        };
        let mut header_val: serde_json::Value =
            serde_json::from_slice(header_bytes).map_err(|e| format!("解析首行 header 失败: {e}"))?;
        let obj = header_val
            .as_object_mut()
            .ok_or_else(|| "首行 header 必须为 JSON 对象".to_string())?;
        if obj.get("id").and_then(|v| v.as_str()) != Some(expected_id) {
            return Err("迁移前校验失败：会话 ID 不匹配".to_string());
        }
        obj.insert("cwd".to_string(), serde_json::Value::String(target_cwd.to_string()));
        let mut new_frame_plain =
            serde_json::to_vec(&header_val).map_err(|e| format!("序列化 header 失败: {e}"))?;
        new_frame_plain.push(b'\n');
        if !rest_in_frame.is_empty() {
            new_frame_plain.extend_from_slice(rest_in_frame);
        }
        let compressed_frame = compress_zstd_frame_with_checksum(&new_frame_plain)
            .map_err(|e| format!("重压 zstd 首帧失败: {e}"))?;

        // Verify rewritten frame header before writing
        let verify_plain = decompress_single_zstd_frame(&compressed_frame)
            .map_err(|e| format!("迁移前校验失败：{e}"))?;
        let v_nl = memchr(b'\n', &verify_plain).unwrap_or(verify_plain.len());
        let v_hdr: serde_json::Value = serde_json::from_slice(&verify_plain[..v_nl])
            .map_err(|e| format!("迁移前校验失败：{e}"))?;
        if v_hdr.get("id").and_then(|v| v.as_str()) != Some(expected_id)
            || v_hdr.get("cwd").and_then(|v| v.as_str()) != Some(target_cwd)
        {
            return Err("迁移前校验失败：数据改写验证未通过。".to_string());
        }

        writer
            .write_all(&compressed_frame)
            .map_err(|e| format!("写入 zstd 首帧失败: {e}"))?;
        // Write remainder of probe already read, then stream rest of file verbatim
        if frame_end < probe.len() {
            writer
                .write_all(&probe[frame_end..])
                .map_err(|e| format!("写入后续 zstd 帧失败: {e}"))?;
        }
        io::copy(&mut src, &mut writer).map_err(|e| format!("流式复制 zstd 负载失败: {e}"))?;
        writer.flush().map_err(|e| format!("刷新写入失败: {e}"))?;
        Ok(())
    } else {
        let mut reader = BufReader::with_capacity(64 * 1024, src);
        let mut header_line = Vec::with_capacity(512);
        let n = reader
            .read_until(b'\n', &mut header_line)
            .map_err(|e| format!("读取首行失败: {e}"))?;
        if n == 0 {
            return Err("源会话文件为空".to_string());
        }
        let had_nl = header_line.ends_with(b"\n");
        let trimmed = trim_ascii_whitespace(&header_line);
        let mut header_val: serde_json::Value =
            serde_json::from_slice(trimmed).map_err(|e| format!("解析首行 header 失败: {e}"))?;
        let obj = header_val
            .as_object_mut()
            .ok_or_else(|| "首行 header 必须为 JSON 对象".to_string())?;
        if obj.get("id").and_then(|v| v.as_str()) != Some(expected_id) {
            return Err("迁移前校验失败：会话 ID 不匹配".to_string());
        }
        obj.insert("cwd".to_string(), serde_json::Value::String(target_cwd.to_string()));
        let mut head_bytes =
            serde_json::to_vec(&header_val).map_err(|e| format!("序列化 header 失败: {e}"))?;
        head_bytes.push(b'\n');

        writer
            .write_all(&head_bytes)
            .map_err(|e| format!("写入新 header 失败: {e}"))?;
        if had_nl {
            io::copy(&mut reader, &mut writer).map_err(|e| format!("流式复制 JSONL 负载失败: {e}"))?;
        }
        writer.flush().map_err(|e| format!("刷新写入失败: {e}"))?;
        Ok(())
    }
}
