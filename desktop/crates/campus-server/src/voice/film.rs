//! A recording with something to look at: its scenes, drawn by the native helper, with
//! photographs from Wikimedia Commons or drawn by the student's own Codex.

use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;

use serde_json::{Value, json};

use super::{LINE_WALL, Line, Voice, size_of};
use crate::agent::{Painter, prompt};

/// Where films go, in the student's folder.
pub const FOLDER: &str = "Videos";

const MOST_SCENES: usize = 60;
const MOST_ITEMS: usize = 6;
const MOST_WORDS: usize = 160;
/// Where a film happens until something else is photographed: a student's things on the
/// orange of Campus, made for it with the same look as the rest.
const STUDIO: &[u8] = include_bytes!("assets/estudio.jpg");

/// What Codex draws for one film: each one is a minute of the student's plan.
const MOST_DRAWN: usize = 4;
const KINDS: [&str; 8] = [
    "title", "idea", "list", "compare", "steps", "bars", "time", "image",
];

/// One scene as the page asked for it, checked.
#[derive(Debug, Clone, PartialEq)]
pub struct Scene {
    /// The line it comes in with.
    pub line: usize,
    kind: String,
    title: String,
    items: Vec<String>,
    other_title: String,
    others: Vec<String>,
    values: Vec<f64>,
    /// What to look for, or to draw.
    find: String,
}

/// A picture that ended up in it, to say whose it is.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Picture {
    title: String,
    credit: String,
    page: String,
}

impl Picture {
    pub fn json(&self) -> Value {
        json!({ "title": self.title, "credit": self.credit, "page": self.page })
    }
}

/// `None` if any of it is not what a scene is.
pub fn scenes_of(value: Option<&Value>, lines: usize) -> Option<Vec<Scene>> {
    let list = match value {
        None | Some(Value::Null) => return Some(Vec::new()),
        Some(value) => value.as_array()?,
    };
    if list.len() > MOST_SCENES {
        return None;
    }
    let words = |value: &Value| -> Option<String> {
        let text = value.as_str().unwrap_or("").trim();
        (text.chars().count() <= MOST_WORDS && !text.contains('\0')).then(|| text.to_owned())
    };
    let several = |value: &Value| -> Option<Vec<String>> {
        let list = value.as_array().map_or(&[][..], Vec::as_slice);
        (list.len() <= MOST_ITEMS)
            .then(|| list.iter().map(words).collect::<Option<Vec<_>>>())
            .flatten()
    };
    let mut before = None;
    list.iter()
        .map(|one| {
            let line = usize::try_from(one["line"].as_u64()?).ok()?;
            let kind = one["kind"].as_str().filter(|kind| KINDS.contains(kind))?;
            if line >= lines || before.is_some_and(|before| line <= before) {
                return None;
            }
            before = Some(line);
            let values: Vec<f64> = one["values"]
                .as_array()
                .map_or(&[][..], Vec::as_slice)
                .iter()
                .map(Value::as_f64)
                .collect::<Option<_>>()?;
            let scene = Scene {
                line,
                kind: kind.into(),
                title: words(&one["title"])?,
                items: several(&one["items"])?,
                other_title: words(&one["otherTitle"])?,
                others: several(&one["others"])?,
                values,
                find: words(&one["find"])?,
            };
            let bars = scene.kind == "bars";
            let fits = !bars
                || (scene.values.len() == scene.items.len()
                    && scene.values.iter().all(|v| v.is_finite() && *v >= 0.0));
            fits.then_some(scene)
        })
        .collect()
}

/// Where photographs come from. Its own only in tests.
pub struct Commons {
    pub api: String,
    pub hosts: Vec<String>,
}

impl Default for Commons {
    fn default() -> Self {
        Self {
            api: "https://commons.wikimedia.org/w/api.php".into(),
            hosts: ["upload", "thumb"]
                .map(|name| format!("https://{name}.wikimedia.org/"))
                .into(),
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
struct Found {
    url: String,
    extension: &'static str,
    credit: String,
    page: String,
}

/// `<a href="…">Ana &amp; Leo</a>` → `Ana & Leo`.
fn plain(html: &str) -> String {
    let mut inside = false;
    let text: String = html
        .chars()
        .filter(|c| {
            match c {
                '<' => inside = true,
                '>' => {
                    inside = false;
                    return false;
                }
                _ => {}
            }
            !inside
        })
        .collect();
    let text = [
        ("&amp;", "&"),
        ("&quot;", "\""),
        ("&#039;", "'"),
        ("&#39;", "'"),
        ("&nbsp;", " "),
    ]
    .iter()
    .fold(text, |so, (sign, letter)| so.replace(sign, letter));
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The first that can be seen on a big screen, and is not in the film already.
fn pick(answer: &Value, hosts: &[String], used: &[String]) -> Option<Found> {
    let mut pages: Vec<&Value> = answer["query"]["pages"].as_array()?.iter().collect();
    pages.sort_by_key(|page| page["index"].as_u64());
    pages.into_iter().find_map(|page| {
        let info = &page["imageinfo"][0];
        let extension = match info["mime"].as_str()? {
            "image/jpeg" => "jpg",
            // A drawing arrives already turned into dots.
            "image/png" | "image/svg+xml" => "png",
            _ => return None,
        };
        let drawing = info["mime"] == "image/svg+xml";
        let wide = info["width"].as_u64()? >= 800 && info["height"].as_u64()? >= 500;
        let url = info["thumburl"].as_str()?;
        let about = info["descriptionurl"].as_str()?;
        if !(wide || drawing)
            || !hosts.iter().any(|host| url.starts_with(host))
            || used.iter().any(|one| one == about)
        {
            return None;
        }
        let said = |name: &str| plain(info["extmetadata"][name]["value"].as_str().unwrap_or(""));
        // Without a licence it cannot be said under which one it is shown.
        let license = Some(said("LicenseShortName")).filter(|name| !name.is_empty())?;
        let license = if license.eq_ignore_ascii_case("public domain") {
            "dominio público".into()
        } else {
            license
        };
        // The licence has to fit after it.
        let artist = said("Artist");
        let author = match artist.chars().count() {
            0 => "Autor sin nombrar".into(),
            1..=40 => artist,
            _ => artist.chars().take(39).chain(['…']).collect(),
        };
        Some(Found {
            url: url.into(),
            extension,
            credit: format!("{author} · {license} · Wikimedia Commons"),
            page: about.into(),
        })
    })
}

impl Voice {
    fn halted(&self) -> bool {
        self.0.stop_recording.load(Ordering::Relaxed) || self.0.closing.load(Ordering::Relaxed)
    }

    fn curl(&self, limit: &str) -> std::process::Command {
        let mut curl = self.command(Path::new("/usr/bin/curl"));
        curl.args(["--fail", "--silent", "--show-error", "--location"])
            .args(["--proto", self.0.schemes, "--proto-redir", self.0.schemes])
            .args(["--max-time", "40", "--max-filesize", limit])
            // An address is one address: no `[1-9]` or `{a,b}` in what came from outside.
            .arg("--globoff")
            // Who is asking, as they want it; nothing about the student.
            .args(["--user-agent", "Campus/0.2 (desktop study app)"]);
        curl
    }

    /// A photograph from Commons for this scene, into `desk`.
    fn look_for(
        &self,
        desk: &Path,
        at: usize,
        find: &str,
        used: &[String],
    ) -> Option<(PathBuf, Picture)> {
        let commons = &self.0.commons;
        // Fewer words find more: the last one goes if there was nothing.
        let mut words: Vec<&str> = find.split_whitespace().collect();
        let mut tries = 0;
        while !words.is_empty() && tries < 4 && !self.halted() {
            tries += 1;
            let mut curl = self.curl("4M");
            curl.args(["--get", "--url", &commons.api]);
            for (key, value) in [
                ("action", "query"),
                ("format", "json"),
                ("formatversion", "2"),
                ("generator", "search"),
                ("gsrnamespace", "6"),
                ("gsrlimit", "12"),
                ("prop", "imageinfo"),
                ("iiprop", "url|mime|size|extmetadata"),
                ("iiextmetadatafilter", "LicenseShortName|Artist"),
                ("iiurlwidth", "1920"),
                (
                    "gsrsearch",
                    &format!("filetype:bitmap|drawing {}", words.join(" ")),
                ),
            ] {
                curl.args(["--data-urlencode", &format!("{key}={value}")]);
            }
            let mut said = String::new();
            let stop = &self.0.stop_recording;
            let asked = self.run(curl, Vec::new(), LINE_WALL, stop, &mut |line| {
                said.push_str(line);
            });
            if asked.is_err() {
                return None;
            }
            let answer: Value = serde_json::from_str(&said).ok()?;
            if answer["error"].is_object() {
                // "Search is currently too busy": a moment later it is not.
                std::thread::sleep(self.0.breath);
                continue;
            }
            let Some(found) = pick(&answer, &commons.hosts, used) else {
                words.pop();
                continue;
            };
            let file = desk.join(format!("foto-{at}.{}", found.extension));
            let mut curl = self.curl("40M");
            curl.arg("--output").arg(&file).args(["--url", &found.url]);
            let brought = self.run(curl, Vec::new(), LINE_WALL, stop, &mut |_| {});
            return (brought.is_ok() && size_of(&file) > 0).then_some((
                file,
                Picture {
                    title: String::new(),
                    credit: found.credit,
                    page: found.page,
                },
            ));
        }
        None
    }

    /// What Codex draws, two at once and in the time it takes the voice to be ready.
    fn draw(&self, desk: &Path, scenes: &[Scene]) -> Vec<(usize, PathBuf)> {
        let painter: &Painter = &self.0.painter;
        let Some(ready) = painter.ready() else {
            return Vec::new();
        };
        let empty = desk.join("vacio");
        if std::fs::create_dir(&empty).is_err() {
            return Vec::new();
        }
        let asked: Vec<(usize, &Scene)> = scenes
            .iter()
            .enumerate()
            .filter(|(_, scene)| scene.kind == "image")
            .take(MOST_DRAWN)
            .collect();
        let mut drawn = Vec::new();
        for pair in asked.chunks(2) {
            std::thread::scope(|s| {
                let hands: Vec<_> = pair
                    .iter()
                    .map(|(at, scene)| {
                        let (ready, empty) = (&ready, &empty);
                        s.spawn(move || {
                            let made = painter.paint(
                                ready,
                                empty,
                                prompt(&scene.find, &scene.title),
                                &|| self.halted(),
                            )?;
                            // Codex keeps its own; the film works on a copy.
                            let extension = made.extension()?.to_str()?.to_owned();
                            let file = desk.join(format!("dibujo-{at}.{extension}"));
                            std::fs::copy(&made, &file).ok()?;
                            Some((*at, file))
                        })
                    })
                    .collect();
                drawn.extend(hands.into_iter().filter_map(|h| h.join().ok().flatten()));
            });
        }
        drawn
    }

    /// The recording is on the desk: this puts the film beside it.
    pub(super) fn film(
        &self,
        desk: &Path,
        lines: &[Line],
        marks: &[f64],
        scenes: &[Scene],
        codex: bool,
    ) -> Result<(), &'static str> {
        let helper = self.0.helper.as_deref().ok_or("unsupported")?;
        self.change(|job| job.drawing = Some(0.0));
        let mut drawn = if codex {
            self.draw(desk, scenes)
        } else {
            Vec::new()
        };
        let mut pictures: Vec<Picture> = Vec::new();
        let mut script = Vec::new();
        for (at, scene) in scenes.iter().enumerate() {
            let mut one = json!({
                "kind": scene.kind, "title": scene.title, "items": scene.items,
                "otherTitle": scene.other_title, "others": scene.others, "values": scene.values,
                "at": if at == 0 { 0.0 } else { *marks.get(scene.line).ok_or("voice_failed")? },
            });
            if scene.kind == "image" {
                let found = match drawn.iter().position(|(who, _)| *who == at) {
                    Some(place) => Some((
                        drawn.swap_remove(place).1,
                        Picture {
                            credit: "Imagen generada con Codex".into(),
                            ..Picture::default()
                        },
                    )),
                    None => {
                        let used: Vec<_> = pictures.iter().map(|p| p.page.clone()).collect();
                        self.look_for(desk, at, &scene.find, &used)
                    }
                };
                // Nothing to show: the words stay, on their own.
                if let Some((file, mut picture)) = found {
                    picture.title.clone_from(&scene.title);
                    // What Codex draws is asked for with room for the words; a PNG from
                    // Commons is a diagram more often than not.
                    let photo =
                        picture.page.is_empty() || file.extension().is_some_and(|e| e == "jpg");
                    one["image"] = json!(file);
                    one["photo"] = json!(photo);
                    one["credit"] = json!(picture.credit);
                    pictures.push(picture);
                }
            }
            script.push(one);
        }
        if self.halted() {
            return Err("stopped");
        }
        let said: Vec<Value> = lines
            .iter()
            .zip(marks)
            .map(|(line, at)| json!({ "who": line.who, "text": line.text, "at": at }))
            .collect();
        // Without it there is still a wall.
        let studio = desk.join("estudio.jpg");
        let _ = std::fs::write(&studio, STUDIO);
        let input = json!({
            "studio": studio, "audio": desk.join("todo.m4a"), "out": desk.join("todo.mp4"),
            "lines": said, "scenes": script,
        });
        // It opens pictures strangers made: it has nowhere to send anything.
        let mut cmd = self.command(Path::new("/usr/bin/sandbox-exec"));
        cmd.args(["-p", "(version 1)(allow default)(deny network*)"])
            .arg(helper)
            .arg("film");
        let mut problem = "film_failed";
        self.run(
            cmd,
            input.to_string().into_bytes(),
            LINE_WALL * 10,
            &self.0.stop_recording,
            &mut |line| {
                let said: Value = serde_json::from_str(line).unwrap_or_default();
                if let Some(share) = said["drawn"].as_f64() {
                    self.change(|job| job.drawing = Some(share));
                }
                if said["error"] == "cannot_write" {
                    problem = "no_space";
                }
            },
        )
        .map_err(|why| if why == "stopped" { "stopped" } else { problem })?;
        self.change(|job| job.pictures = pictures);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(index: u64, mime: &str, width: u64, about: &str) -> Value {
        json!({ "index": index, "imageinfo": [{
            "mime": mime, "width": width, "height": 900,
            "thumburl": format!("https://upload.wikimedia.org/{about}"),
            "descriptionurl": about,
            "extmetadata": {
                "LicenseShortName": { "value": "CC BY-SA 4.0" },
                "Artist": { "value": "<a href=\"//x\">Ana &amp;\n Leo</a>" },
            },
        }]})
    }

    #[test]
    fn a_picture_has_to_be_big_free_and_from_there() {
        let hosts = Commons::default().hosts;
        let answer = json!({ "query": { "pages": [
            page(3, "image/jpeg", 2000, "tres"), page(1, "image/jpeg", 300, "chica"),
            page(2, "image/tiff", 2000, "rara"), page(4, "image/svg+xml", 200, "dibujo"),
        ]}});
        let first = pick(&answer, &hosts, &[]).unwrap();
        assert_eq!((first.page.as_str(), first.extension), ("tres", "jpg"));
        assert_eq!(first.credit, "Ana & Leo · CC BY-SA 4.0 · Wikimedia Commons");
        let second = pick(&answer, &hosts, &["tres".into()]).unwrap();
        assert_eq!((second.page.as_str(), second.extension), ("dibujo", "png"));
        assert_eq!(pick(&answer, &["https://otra.com/".into()], &[]), None);

        let mut bare = json!({ "query": { "pages": [page(1, "image/jpeg", 2000, "x")] }});
        bare["query"]["pages"][0]["imageinfo"][0]["extmetadata"] = json!({});
        assert_eq!(pick(&bare, &hosts, &[]), None);
    }

    #[test]
    fn scenes_are_checked_before_anything_is_said() {
        let of = |v: Value| scenes_of(Some(&v), 5);
        assert_eq!(scenes_of(None, 5), Some(vec![]));
        assert_eq!(
            of(json!([{ "line": 0, "kind": "title", "title": "Hola" }, { "line": 3, "kind": "idea" }]))
                .unwrap()
                .len(),
            2
        );
        for bad in [
            json!([{ "line": 5, "kind": "idea" }]),
            json!([{ "line": 1, "kind": "otra" }]),
            json!([{ "line": 1, "kind": "idea" }, { "line": 1, "kind": "idea" }]),
            json!([{ "line": 1, "kind": "bars", "items": ["a", "b"], "values": [1] }]),
            json!([{ "line": 1, "kind": "bars", "items": ["a"], "values": [-1] }]),
            json!([{ "line": 1, "kind": "idea", "title": "x".repeat(200) }]),
            json!([{ "line": 1, "kind": "list", "items": ["a", "a", "a", "a", "a", "a", "a"] }]),
        ] {
            assert_eq!(of(bad.clone()), None, "{bad}");
        }
    }
}
