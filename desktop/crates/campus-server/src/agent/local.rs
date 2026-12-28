//! A model that runs on this computer: Ollama, LM Studio, or anything that speaks
//! OpenAI's chat on port 8080 (MLX, llama.cpp). Free, and nothing leaves the Mac.
//!
//! Loopback only, by construction: there is no way to name another host. These servers
//! keep no conversation, so the last few are kept here, in memory.

use std::collections::VecDeque;
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Speaks {
    /// Ollama's own API: OpenAI's cannot say how much it should read at once.
    Ollama,
    OpenAi,
}

#[derive(Debug, Clone)]
pub struct Server {
    /// First part of a model's id: `ollama/qwen3:8b`.
    pub id: &'static str,
    pub name: &'static str,
    pub port: u16,
    pub speaks: Speaks,
}

pub fn known() -> Vec<Server> {
    let server = |id, name, port, speaks| Server {
        id,
        name,
        port,
        speaks,
    };
    vec![
        server("ollama", "Ollama", 11434, Speaks::Ollama),
        server("lmstudio", "LM Studio", 1234, Speaks::OpenAi),
        server("mlx", "MLX", 8080, Speaks::OpenAi),
    ]
}

const PROBE: Duration = Duration::from_millis(1200);
const MOST_MODELS: usize = 200;
/// What is read at once: a lesson or a dozen passages, and it fits in any recent Mac.
const CONTEXT: u32 = 16_384;
const MOST_ANSWER: u32 = 4096;
/// In characters, some 12.000 tokens: past it the oldest turns are dropped.
const MOST_HISTORY: usize = 40_000;
const MOST_SESSIONS: usize = 12;
const MOST_HEAD: usize = 64 << 10;
/// Of one line: something else may be listening on that port.
const MOST_LINE: usize = 8 << 20;

/// Without the student's say, only what cannot leave the computer. Ollama also lists
/// models it runs on its own servers, and none of these reads text to answer it.
fn is_local_chat(id: &str) -> bool {
    let id = id.to_lowercase();
    !(id.ends_with("-cloud") || id.ends_with(":cloud") || id.contains("embed"))
        && !["whisper", "kokoro", "-tts", "rerank"]
            .iter()
            .any(|w| id.contains(w))
}

pub fn is_model_id(id: &str) -> bool {
    id.len() <= 200
        && !id.contains("..")
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-/:@+".contains(&b))
}

/// What can answer now: `[{ "id": "ollama/qwen3:8b", "name": "qwen3:8b", "server": "Ollama" }]`.
pub fn models(servers: &[Server]) -> Vec<Value> {
    std::thread::scope(|s| {
        let asked: Vec<_> = servers
            .iter()
            .map(|server| s.spawn(move || models_of(server)))
            .collect();
        asked
            .into_iter()
            .flat_map(|t| t.join().unwrap_or_default())
            .collect()
    })
}

fn models_of(server: &Server) -> Vec<Value> {
    let started = Instant::now();
    let mut body = String::new();
    let answered = exchange(
        server.port,
        "GET",
        "/v1/models",
        None,
        &|| (started.elapsed() > PROBE).then_some("timeout"),
        &mut |line| {
            body.push_str(line);
            (body.len() > 4 << 20).then_some("output_limit")
        },
    );
    let list: Value = match answered {
        Ok(200) => serde_json::from_str(&body).unwrap_or_default(),
        _ => return vec![],
    };
    let ids = list["data"].as_array().into_iter().flatten();
    ids.filter_map(|m| m["id"].as_str())
        .filter(|id| is_model_id(id) && is_local_chat(id))
        .take(MOST_MODELS)
        .map(|id| {
            let name = id.rsplit('/').next().unwrap_or(id);
            json!({ "id": format!("{}/{id}", server.id), "name": name, "server": server.name })
        })
        .collect()
}

pub fn find<'a, 'b>(servers: &'a [Server], id: &'b str) -> Option<(&'a Server, &'b str)> {
    let (server, model) = id.split_once('/')?;
    let server = servers.iter().find(|s| s.id == server)?;
    (!model.is_empty() && is_model_id(model) && is_local_chat(model)).then_some((server, model))
}

/// The conversations going on, newest last.
#[derive(Default)]
pub struct Sessions(VecDeque<(String, Vec<Value>)>);

impl Sessions {
    pub fn of(&self, id: &str) -> Option<Vec<Value>> {
        self.0.iter().find(|s| s.0 == id).map(|s| s.1.clone())
    }

    pub fn keep(&mut self, id: &str, messages: Vec<Value>) {
        self.0.retain(|s| s.0 != id);
        self.0.push_back((id.to_owned(), messages));
        while self.0.len() > MOST_SESSIONS {
            self.0.pop_front();
        }
    }
}

fn size(messages: &[Value]) -> usize {
    messages
        .iter()
        .map(|m| m["content"].as_str().map_or(0, str::len))
        .sum()
}

/// The first message carries the instructions and stays; what goes is what follows it.
pub fn trim(messages: &mut Vec<Value>) {
    while messages.len() > 3 && size(messages) > MOST_HISTORY {
        messages.drain(1..3);
    }
}

/// One more thing the student says. If nobody answered the last one, it is the same turn:
/// some models refuse two in a row from the same side.
pub fn ask(messages: &mut Vec<Value>, prompt: &str) {
    if let Some(last) = messages.last_mut().filter(|m| m["role"] == "user") {
        let before = last["content"].as_str().unwrap_or("");
        last["content"] = format!("{before}\n\n{prompt}").into();
    } else {
        messages.push(json!({ "role": "user", "content": prompt }));
    }
}

pub enum End {
    Completed,
    /// The code of the reason, and what the server said.
    Failed(&'static str, String),
    Stopped(&'static str),
}

/// Ask, and hear it piece by piece.
pub fn chat(
    server: &Server,
    model: &str,
    messages: &[Value],
    stop: &dyn Fn() -> Option<&'static str>,
    on_text: &mut dyn FnMut(&str) -> Option<&'static str>,
) -> End {
    let (path, body) = match server.speaks {
        Speaks::Ollama => (
            "/api/chat",
            json!({
                "model": model, "messages": messages, "stream": true,
                "options": { "num_ctx": CONTEXT, "num_predict": MOST_ANSWER },
            }),
        ),
        Speaks::OpenAi => (
            "/v1/chat/completions",
            // Said out loud: MLX stops at a couple hundred by default.
            json!({
                "model": model, "messages": messages, "stream": true,
                "max_tokens": MOST_ANSWER,
            }),
        ),
    };
    let (mut thinking, mut ended, mut wrong) = (Thinking::default(), false, String::new());
    let answered = exchange(server.port, "POST", path, Some(&body), stop, &mut |line| {
        let line = line.trim();
        let line = line.strip_prefix("data:").map_or(line, str::trim);
        if line == "[DONE]" {
            ended = true;
            return None;
        }
        let Ok(piece) = serde_json::from_str::<Value>(line) else {
            // An error page, or half of one.
            if wrong.len() < 500 && !line.is_empty() && !line.starts_with(':') {
                wrong.push_str(line);
            }
            return None;
        };
        let error = &piece["error"];
        if let Some(said) = error.as_str().or(error["message"].as_str()) {
            said.clone_into(&mut wrong);
            return None;
        }
        let choice = &piece["choices"][0];
        ended |= piece["done"] == true || choice["finish_reason"].is_string();
        let text = piece["message"]["content"]
            .as_str()
            .or(choice["delta"]["content"].as_str())
            .unwrap_or("");
        let text = thinking.hear(text);
        if text.is_empty() {
            None
        } else {
            on_text(&text)
        }
    });
    match answered {
        Err(Fail::Stopped(reason)) => End::Stopped(reason),
        Err(Fail::Unreachable) => End::Failed("local_unavailable", String::new()),
        // Cut off before it said it was over: what arrived is not the whole answer.
        Ok(200) if ended => End::Completed,
        Ok(404) => End::Failed("local_model_missing", wrong),
        Ok(_) => End::Failed("local_failed", wrong),
    }
}

/// Some models write what they think between `<think>` marks before answering.
#[derive(Default)]
struct Thinking {
    held: String,
    /// Past the point where a thought could start.
    answering: bool,
}

impl Thinking {
    fn hear(&mut self, text: &str) -> String {
        const OPEN: &str = "<think>";
        const CLOSE: &str = "</think>";
        if self.answering {
            return text.to_owned();
        }
        self.held.push_str(text);
        let held = self.held.trim_start();
        let said = if let Some(thought) = held.strip_prefix(OPEN) {
            match thought.split_once(CLOSE) {
                Some((_, after)) => after.trim_start().to_owned(),
                None => return String::new(),
            }
        } else if OPEN.starts_with(held) {
            return String::new();
        } else {
            held.to_owned()
        };
        // Nothing yet: the answer starts at its first letter, not at a blank line.
        if said.is_empty() {
            return said;
        }
        self.answering = true;
        self.held.clear();
        said
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Fail {
    Unreachable,
    Stopped(&'static str),
}

/// One HTTP request to this computer, its body heard line by line. The status, or why
/// there is none. `stop` is asked a few times per second.
fn exchange(
    port: u16,
    method: &str,
    path: &str,
    body: Option<&Value>,
    stop: &dyn Fn() -> Option<&'static str>,
    on_line: &mut dyn FnMut(&str) -> Option<&'static str>,
) -> Result<u16, Fail> {
    let to = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let gone = |_| Fail::Unreachable;
    let mut stream = TcpStream::connect_timeout(&to, Duration::from_millis(500)).map_err(gone)?;
    stream
        .set_read_timeout(Some(Duration::from_millis(200)))
        .map_err(gone)?;
    stream
        .set_write_timeout(Some(Duration::from_secs(10)))
        .map_err(gone)?;
    let body = body.map(Value::to_string).unwrap_or_default();
    let request = format!(
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nAccept: application/json, text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(request.as_bytes()).map_err(gone)?;

    let mut answer = Answer::default();
    let mut buffer = [0u8; 16 << 10];
    loop {
        if let Some(reason) = stop() {
            return Err(Fail::Stopped(reason));
        }
        match stream.read(&mut buffer) {
            Ok(0) => break,
            Ok(n) => {
                for line in answer.push(&buffer[..n]).ok_or(Fail::Unreachable)? {
                    if let Some(reason) = on_line(&line) {
                        return Err(Fail::Stopped(reason));
                    }
                }
                if answer.whole {
                    break;
                }
            }
            Err(e)
                if matches!(
                    e.kind(),
                    ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted
                ) => {}
            Err(_) => break,
        }
    }
    let status = answer.status.ok_or(Fail::Unreachable)?;
    if let Some(reason) = answer.rest().and_then(|line| on_line(&line)) {
        return Err(Fail::Stopped(reason));
    }
    Ok(status)
}

/// An HTTP answer as it arrives, cut anywhere.
#[derive(Default)]
struct Answer {
    raw: Vec<u8>,
    status: Option<u16>,
    chunked: bool,
    /// Bytes of body still to come, where the server said how many.
    left: Option<usize>,
    /// Of the chunk being read.
    chunk: usize,
    line: Vec<u8>,
    whole: bool,
}

impl Answer {
    /// The lines this completes; `None` if it is not HTTP.
    fn push(&mut self, bytes: &[u8]) -> Option<Vec<String>> {
        self.raw.extend_from_slice(bytes);
        if self.status.is_none() {
            let Some(end) = self.raw.windows(4).position(|w| w == b"\r\n\r\n") else {
                return (self.raw.len() < MOST_HEAD).then(Vec::new);
            };
            let head = String::from_utf8_lossy(&self.raw[..end]).to_lowercase();
            let mut lines = head.split("\r\n");
            let first = lines.next()?.strip_prefix("http/1.")?;
            self.status = Some(first.split_whitespace().nth(1)?.parse().ok()?);
            for (name, value) in lines.filter_map(|l| l.split_once(':')) {
                match name {
                    "transfer-encoding" => self.chunked = value.contains("chunked"),
                    "content-length" => self.left = value.trim().parse().ok(),
                    _ => {}
                }
            }
            self.raw.drain(..end + 4);
        }
        let mut lines = Vec::new();
        if self.chunked {
            loop {
                if self.chunk > 0 {
                    let n = self.chunk.min(self.raw.len());
                    self.chunk -= n;
                    let piece: Vec<u8> = self.raw.drain(..n).collect();
                    self.body(&piece, &mut lines);
                    if self.chunk > 0 {
                        break;
                    }
                }
                // The size of the next one, on its own line; before it, the end of the last.
                let skip = if self.raw.starts_with(b"\r\n") { 2 } else { 0 };
                let Some(end) = self.raw[skip..].windows(2).position(|w| w == b"\r\n") else {
                    break;
                };
                let size = String::from_utf8_lossy(&self.raw[skip..skip + end]).into_owned();
                let size = size.split(';').next().unwrap_or("").trim();
                self.chunk = usize::from_str_radix(size, 16).ok()?;
                self.raw.drain(..skip + end + 2);
                if self.chunk == 0 {
                    self.whole = true;
                    break;
                }
            }
        } else {
            let piece = std::mem::take(&mut self.raw);
            self.body(&piece, &mut lines);
            if let Some(left) = &mut self.left {
                *left = left.saturating_sub(piece.len());
                self.whole = *left == 0;
            }
        }
        (self.line.len() + self.raw.len() < MOST_LINE).then_some(lines)
    }

    fn body(&mut self, piece: &[u8], lines: &mut Vec<String>) {
        for part in piece.split_inclusive(|b| *b == b'\n') {
            self.line.extend_from_slice(part);
            if part.ends_with(b"\n") {
                let line = std::mem::take(&mut self.line);
                lines.push(String::from_utf8_lossy(&line).trim_end().to_owned());
            }
        }
    }

    /// The last line, which nobody ended.
    fn rest(&mut self) -> Option<String> {
        let line = std::mem::take(&mut self.line);
        (!line.is_empty()).then(|| String::from_utf8_lossy(&line).into_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_is_read_however_it_is_cut() {
        let raw = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n8\r\nuno\ndos\u{e9}\r\n5;x=1\r\ntres\n\r\n0\r\n\r\n".replace("8\r\n", "9\r\n");
        for size in 1..raw.len() {
            let mut answer = Answer::default();
            let mut lines = Vec::new();
            for piece in raw.as_bytes().chunks(size) {
                lines.extend(answer.push(piece).unwrap());
            }
            assert_eq!(lines, ["uno", "dosétres"], "in pieces of {size}");
            assert!(answer.whole);
        }
    }

    #[test]
    fn what_is_not_http_is_refused() {
        assert!(Answer::default().push(b"SSH-2.0-OpenSSH\r\n\r\n").is_none());
    }

    #[test]
    fn a_line_that_never_ends_is_not_kept() {
        let mut answer = Answer::default();
        answer.push(b"HTTP/1.1 200 OK\r\n\r\n").unwrap();
        let piece = vec![b'x'; 1 << 20];
        assert!((0..9).any(|_| answer.push(&piece).is_none()));
    }

    #[test]
    fn what_it_thinks_is_not_what_it_says() {
        let hear = |pieces: &[&str]| {
            let mut t = Thinking::default();
            pieces.iter().map(|p| t.hear(p)).collect::<String>()
        };
        assert_eq!(
            hear(&["<thi", "nk>a ver", "</think>\n\n", "Hola", " <b"]),
            "Hola <b"
        );
        assert_eq!(hear(&["\n", "Ho", "la"]), "Hola");
        assert_eq!(hear(&["<", "b>"]), "<b>");
    }

    #[test]
    fn a_long_conversation_keeps_its_instructions() {
        let say = |n: usize| json!({ "role": "user", "content": "x".repeat(n) });
        let mut messages = vec![say(10_000), say(20_000), say(1), say(15_000), say(2)];
        trim(&mut messages);
        assert_eq!(messages, [say(10_000), say(15_000), say(2)]);
    }

    #[test]
    fn only_what_stays_on_the_computer_is_offered() {
        for id in ["gpt-oss:120b-cloud", "kimi:cloud", "nomic-embed-text"] {
            assert!(!is_local_chat(id), "{id}");
        }
        assert!(is_local_chat("mlx-community/Qwen3-8B-4bit"));
        let servers = known();
        assert_eq!(find(&servers, "ollama/qwen3:8b").unwrap().1, "qwen3:8b");
        for id in [
            "ollama/",
            "otro/qwen",
            "ollama/x:cloud",
            "ollama/../a",
            "ollama/a b",
        ] {
            assert!(find(&servers, id).is_none(), "{id}");
        }
    }
}
