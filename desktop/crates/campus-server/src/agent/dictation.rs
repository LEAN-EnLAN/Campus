//! The native dictation helper (`desktop/native/dictation`), seen from here:
//! one JSON object per line on stdout, `stop` on stdin. It owns the microphone,
//! the recogniser, the Groq request and the Keychain item, so audio and the key
//! never pass through this process on their way anywhere.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use serde_json::{Value, json};

use super::process;

pub const HELPER: &str = "campus-dictation";

pub fn command(helper: &Path, home: &Path, args: &[&str]) -> Command {
    let path = std::env::join_paths(["/usr/bin", "/bin"].map(PathBuf::from)).unwrap_or_default();
    let mut cmd = process::command(helper, home, &path);
    cmd.args(args).current_dir("/");
    cmd
}

/// `es-AR`, `es`, `zh-Hans-CN`: letters and digits, never a flag or a path.
pub fn is_locale(text: &str) -> bool {
    let mut parts = text.split('-');
    let word = |p: &str, min, max| {
        (min..=max).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_alphanumeric())
    };
    parts.next().is_some_and(|p| word(p, 2, 3)) && text.len() <= 20 && parts.all(|p| word(p, 2, 8))
}

pub fn is_key(key: &str) -> bool {
    (8..=256).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_graphic())
}

/// What the helper says about this Mac, without asking for any permission.
pub fn status(helper: Option<&Path>, home: &Path) -> Value {
    let missing = |reason: &str| {
        json!({
            "local": { "available": false, "reason": reason },
            "groq": { "available": false, "hasKey": false, "reason": reason },
        })
    };
    let Some(helper) = helper else {
        return missing(if cfg!(target_os = "macos") {
            "helper_missing"
        } else {
            "unsupported_system"
        });
    };
    let probe = command(helper, home, &["probe", "es-AR"]);
    let answer = process::capture(probe, b"", Duration::from_secs(5))
        .and_then(|out| serde_json::from_str::<Value>(&out).ok());
    let Some(answer) = answer else {
        return missing("helper_failed");
    };
    let engine = |name: &str| {
        let e = &answer[name];
        (
            e["available"] == json!(true),
            e["reason"].as_str().map(code_of),
        )
    };
    let (local, local_reason) = engine("local");
    let (groq, groq_reason) = engine("groq");
    json!({
        "local": { "available": local, "reason": local_reason },
        "groq": {
            "available": groq,
            "hasKey": answer["groq"]["hasKey"] == json!(true),
            "reason": groq_reason,
        },
    })
}

/// Codes only: a free-form message from the helper never reaches the page.
fn code_of(text: &str) -> String {
    if (1..=40).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') {
        text.to_owned()
    } else {
        "dictation_failed".into()
    }
}

pub enum Said {
    /// Superseded by the next one of its type.
    Latest(Value),
    Event(Value),
    Final(Value),
    Error(Value),
    Nothing,
}

const MAX_TEXT: usize = 200_000;

pub fn read(line: &str) -> Said {
    let Ok(e) = serde_json::from_str::<Value>(line) else {
        return Said::Nothing;
    };
    let text = || -> String {
        let text = e["text"].as_str().unwrap_or("");
        text.chars().take(MAX_TEXT).collect()
    };
    match e["type"].as_str() {
        Some("level") => {
            let level = e["level"].as_f64().unwrap_or(0.0).clamp(0.0, 1.0);
            Said::Latest(json!({ "type": "level", "level": level }))
        }
        Some("partial") => Said::Latest(json!({ "type": "partial", "text": text() })),
        Some("preparing") => Said::Event(json!({ "type": "preparing" })),
        Some("final") => Said::Final(json!({ "type": "final", "text": text() })),
        Some("error") => Said::Error(json!({
            "type": "error",
            "code": code_of(e["code"].as_str().unwrap_or("")),
        })),
        _ => Said::Nothing,
    }
}
