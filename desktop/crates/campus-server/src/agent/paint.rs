//! One picture at a time from the student's own Codex, which draws with their plan.
//!
//! It gets a prompt and an empty directory: no commands, no files, no web. Codex keeps
//! what it draws in its own folder, under the id of the conversation.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::Value;

use super::cli::{self, Cli, Reach};
use super::process::{self, End, Limits, Running};

const WALL: Duration = Duration::from_secs(300);
const FEATURE: &str = "image_generation";

/// How everything Campus asks for looks: the light and the orange of its own film, a real
/// thing in front of a camera. Never glass or words: Campus puts those on top itself, sharp
/// and always the same. What exists and has a face of its own is not made up.
const LOOK: &str = "The look, always the same: a photorealistic studio photograph, as for a \
premium product launch, on a seamless backdrop of vivid warm orange (#FB4F14) that fills the \
whole frame, a little lighter at the top left. Large soft key light from the top left, bright and \
even, crisp highlights, a soft natural contact shadow. True materials, true wear, true colours, \
every detail sharp, 85 mm lens.\n\
Composition: ONE object as the hero, seen from a low three-quarter angle and tilted about 12 \
degrees, as if caught in mid-air just above the ground (standing, if tilting it would spill it or \
make no sense). It fills 85% of the height in the right 45% of the frame, whole, with a little \
air above it. The left 55% is plain empty backdrop.\n\
If the subject is a kind of place or a scene that does not fit in a studio, photograph it on \
location in clear daylight from the left, clean and uncluttered, with the same framing.\n\
Physically and factually accurate: the right parts, in the right number, connected as in reality.\n\
Not an illustration, not a 3D render, no neon, no haze, no dark mood. No glass panels, screens \
or interface. No text, letters, numbers, labels, logos or watermarks.\n\n\
Exception: if the subject is one particular thing that exists or existed, such as a named \
building, place, person, work of art or document, do not generate anything: answer NO and stop.";

/// What to ask for so that it draws this one thing, landscape, in the look of Campus.
pub fn prompt(subject: &str, about: &str) -> String {
    format!(
        "Generate exactly one image with your image generation tool, landscape 16:9, and then \
         stop. It illustrates a study video.\n\nSubject: {subject}\nWhat it shows in the video: \
         {about}\n\n{LOOK}"
    )
}

pub struct Painter {
    home: PathBuf,
    dirs: Vec<PathBuf>,
}

impl Painter {
    pub fn new(home: PathBuf, dirs: Vec<PathBuf>) -> Self {
        Self { home, dirs }
    }

    pub fn from_env(home: &Path) -> Self {
        Self::new(home.into(), cli::known_dirs(home))
    }

    fn command(&self, program: &Path, dir: &Path) -> std::process::Command {
        let mut cmd = process::command(program, &self.home, &cli::child_path(&self.dirs));
        cmd.env("TERM", "dumb")
            .env("GIT_DIR", "/var/empty")
            .current_dir(dir);
        cmd
    }

    /// The program and what to turn off, if this Codex can draw.
    pub fn ready(&self) -> Option<(PathBuf, Vec<&'static str>)> {
        let program = cli::find(Cli::Codex, &self.dirs)?;
        let mut ask = self.command(&program, Path::new("/"));
        ask.args(["features", "list"]);
        let list = process::capture(ask, b"", Duration::from_secs(10))?;
        let (off, hands) = cli::codex_features(&list);
        // Without these names there is no knowing what it could reach.
        (off.contains(&FEATURE) && hands.contains(&"shell_tool")).then(|| {
            let off = off.into_iter().filter(|name| *name != FEATURE);
            (program, off.chain(hands).collect())
        })
    }

    /// What it drew, in Codex's own folder; `None` if it did not.
    pub fn paint(
        &self,
        (program, off): &(PathBuf, Vec<&'static str>),
        empty: &Path,
        prompt: String,
        stop: &dyn Fn() -> bool,
    ) -> Option<PathBuf> {
        let mut cmd = self.command(program, empty);
        cmd.args(cli::arguments(
            Cli::Codex,
            Reach::Folder,
            empty,
            None,
            None,
            off,
        ));
        let limits = Limits {
            wall: WALL,
            // A picture may come whole in one line: it is skipped, the file is what counts.
            line_bytes: 4 << 20,
            total_bytes: 256 << 20,
            grace: Duration::from_secs(1),
        };
        let (running, mut stdin) = Running::spawn(cmd, limits).ok()?;
        std::thread::spawn(move || stdin.write_all(prompt.as_bytes()));
        let mut thread = None;
        let end = running.supervise(&|| stop().then_some("stopped"), &mut |line| {
            if let Ok(event) = serde_json::from_str::<Value>(line)
                && event["type"] == "thread.started"
            {
                thread = event["thread_id"].as_str().map(str::to_owned);
            }
            None
        });
        let thread = thread.filter(|id| cli::is_session_id(id))?;
        if !matches!(end, End::Exited { ok: true, .. }) {
            return None;
        }
        let own =
            std::env::var_os("CODEX_HOME").map_or_else(|| self.home.join(".codex"), PathBuf::from);
        std::fs::read_dir(own.join("generated_images").join(thread))
            .ok()?
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| {
                path.extension()
                    .is_some_and(|e| e == "png" || e == "jpg" || e == "webp")
            })
            .max_by_key(|path| path.metadata().and_then(|m| m.modified()).ok())
    }
}
