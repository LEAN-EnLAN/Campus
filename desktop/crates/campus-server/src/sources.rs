//! `/__campus/sources`: what the student's folder says, read once and ready to look up.
//!
//! Notes, PDFs, photocopies, documents and slides become passages; a question gets the
//! ones closest to it, by words and by meaning. It is all derived (the files are the
//! truth), it is all made on this computer, and nothing here talks to anybody.
//! docs/desktop/FUENTES.md is the contract.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use campus_core::fs::EntryKind;
use campus_core::repo::VaultRepository;
use campus_core::sessions::home_dir;
use campus_core::{VaultSessions, errors::ErrorCode};
use serde_json::{Map, Value, json};

use crate::agent::process::{self, End, Limits, Running};
use crate::api::{ApiOptions, Request, Response, admit, json_response, refusal};

mod text;

use text::Passage;

pub const PREFIX: &str = "/__campus/sources";
pub const HELPER: &str = "campus-reader";

/// Another shape of the stored index: bump it and the old one is read again.
const CACHE_VERSION: u64 = 1;
const MOST_FILES: usize = 4000;
const MOST_DEPTH: usize = 12;
const MOST_NOTE: u64 = 4 << 20;
const MOST_DOCUMENT: u64 = 300 << 20;
const MOST_QUERY: usize = 2000;
const MOST_RESULTS: usize = 40;
/// Recognising a photocopied book, plus the first time ever, when macOS prepares its
/// model for a couple of minutes.
const READ_WALL: Duration = Duration::from_secs(1800);
/// The meaning of one question, or opening a document: somebody is waiting.
const ASK_WALL: Duration = Duration::from_secs(20);
/// How much reading may be lost if Campus is cut short.
const SAVE_EVERY: Duration = Duration::from_secs(30);
/// How long a reading may take to end once Campus closes.
const END_WALL: Duration = Duration::from_secs(3);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Note,
    /// PDF or picture: the native reader.
    Paper,
    /// Word, RTF, ODT: `textutil`, which every Mac has.
    Document,
    Slides,
}

impl Kind {
    fn of(name: &str) -> Option<Self> {
        let extension = name.rsplit_once('.')?.1.to_ascii_lowercase();
        Some(match extension.as_str() {
            "md" | "markdown" | "txt" => Self::Note,
            "pdf" | "png" | "jpg" | "jpeg" | "heic" | "tif" | "tiff" => Self::Paper,
            "docx" | "doc" | "rtf" | "odt" => Self::Document,
            "pptx" => Self::Slides,
            _ => return None,
        })
    }
}

/// What may be handed to the program the student uses for it: papers, never programs.
fn opens(name: &str) -> bool {
    let extension = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    Kind::of(name).is_some()
        || extension.is_some_and(|e| {
            [
                "xlsx", "xls", "ods", "csv", "ppt", "odp", "key", "pages", "numbers", "epub",
                "gif", "webp", "mp3", "m4a", "wav", "aac", "mp4", "mov", "m4v",
            ]
            .contains(&e.as_str())
        })
}

#[derive(Debug, Clone, Default)]
struct File {
    mtime_ms: f64,
    size: u64,
    pages: u32,
    scanned: bool,
    /// Read where there was no native reader: worth reading again where there is one.
    bare: bool,
    /// Of a note: a model wrote it, and it is not a source. Not known in an index from
    /// before this was asked.
    by_model: Option<bool>,
    /// Why there is nothing to look up in it. A code.
    problem: Option<String>,
    passages: Vec<Passage>,
    /// How often each word is in each passage.
    counts: Vec<HashMap<String, u32>>,
}

impl File {
    fn count(&mut self) {
        self.counts = self
            .passages
            .iter()
            .map(|p| {
                let mut counts = HashMap::new();
                let named = p.heading.iter().flat_map(|h| text::terms(h));
                for word in text::terms(&p.text).into_iter().chain(named) {
                    *counts.entry(word).or_insert(0) += 1;
                }
                counts
            })
            .collect();
    }
}

#[derive(Default)]
struct Shelf {
    files: RwLock<BTreeMap<String, File>>,
    reading: AtomicBool,
    /// How far it is: files read, files to read, the one open now.
    progress: Mutex<(usize, usize, Option<String>)>,
}

pub struct Library {
    home: PathBuf,
    helper: Option<PathBuf>,
    /// Where the index is kept between launches; `None` keeps it in memory.
    cache: Option<PathBuf>,
    /// What shows a document in the program the student uses for it.
    opener: PathBuf,
    shelves: Mutex<HashMap<PathBuf, Arc<Shelf>>>,
    closing: Arc<AtomicBool>,
}

/// What one reading needs to know; it outlives the request that asked for it.
#[derive(Clone)]
struct Tools {
    home: PathBuf,
    helper: Option<PathBuf>,
    cache: Option<PathBuf>,
    closing: Arc<AtomicBool>,
}

struct Wanted {
    path: String,
    kind: Kind,
    mtime_ms: f64,
    size: u64,
}

impl Library {
    pub fn new(home: PathBuf, helper: Option<PathBuf>, cache: Option<PathBuf>) -> Self {
        Self {
            home,
            helper,
            cache,
            opener: PathBuf::from("/usr/bin/open"),
            shelves: Mutex::default(),
            closing: Arc::default(),
        }
    }

    pub fn from_env() -> Self {
        let home = home_dir();
        let mac = cfg!(target_os = "macos");
        let helper = std::env::current_exe()
            .ok()
            .filter(|_| mac)
            .and_then(|exe| Some(exe.canonicalize().ok()?.parent()?.join(HELPER)))
            .filter(|p| p.is_file());
        let cache = mac.then(|| home.join("Library/Caches/ar.campus.desktop/sources"));
        Self::new(home, helper, cache)
    }

    /// Nothing is read from now on; whoever is reading stops at the next page.
    pub fn close(&self) {
        self.closing.store(true, Ordering::SeqCst);
    }

    /// Close, and wait until what was read is kept and its programs are gone.
    pub fn shutdown(&self) {
        self.close();
        let shelves: Vec<_> = {
            let shelves = self.shelves.lock().expect("shelves lock");
            shelves.values().cloned().collect()
        };
        let until = Instant::now() + END_WALL;
        while shelves.iter().any(|s| s.reading.load(Ordering::Acquire)) && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    fn shelf(&self, root: &Path) -> Arc<Shelf> {
        let mut shelves = self.shelves.lock().expect("shelves lock");
        shelves
            .entry(root.to_path_buf())
            .or_insert_with(|| {
                let shelf = Shelf::default();
                if let Some(known) = self.cache.as_deref().and_then(|c| load(c, root)) {
                    *shelf.files.write().expect("files lock") = known;
                }
                Arc::new(shelf)
            })
            .clone()
    }

    fn tools(&self) -> Tools {
        Tools {
            home: self.home.clone(),
            helper: self.helper.clone(),
            cache: self.cache.clone(),
            closing: self.closing.clone(),
        }
    }

    /// Bring the shelf up to date with the folder, in the background. Asking again
    /// while it reads changes nothing.
    fn sync(&self, repo: &Arc<VaultRepository>) -> Arc<Shelf> {
        let shelf = self.shelf(repo.root());
        if shelf.reading.swap(true, Ordering::SeqCst) {
            return shelf;
        }
        if self.closing.load(Ordering::SeqCst) {
            shelf.reading.store(false, Ordering::Release);
            return shelf;
        }
        let (tools, repo, mine) = (self.tools(), repo.clone(), shelf.clone());
        std::thread::spawn(move || {
            read_folder(&tools, &repo, &mine);
            *mine.progress.lock().expect("progress lock") = (0, 0, None);
            mine.reading.store(false, Ordering::Release);
        });
        shelf
    }

    fn search(&self, shelf: &Shelf, query: &str, within: &[String], most: usize) -> Vec<Value> {
        // Before opening the shelf: whoever is reading must not wait for this.
        let means = {
            let files = shelf.files.read().expect("files lock");
            files
                .values()
                .any(|f| f.passages.iter().any(|p| !p.vectors.is_empty()))
        };
        let vector = means
            .then(|| embed(&self.tools(), &[query.to_owned()], ASK_WALL))
            .flatten()
            .and_then(|mut v| v.pop())
            .filter(|v| !v.is_empty());
        let files = shelf.files.read().expect("files lock");
        let inside = |path: &str| {
            within.is_empty()
                || within.iter().any(|w| {
                    path == w
                        || path
                            .strip_prefix(w.as_str())
                            .is_some_and(|r| r.starts_with('/'))
                })
        };
        let all: Vec<(&String, &Passage, &HashMap<String, u32>)> = files
            .iter()
            .filter(|(path, _)| inside(path))
            .flat_map(|(path, file)| {
                file.passages
                    .iter()
                    .zip(&file.counts)
                    .map(move |(p, c)| (path, p, c))
            })
            .collect();
        let counts: Vec<_> = all.iter().map(|a| a.2).collect();
        let mut rankings = vec![text::by_words(&counts, &text::terms(query))];
        if let Some(vector) = vector {
            let vectors: Vec<_> = all.iter().map(|a| a.1.vectors.as_slice()).collect();
            rankings.push(text::by_meaning(&vectors, &vector));
        }
        text::merge(&rankings)
            .into_iter()
            .take(most)
            .map(|at| {
                let (path, p, _) = all[at];
                json!({ "path": path, "page": p.page, "heading": p.heading, "text": p.text })
            })
            .collect()
    }
}

/// What there is to read, and the folders that could not be opened.
fn list(repo: &VaultRepository, closing: &AtomicBool) -> (Vec<Wanted>, Vec<String>) {
    let mut found = Vec::new();
    let mut shut = Vec::new();
    let mut folders = vec![(String::new(), 0usize)];
    while let Some((folder, depth)) = folders.pop() {
        if closing.load(Ordering::Relaxed) || found.len() >= MOST_FILES {
            break;
        }
        // A folder that cannot be opened is one the rest does not depend on.
        let Ok(entries) = repo.list_dir(&folder) else {
            shut.push(folder);
            continue;
        };
        // The words of a recording are a model's: leaning on them is quoting itself. The
        // ones from before they said so are known by what they are beside.
        let said: Vec<String> = entries
            .iter()
            .filter_map(|e| {
                let name = e.name.strip_suffix(".m4a");
                Some(format!(
                    "{}.md",
                    name.or_else(|| e.name.strip_suffix(".mp4"))?
                ))
            })
            .collect();
        for entry in entries {
            if entry.name.starts_with('.')
                || entry.name == "node_modules"
                || ([crate::voice::FOLDER, crate::voice::film::FOLDER].contains(&folder.as_str())
                    && said.contains(&entry.name))
            {
                continue;
            }
            let path = if folder.is_empty() {
                entry.name.clone()
            } else {
                format!("{folder}/{}", entry.name)
            };
            if entry.kind == EntryKind::Dir {
                if depth < MOST_DEPTH {
                    folders.push((path, depth + 1));
                }
            } else if let Some(kind) = Kind::of(&entry.name) {
                found.push(Wanted {
                    path,
                    kind,
                    mtime_ms: entry.mtime_ms,
                    size: entry.size,
                });
            }
        }
    }
    found.truncate(MOST_FILES);
    (found, shut)
}

/// The notes that were read before anybody asked who wrote them. Only that is looked at:
/// what is known of the others stays.
fn ask_whose(repo: &VaultRepository, shelf: &Shelf, here: &[Wanted]) -> bool {
    let unknown: Vec<&Wanted> = {
        let files = shelf.files.read().expect("files lock");
        here.iter()
            .filter(|w| w.kind == Kind::Note)
            .filter(|w| files.get(&w.path).is_some_and(|f| f.by_model.is_none()))
            .collect()
    };
    let mut changed = false;
    for w in unknown {
        let Ok(note) = repo.read_note(&w.path) else {
            continue;
        };
        let by_model = text::by_model(&note.contents);
        if let Some(file) = shelf.files.write().expect("files lock").get_mut(&w.path) {
            file.by_model = Some(by_model);
            if by_model {
                file.passages.clear();
                file.counts.clear();
            }
            changed = true;
        }
    }
    changed
}

fn read_folder(tools: &Tools, repo: &VaultRepository, shelf: &Shelf) {
    let (mut wanted, shut) = list(repo, &tools.closing);
    if tools.closing.load(Ordering::Relaxed) {
        return;
    }
    let mut changed = ask_whose(repo, shelf, &wanted);
    {
        let mut files = shelf.files.write().expect("files lock");
        let before = files.len();
        let here: HashSet<&str> = wanted.iter().map(|w| w.path.as_str()).collect();
        // Not being able to look is not the same as it being gone: a disk that is not
        // plugged in today would cost hours of reading photocopies tomorrow.
        files.retain(|path, _| {
            here.contains(path.as_str())
                || shut.iter().any(|folder| {
                    folder.is_empty()
                        || path
                            .strip_prefix(folder.as_str())
                            .is_some_and(|rest| rest.starts_with('/'))
                })
        });
        changed |= files.len() != before;
        wanted.retain(|w| {
            files.get(&w.path).is_none_or(|f| {
                f.mtime_ms != w.mtime_ms || f.size != w.size || (f.bare && tools.helper.is_some())
            })
        });
    }
    // Notes are read in a blink and are the student's own words: they come first.
    wanted.sort_by_key(|w| (w.kind != Kind::Note, w.size));
    let total = wanted.len();
    let mut saved = Instant::now();
    for (done, w) in wanted.into_iter().enumerate() {
        *shelf.progress.lock().expect("progress lock") = (done, total, Some(w.path.clone()));
        let mut file = match read_file(tools, repo, &w) {
            Ok(file) => file,
            Err(problem) => File {
                problem: Some(problem.into()),
                ..File::default()
            },
        };
        if tools.closing.load(Ordering::Relaxed) {
            break;
        }
        if file.problem.is_none() && file.passages.is_empty() {
            file.problem = Some("empty".into());
        }
        file.mtime_ms = w.mtime_ms;
        file.size = w.size;
        file.bare = tools.helper.is_none();
        file.count();
        shelf
            .files
            .write()
            .expect("files lock")
            .insert(w.path, file);
        changed = true;
        // A long reading that is cut short is not started from nothing.
        if saved.elapsed() > SAVE_EVERY {
            save(tools, repo.root(), shelf);
            saved = Instant::now();
        }
    }
    if changed {
        save(tools, repo.root(), shelf);
    }
}

fn read_file(tools: &Tools, repo: &VaultRepository, w: &Wanted) -> Result<File, &'static str> {
    let limit = if w.kind == Kind::Note {
        MOST_NOTE
    } else {
        MOST_DOCUMENT
    };
    if w.size > limit {
        return Err("too_big");
    }
    let mut file = File::default();
    if w.kind == Kind::Note {
        let note = repo.read_note(&w.path).map_err(|_| "unreadable")?;
        let by_model = text::by_model(&note.contents);
        file.by_model = Some(by_model);
        // It stays on the shelf, so that it is not read every time, with nothing to find.
        if by_model {
            return Ok(file);
        }
        file.passages = text::passages(&note.contents, None);
    } else {
        // Every path goes through the vault's own check before a program sees it.
        let absolute = repo.resolve(&w.path).map_err(|_| "unreadable")?;
        match w.kind {
            Kind::Slides => read_slides(tools, &absolute, &mut file)?,
            Kind::Document => {
                let mut cmd = command(tools, Path::new("/usr/bin/textutil"));
                cmd.args(["-convert", "txt", "-stdout"]).arg(&absolute);
                let mut whole = String::new();
                lines(tools, cmd, Vec::new(), &mut |line| {
                    whole.push_str(line);
                    whole.push('\n');
                })
                .ok_or("unreadable")?;
                file.passages = text::passages(&whole, None);
            }
            _ => {
                let helper = tools.helper.as_deref().ok_or("unsupported")?;
                let mut cmd = command(tools, helper);
                cmd.arg("read").arg(&absolute);
                lines(tools, cmd, Vec::new(), &mut |line| {
                    let Ok(page) = serde_json::from_str::<Value>(line) else {
                        return;
                    };
                    let number = page["page"].as_u64().and_then(|n| u32::try_from(n).ok());
                    file.pages = file.pages.max(number.unwrap_or(0));
                    file.scanned |= page["scanned"] == json!(true);
                    let said = page["text"].as_str().unwrap_or("");
                    file.passages.extend(text::passages(said, number));
                })
                .ok_or("unreadable")?;
            }
        }
    }
    // The name of the section says what it is about; the sentence under it often does not.
    let named = |p: &Passage| -> Vec<String> {
        let name = p.heading.as_deref().map(|h| format!("{h}. "));
        text::windows(&p.text)
            .into_iter()
            .map(|w| name.as_deref().unwrap_or("").to_owned() + &w)
            .collect()
    };
    let windows: Vec<Vec<String>> = file.passages.iter().map(named).collect();
    if let Some(vectors) = embed(tools, &windows.concat(), READ_WALL) {
        let mut vectors = vectors.into_iter();
        for (passage, windows) in file.passages.iter_mut().zip(&windows) {
            passage.vectors = vectors
                .by_ref()
                .take(windows.len())
                .filter(|v| !v.is_empty())
                .collect();
        }
    }
    Ok(file)
}

/// A `.pptx` is a zip with one XML per slide.
fn read_slides(tools: &Tools, absolute: &Path, file: &mut File) -> Result<(), &'static str> {
    let unzip = Path::new("/usr/bin/unzip");
    // To `unzip` the name of the file is a pattern: `Clase [1].pptx` is `Clase 1.pptx`.
    let name = absolute.file_name().ok_or("unreadable")?.to_string_lossy();
    let absolute = &absolute.with_file_name(name.replace('[', "[[]"));
    let mut names = Vec::new();
    let mut cmd = command(tools, unzip);
    cmd.arg("-Z1").arg(absolute);
    lines(tools, cmd, Vec::new(), &mut |line| {
        names.push(line.to_owned());
    })
    .ok_or("unreadable")?;
    for number in 1..=500u32 {
        let name = format!("ppt/slides/slide{number}.xml");
        if !names.contains(&name) {
            break;
        }
        let mut xml = String::new();
        let mut cmd = command(tools, unzip);
        cmd.arg("-p").arg(absolute).arg(&name);
        lines(tools, cmd, Vec::new(), &mut |line| xml.push_str(line)).ok_or("unreadable")?;
        file.pages = number;
        file.passages
            .extend(text::passages(&text::slide_text(&xml), Some(number)));
    }
    Ok(())
}

fn command(tools: &Tools, program: &Path) -> Command {
    let path = std::env::join_paths(["/usr/bin", "/bin"].map(PathBuf::from)).unwrap_or_default();
    let mut cmd = process::command(program, &tools.home, &path);
    // Without it `textutil` writes accents as question marks.
    cmd.env("LANG", "es_AR.UTF-8").current_dir("/");
    cmd
}

/// Run a program to its end, line by line. `None` if it failed or Campus is closing.
fn lines(tools: &Tools, cmd: Command, input: Vec<u8>, on_line: &mut dyn FnMut(&str)) -> Option<()> {
    lines_in(READ_WALL, tools, cmd, input, on_line)
}

fn lines_in(
    wall: Duration,
    tools: &Tools,
    cmd: Command,
    input: Vec<u8>,
    on_line: &mut dyn FnMut(&str),
) -> Option<()> {
    let limits = Limits {
        wall,
        line_bytes: 32 << 20,
        total_bytes: 512 << 20,
        grace: Duration::from_millis(300),
    };
    let (running, mut stdin) = Running::spawn(cmd, limits).ok()?;
    // On its own thread: the answers start before the last question is written.
    std::thread::spawn(move || stdin.write_all(&input));
    let closing = tools.closing.clone();
    let end = running.supervise(
        &|| closing.load(Ordering::Relaxed).then_some("shutdown"),
        &mut |line| {
            on_line(line);
            None
        },
    );
    matches!(end, End::Exited { ok: true, .. }).then_some(())
}

/// One vector per text, in order, or `None` where this computer cannot make them.
fn embed(tools: &Tools, texts: &[String], wall: Duration) -> Option<Vec<Vec<i8>>> {
    if texts.is_empty() {
        return None;
    }
    let mut input = Vec::new();
    for text in texts {
        serde_json::to_writer(&mut input, text).ok()?;
        input.push(b'\n');
    }
    let mut cmd = command(tools, tools.helper.as_deref()?);
    cmd.arg("embed");
    let mut out = Vec::with_capacity(texts.len());
    lines_in(wall, tools, cmd, input, &mut |line| {
        let answer: Value = serde_json::from_str(line).unwrap_or_default();
        out.push(unpack(answer["v"].as_str().unwrap_or("")));
    })?;
    (out.len() == texts.len()).then_some(out)
}

fn unpack(text: &str) -> Vec<i8> {
    STANDARD
        .decode(text)
        .unwrap_or_default()
        .into_iter()
        .map(u8::cast_signed)
        .collect()
}

fn pack(vector: &[i8]) -> String {
    STANDARD.encode(
        vector
            .iter()
            .map(|b| b.cast_unsigned())
            .collect::<Vec<u8>>(),
    )
}

/// One file per folder, named by its path. FNV-1a: it only has to be the same tomorrow.
fn cache_file(cache: &Path, root: &Path) -> PathBuf {
    let hash = root
        .as_os_str()
        .as_encoded_bytes()
        .iter()
        .fold(0xcbf2_9ce4_8422_2325u64, |h, b| {
            (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3)
        });
    cache.join(format!("{hash:016x}.json"))
}

fn save(tools: &Tools, root: &Path, shelf: &Shelf) {
    let Some(cache) = tools.cache.as_deref() else {
        return;
    };
    let files: Map<String, Value> = shelf
        .files
        .read()
        .expect("files lock")
        .iter()
        .map(|(path, f)| {
            let passages: Vec<Value> = f
                .passages
                .iter()
                .map(|p| {
                    let vectors: Vec<String> = p.vectors.iter().map(|v| pack(v)).collect();
                    json!([p.page, p.heading, p.text, vectors])
                })
                .collect();
            let file = json!({
                "m": f.mtime_ms, "s": f.size, "n": f.pages, "o": f.scanned,
                "e": f.problem, "b": f.bare, "a": f.by_model, "p": passages,
            });
            (path.clone(), file)
        })
        .collect();
    let whole = json!({ "v": CACHE_VERSION, "root": root.to_string_lossy(), "files": files });
    // It is a copy: failing to keep it costs reading again, nothing else.
    let _ = write_private(&cache_file(cache, root), whole.to_string().as_bytes());
}

/// Whole or not at all, and only for this user: it holds what their notes say.
fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let part = path.with_extension("part");
    let _ = std::fs::remove_file(&part);
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let kept = options
        .open(&part)
        .and_then(|mut file| file.write_all(bytes))
        .and_then(|()| std::fs::rename(&part, path));
    if kept.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    kept
}

fn load(cache: &Path, root: &Path) -> Option<BTreeMap<String, File>> {
    let bytes = std::fs::read(cache_file(cache, root)).ok()?;
    let whole: Value = serde_json::from_slice(&bytes).ok()?;
    if whole["v"] != json!(CACHE_VERSION) || whole["root"] != json!(root.to_string_lossy()) {
        return None;
    }
    let mut out = BTreeMap::new();
    for (path, f) in whole["files"].as_object()? {
        // It may have been the moment and not the file: each launch gives it another try.
        if f["e"] == "unreadable" {
            continue;
        }
        let passages = f["p"]
            .as_array()?
            .iter()
            .map(|p| {
                Some(Passage {
                    page: p[0].as_u64().and_then(|n| u32::try_from(n).ok()),
                    heading: p[1].as_str().map(str::to_owned),
                    text: p[2].as_str()?.to_owned(),
                    vectors: p[3]
                        .as_array()?
                        .iter()
                        .filter_map(Value::as_str)
                        .map(unpack)
                        .collect(),
                })
            })
            .collect::<Option<Vec<_>>>()?;
        let mut file = File {
            mtime_ms: f["m"].as_f64()?,
            size: f["s"].as_u64()?,
            pages: u32::try_from(f["n"].as_u64()?).ok()?,
            scanned: f["o"] == json!(true),
            bare: f["b"] == json!(true) || f["e"] == "unsupported",
            by_model: f["a"].as_bool(),
            problem: f["e"].as_str().map(str::to_owned),
            passages,
            counts: Vec::new(),
        };
        file.count();
        out.insert(path.clone(), file);
    }
    Some(out)
}

fn state(shelf: &Shelf) -> Value {
    let (done, total, current) = shelf.progress.lock().expect("progress lock").clone();
    let files: Vec<Value> = shelf
        .files
        .read()
        .expect("files lock")
        .iter()
        .filter(|(_, f)| f.by_model != Some(true))
        .map(|(path, f)| {
            json!({
                "path": path, "pages": f.pages, "scanned": f.scanned,
                "passages": f.passages.len(), "problem": f.problem,
            })
        })
        .collect();
    json!({
        "reading": shelf.reading.load(Ordering::Acquire),
        "done": done, "total": total, "current": current, "files": files,
    })
}

/// A page of a PDF as a picture, and how many pages there are.
fn picture(tools: &Tools, pdf: &Path, page: u64, width: u64) -> Option<(Vec<u8>, u64)> {
    let mut cmd = command(tools, tools.helper.as_deref()?);
    cmd.arg("page")
        .arg(pdf)
        .args([page.to_string(), width.to_string()]);
    let mut found = None;
    lines_in(ASK_WALL, tools, cmd, Vec::new(), &mut |line| {
        let answer: Value = serde_json::from_str(line).unwrap_or_default();
        let image = answer["jpeg"]
            .as_str()
            .and_then(|b| STANDARD.decode(b).ok());
        found = image.zip(answer["pages"].as_u64());
    })?;
    found
}

/// `POST /sync`, `/state`, `/search`, `/page`, `/open` and `/reveal`, each naming a vault by its session id.
pub fn handle(
    req: &Request,
    sessions: &VaultSessions,
    options: &ApiOptions,
    library: &Library,
) -> Response {
    let echo = match admit(req, options, "POST") {
        Ok(echo) => echo,
        Err(answer) => return answer,
    };
    if req.method != "POST" {
        return refusal(405, ErrorCode::BadRequest, "method not allowed", echo);
    }
    let bad = |error| refusal(400, ErrorCode::BadRequest, error, echo);
    let Ok(Value::Object(payload)) = serde_json::from_slice(&req.body) else {
        return bad("invalid JSON");
    };
    let Some(repo) = payload
        .get("vault")
        .and_then(Value::as_str)
        .and_then(|id| sessions.get(id))
    else {
        let body = json!({ "ok": false, "code": "unknown_vault", "error": "unknown vault" });
        return json_response(404, &body, echo);
    };
    match req.path().strip_prefix(PREFIX) {
        Some("/sync") => json_response(200, &state(&library.sync(&repo)), echo),
        Some("/state") => json_response(200, &state(&library.shelf(repo.root())), echo),
        Some("/search") => {
            let query = payload.get("query").and_then(Value::as_str).unwrap_or("");
            if query.trim().is_empty() || query.len() > MOST_QUERY {
                return bad("query required");
            }
            let within: Vec<String> = payload
                .get("within")
                .and_then(Value::as_array)
                .map(|list| {
                    list.iter()
                        .filter_map(Value::as_str)
                        .map(str::to_owned)
                        .collect()
                })
                .unwrap_or_default();
            let most = payload
                .get("most")
                .and_then(Value::as_u64)
                .and_then(|n| usize::try_from(n).ok())
                .unwrap_or(8)
                .clamp(1, MOST_RESULTS);
            let shelf = library.shelf(repo.root());
            let passages = library.search(&shelf, query, &within, most);
            json_response(200, &json!({ "passages": passages }), echo)
        }
        Some("/page") => {
            let path = payload.get("path").and_then(Value::as_str).unwrap_or("");
            let number = |key, or| payload.get(key).map_or(Some(or), Value::as_u64);
            let (Some(page), Some(width)) = (number("page", 1), number("width", 1400)) else {
                return bad("page and width must be numbers");
            };
            let made = repo
                .resolve(path)
                .ok()
                .filter(|p| {
                    p.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) && p.is_file()
                })
                .and_then(|p| picture(&library.tools(), &p, page, width.clamp(200, 2400)));
            let Some((jpeg, pages)) = made else {
                return refusal(404, ErrorCode::NotFound, "no such page", echo);
            };
            let mut answer = json_response(200, &Value::Null, echo);
            answer.headers[0].1 = "image/jpeg".into();
            answer
                .headers
                .push(("x-campus-pages".into(), pages.to_string()));
            answer.body = jpeg;
            answer
        }
        // Shown in its folder: whatever it is, nothing runs.
        Some("/reveal") => {
            let path = payload.get("path").and_then(Value::as_str).unwrap_or("");
            let Some(file) = repo.resolve(path).ok().filter(|p| p.exists()) else {
                return refusal(404, ErrorCode::NotFound, "no such file", echo);
            };
            let tools = library.tools();
            let mut cmd = command(&tools, &library.opener);
            cmd.arg("-R").arg(file);
            let ok = lines_in(ASK_WALL, &tools, cmd, Vec::new(), &mut |_| {}).is_some();
            json_response(200, &json!({ "ok": ok }), echo)
        }
        Some("/open") => {
            let path = payload.get("path").and_then(Value::as_str).unwrap_or("");
            // Only what this shelf knows how to read: never a program, never a folder.
            // Judged by where it really is: `apunte.pdf` may be a link to a program.
            let file = repo.resolve(path).ok().filter(|p| {
                let name = p.file_name().and_then(|n| n.to_str());
                name.is_some_and(opens) && p.is_file()
            });
            let Some(file) = file else {
                return refusal(404, ErrorCode::NotFound, "no such document", echo);
            };
            let mut cmd = command(&library.tools(), &library.opener);
            cmd.arg(file);
            let tools = library.tools();
            let ok = lines_in(ASK_WALL, &tools, cmd, Vec::new(), &mut |_| {}).is_some();
            json_response(200, &json!({ "ok": ok }), echo)
        }
        _ => refusal(404, ErrorCode::BadRequest, "unknown endpoint", echo),
    }
}

#[cfg(all(test, unix))]
mod tests;
