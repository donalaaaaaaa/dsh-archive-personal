use std::path::{Component, Path, PathBuf};

/// UTF-16 JSONL storage directory segment encoding — 100% compatible with
/// official DSH `session-persistence-jsonl` and `@local/dsh-archive-personal`.
pub fn encode_jsonl_segment(text: &str) -> String {
    if text == "." {
        return "~002E".to_string();
    }
    if text == ".." {
        return "~002E~002E".to_string();
    }
    let mut out = String::with_capacity(text.len());
    for unit in text.encode_utf16() {
        if unit < 128 {
            let b = unit as u8;
            if b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-' {
                out.push(b as char);
                continue;
            }
        }
        use std::fmt::Write;
        let _ = write!(&mut out, "~{:04X}", unit);
    }
    out
}

/// Computes the project directory name under `sessions/` from a workspace `cwd`.
pub fn project_dir_name(cwd: Option<&str>) -> String {
    let Some(cwd) = cwd.filter(|s| !s.is_empty()) else {
        return "_no-cwd".to_string();
    };
    let mut replaced = String::with_capacity(cwd.len());
    let mut prev_sep = false;
    for ch in cwd.chars() {
        if ch == '\\' || ch == '/' || ch == ':' {
            if !prev_sep {
                replaced.push('-');
                prev_sep = true;
            }
        } else {
            replaced.push(ch);
            prev_sep = false;
        }
    }
    let encoded = encode_jsonl_segment(&replaced);
    let trimmed = encoded.trim_start_matches('-');
    let readable = if trimmed.is_empty() { "root" } else { trimmed };
    let truncated: String = readable.chars().take(251).collect();
    format!("--{truncated}--")
}

/// Checks whether a filename matches DSH session log naming:
/// `session.jsonl`, `session.jsonl.zstd`, `session.v2.jsonl`, `session.v2.jsonl.zstd`, etc.
pub fn is_session_log_filename(name: &str) -> bool {
    let Some(rest) = name.strip_prefix("session") else {
        return false;
    };
    let rest = rest.strip_suffix(".zstd").unwrap_or(rest);
    let Some(rest) = rest.strip_suffix(".jsonl") else {
        return false;
    };
    if rest.is_empty() {
        return true;
    }
    let Some(ver) = rest.strip_prefix(".v") else {
        return false;
    };
    let bytes = ver.as_bytes();
    !bytes.is_empty() && (b'1'..=b'9').contains(&bytes[0]) && bytes.iter().all(|b| b.is_ascii_digit())
}

/// Normalizes a path for cross-workspace comparison (resolving `.` and `..`, trimming trailing slashes).
pub fn normalize_path_key(p: &str) -> Option<String> {
    let trimmed = p.trim();
    if trimmed.is_empty() {
        return None;
    }
    let path = Path::new(trimmed);
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            c => out.push(c.as_os_str()),
        }
    }
    let s = out.to_string_lossy();
    let clean = s.trim_end_matches(|c| c == '/' || c == '\\');
    let norm = if clean.is_empty() { s.as_ref() } else { clean };
    if cfg!(windows) {
        Some(norm.to_ascii_lowercase())
    } else {
        Some(norm.to_string())
    }
}

/// Strict explorer path authorization policy (matches `src/explorer-path-policy.ts`).
/// Only allows opening directories that exactly match a registered workspace path.
pub fn authorize_explorer_path(requested: &str, registered_workspaces: &[String]) -> Option<PathBuf> {
    let req_norm = normalize_path_key(requested)?;
    for ws in registered_workspaces {
        if normalize_path_key(ws).as_deref() == Some(req_norm.as_str()) {
            let p = PathBuf::from(ws);
            if p.is_absolute() {
                return Some(p);
            }
        }
    }
    None
}

/// Sanitizes a session title + ID into a safe PKM `.md` export filename (matches `sanitizeExportFilename`).
pub fn sanitize_export_filename(title: Option<&str>, session_id: &str) -> String {
    let raw = title.unwrap_or("").trim();
    let lower = raw.to_ascii_lowercase();
    let without_ext = if lower.ends_with(".markdown") {
        &raw[..raw.len() - 9]
    } else if lower.ends_with(".md") {
        &raw[..raw.len() - 3]
    } else {
        raw
    };

    let mut cleaned = String::with_capacity(without_ext.len());
    let mut prev_dash = false;
    for ch in without_ext.chars() {
        let forbidden = matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
            || (ch as u32) <= 0x1f
            || ch.is_whitespace();
        if forbidden || ch == '-' {
            if !prev_dash && !cleaned.is_empty() {
                cleaned.push('-');
                prev_dash = true;
            }
        } else {
            cleaned.push(ch);
            prev_dash = false;
        }
    }
    let trimmed = cleaned.trim_matches('-');
    let mut stem: String = trimmed.chars().take(64).collect();
    while stem.ends_with('-') {
        stem.pop();
    }
    if stem.is_empty() {
        stem.push_str("session");
    }

    let id_clean: String = session_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(8)
        .collect();
    let suffix = if id_clean.is_empty() { "export" } else { &id_clean };
    format!("{stem}-{suffix}.md")
}
