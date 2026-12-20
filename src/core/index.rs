use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::UNIX_EPOCH;

use parking_lot::RwLock;

use crate::core::jsonl::read_conversation_from_file;
use crate::core::types::{MessageRole, TextMessage};

/// Default memory budget: 16 MiB (vs Node.js 48M UTF-16 code units = ~96+ MiB + V8 object overhead).
pub const DEFAULT_MAX_INDEX_BYTES: usize = 16 * 1024 * 1024;
pub const DEFAULT_MAX_INDEXED_SESSIONS: usize = 4096;
pub const MAX_SINGLE_CONVERSATION_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Clone, Copy)]
pub struct MsgSpan {
    pub seq: u64,
    pub text_start: u32,
    pub text_len: u32,
    pub lower_start: u32,
    pub lower_len: u32,
    pub role: MessageRole,
    pub same_byte_len: bool,
}

/// Ultra-compact, arena-backed conversation index.
/// Stores all message texts in ONE contiguous `Box<str>` and all lowercased bytes in ONE
/// contiguous `Box<[u8]>` separated by NUL (`0x00`), avoiding both V8 per-object overhead
/// AND the `lowerTexts` + `joinedLower` double-allocation used in the JS implementation.
#[derive(Debug)]
pub struct CompactConversation {
    pub text_arena: Box<str>,
    pub lower_arena: Box<[u8]>,
    pub spans: Box<[MsgSpan]>,
}

impl CompactConversation {
    pub fn from_messages(messages: &[TextMessage]) -> Self {
        let total_text_bytes: usize = messages.iter().map(|m| m.text.len()).sum();
        let mut text_buf = String::with_capacity(total_text_bytes);
        let mut lower_buf = Vec::with_capacity(total_text_bytes + messages.len());
        let mut spans = Vec::with_capacity(messages.len());

        for (i, m) in messages.iter().enumerate() {
            if i > 0 {
                lower_buf.push(0u8);
            }
            let text_start = text_buf.len() as u32;
            let text_len = m.text.len() as u32;
            text_buf.push_str(&m.text);

            let lower_start = lower_buf.len() as u32;
            if m.text.is_ascii() {
                // Zero-allocation fast ASCII lowercase directly into arena!
                lower_buf.extend(m.text.bytes().map(|b| b.to_ascii_lowercase()));
            } else {
                let lowered = m.text.to_lowercase();
                lower_buf.extend_from_slice(lowered.as_bytes());
            }
            let lower_len = (lower_buf.len() as u32) - lower_start;
            let same_byte_len = lower_len == text_len;

            spans.push(MsgSpan {
                seq: m.seq,
                text_start,
                text_len,
                lower_start,
                lower_len,
                role: m.role,
                same_byte_len,
            });
        }

        Self {
            text_arena: text_buf.into_boxed_str(),
            lower_arena: lower_buf.into_boxed_slice(),
            spans: spans.into_boxed_slice(),
        }
    }

    #[inline]
    pub fn len(&self) -> usize {
        self.spans.len()
    }

    #[inline]
    pub fn is_empty(&self) -> bool {
        self.spans.is_empty()
    }

    #[inline]
    pub fn text_of(&self, idx: usize) -> &str {
        let s = self.spans[idx];
        let start = s.text_start as usize;
        &self.text_arena[start..start + s.text_len as usize]
    }

    #[inline]
    pub fn lower_bytes_of(&self, idx: usize) -> &[u8] {
        let s = self.spans[idx];
        let start = s.lower_start as usize;
        &self.lower_arena[start..start + s.lower_len as usize]
    }

    #[inline]
    pub fn heap_bytes(&self) -> usize {
        self.text_arena.len()
            + self.lower_arena.len()
            + self.spans.len() * std::mem::size_of::<MsgSpan>()
    }

    pub fn to_text_messages(&self) -> Vec<TextMessage> {
        self.spans
            .iter()
            .enumerate()
            .map(|(i, s)| TextMessage {
                seq: s.seq,
                role: s.role,
                text: self.text_of(i).to_string(),
            })
            .collect()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileFingerprint {
    pub path: PathBuf,
    pub size: u64,
    pub mtime_ns: u128,
}

impl FileFingerprint {
    pub fn from_path(path: &Path) -> std::io::Result<Self> {
        let meta = std::fs::symlink_metadata(path)?;
        if !meta.is_file() {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "not a regular file",
            ));
        }
        let mtime_ns = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        Ok(Self {
            path: path.to_path_buf(),
            size: meta.len(),
            mtime_ns,
        })
    }
}

struct CacheEntry {
    fingerprint: FileFingerprint,
    conv: Arc<CompactConversation>,
    bytes: usize,
    last_access: u64,
}

/// Thread-safe, bounded-memory LRU cold conversation cache with file-fingerprint validation.
pub struct ColdConversationIndex {
    inner: RwLock<CacheState>,
    max_sessions: usize,
    max_bytes: usize,
}

struct CacheState {
    entries: HashMap<String, CacheEntry>,
    total_bytes: usize,
    clock: u64,
}

impl ColdConversationIndex {
    pub fn new(max_sessions: usize, max_bytes: usize) -> Self {
        Self {
            inner: RwLock::new(CacheState {
                entries: HashMap::new(),
                total_bytes: 0,
                clock: 0,
            }),
            max_sessions,
            max_bytes,
        }
    }

    pub fn default_bounded() -> Self {
        Self::new(DEFAULT_MAX_INDEXED_SESSIONS, DEFAULT_MAX_INDEX_BYTES)
    }

    /// Reads a conversation from cache if its file fingerprint `(path, size, mtime_ns)` still matches;
    /// otherwise parses from disk via the SIMD JSONL/ZSTD channel and inserts into cache.
    pub fn get_or_load(&self, session_id: &str, path: &Path) -> std::io::Result<Arc<CompactConversation>> {
        let fp = FileFingerprint::from_path(path)?;

        // Fast read-lock path
        {
            let guard = self.inner.read();
            if let Some(entry) = guard.entries.get(session_id) {
                if entry.fingerprint == fp {
                    return Ok(Arc::clone(&entry.conv));
                }
            }
        }

        // Cache miss or stale fingerprint -> parse outside lock (enables parallel rayon loads!)
        let (_, messages) = read_conversation_from_file(path)?;
        let conv = Arc::new(CompactConversation::from_messages(&messages));
        let bytes = conv.heap_bytes();

        if bytes <= MAX_SINGLE_CONVERSATION_BYTES {
            let mut guard = self.inner.write();
            guard.clock += 1;
            let tick = guard.clock;
            if let Some(prev) = guard.entries.remove(session_id) {
                guard.total_bytes = guard.total_bytes.saturating_sub(prev.bytes);
            }
            while !guard.entries.is_empty()
                && (guard.entries.len() >= self.max_sessions
                    || guard.total_bytes + bytes > self.max_bytes)
            {
                let oldest_key = guard
                    .entries
                    .iter()
                    .min_by_key(|(_, e)| e.last_access)
                    .map(|(k, _)| k.clone());
                if let Some(k) = oldest_key {
                    if let Some(removed) = guard.entries.remove(&k) {
                        guard.total_bytes = guard.total_bytes.saturating_sub(removed.bytes);
                    }
                } else {
                    break;
                }
            }
            guard.total_bytes += bytes;
            guard.entries.insert(
                session_id.to_string(),
                CacheEntry {
                    fingerprint: fp,
                    conv: Arc::clone(&conv),
                    bytes,
                    last_access: tick,
                },
            );
        }

        Ok(conv)
    }

    pub fn invalidate(&self, session_id: &str) {
        let mut guard = self.inner.write();
        if let Some(removed) = guard.entries.remove(session_id) {
            guard.total_bytes = guard.total_bytes.saturating_sub(removed.bytes);
        }
    }

    pub fn stats(&self) -> (usize, usize) {
        let guard = self.inner.read();
        (guard.entries.len(), guard.total_bytes)
    }
}
