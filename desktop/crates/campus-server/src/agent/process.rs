//! Child processes with bounds: no shell, a clean environment, their own
//! process group, a deadline, an output cap, and a kill that reaches
//! grandchildren.

use std::ffi::OsString;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{Receiver, RecvTimeoutError, SyncSender, sync_channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Everything a child inherits. Notably absent: API keys (the student's own
/// login is what must be used) and anything another agent session exported.
const INHERITED: [&str; 16] = [
    "USER",
    "LOGNAME",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "TMPDIR",
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "NO_PROXY",
    "https_proxy",
    "http_proxy",
    "no_proxy",
    "SSL_CERT_FILE",
    "NODE_EXTRA_CA_CERTS",
    "CLAUDE_CONFIG_DIR",
    "CODEX_HOME",
];

pub fn command(program: &Path, home: &Path, path: &OsString) -> Command {
    let mut cmd = Command::new(program);
    cmd.env_clear().env("HOME", home).env("PATH", path);
    for name in INHERITED {
        if let Some(value) = std::env::var_os(name) {
            cmd.env(name, value);
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
        // SAFETY: runs between fork and exec, and calls nothing that is not
        // async-signal-safe.
        unsafe { cmd.pre_exec(signals::release) };
    }
    cmd
}

#[derive(Debug, Clone)]
pub struct Limits {
    pub wall: Duration,
    /// A longer line is skipped, not fatal: it is a tool result we never show.
    pub line_bytes: usize,
    pub total_bytes: usize,
    /// Between the polite signal and the final one.
    pub grace: Duration,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum End {
    Exited { ok: bool, stderr: String },
    Stopped(&'static str),
}

enum Out {
    Line(String),
    Overflow,
}

fn read_lines(stdout: impl Read, limits: &Limits, tx: &SyncSender<Out>) {
    let mut reader = BufReader::with_capacity(64 * 1024, stdout);
    let (mut line, mut total, mut skipping) = (Vec::new(), 0usize, false);
    loop {
        let Ok(chunk) = reader.fill_buf() else { return };
        if chunk.is_empty() {
            if !line.is_empty() && !skipping {
                let _ = tx.send(Out::Line(String::from_utf8_lossy(&line).into_owned()));
            }
            return;
        }
        let newline = chunk.iter().position(|b| *b == b'\n');
        let used = newline.map_or(chunk.len(), |i| i + 1);
        if line.len() + used > limits.line_bytes {
            skipping = true;
            line.clear();
        }
        if !skipping {
            line.extend_from_slice(&chunk[..newline.unwrap_or(used)]);
        }
        reader.consume(used);
        total += used;
        if total > limits.total_bytes {
            let _ = tx.send(Out::Overflow);
            return;
        }
        if newline.is_some() {
            if !skipping
                && tx
                    .send(Out::Line(String::from_utf8_lossy(&line).into_owned()))
                    .is_err()
            {
                return;
            }
            line.clear();
            skipping = false;
        }
    }
}

const STDERR_TAIL: usize = 4096;
/// How long the last words of a child that ended may take.
const DRAIN: Duration = Duration::from_secs(5);

fn keep_tail(mut stderr: impl Read, tail: &Mutex<Vec<u8>>) {
    let mut buf = [0u8; 4096];
    while let Ok(n) = stderr.read(&mut buf) {
        if n == 0 {
            return;
        }
        let mut tail = tail.lock().expect("stderr lock");
        tail.extend_from_slice(&buf[..n]);
        let extra = tail.len().saturating_sub(STDERR_TAIL);
        tail.drain(..extra);
    }
}

pub struct Running {
    child: Child,
    lines: Receiver<Out>,
    stderr: Arc<Mutex<Vec<u8>>>,
    started: Instant,
    limits: Limits,
}

impl Running {
    pub fn spawn(mut cmd: Command, limits: Limits) -> std::io::Result<(Self, ChildStdin)> {
        if !cfg!(unix) {
            // Killing a whole tree needs a Job Object there; not written yet.
            return Err(std::io::ErrorKind::Unsupported.into());
        }
        let mut child = cmd
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        let stdin = child.stdin.take().expect("piped stdin");
        let stdout = child.stdout.take().expect("piped stdout");
        let stderr_pipe = child.stderr.take().expect("piped stderr");
        let (tx, lines) = sync_channel(256);
        let reader_limits = limits.clone();
        std::thread::spawn(move || read_lines(stdout, &reader_limits, &tx));
        let stderr = Arc::new(Mutex::new(Vec::new()));
        let sink = stderr.clone();
        std::thread::spawn(move || keep_tail(stderr_pipe, &sink));
        Ok((
            Self {
                child,
                lines,
                stderr,
                started: Instant::now(),
                limits,
            },
            stdin,
        ))
    }

    /// Feed lines to `on_line` until the child ends or `interrupted` (asked
    /// at least every 50 ms) or `on_line` names a reason to stop it. The child
    /// and its descendants are gone when this returns.
    pub fn supervise(
        mut self,
        interrupted: &dyn Fn() -> Option<&'static str>,
        on_line: &mut dyn FnMut(&str) -> Option<&'static str>,
    ) -> End {
        let mut stop = None;
        let mut exited = None;
        while stop.is_none() {
            match self.lines.recv_timeout(Duration::from_millis(50)) {
                Ok(Out::Line(line)) => stop = on_line(&line),
                Ok(Out::Overflow) => stop = Some("output_limit"),
                Err(RecvTimeoutError::Timeout) => {}
                // stdout closed: only the exit status is left to wait for.
                Err(RecvTimeoutError::Disconnected) => {
                    std::thread::sleep(Duration::from_millis(10));
                }
            }
            if stop.is_none() {
                stop = interrupted();
            }
            if stop.is_none() && self.started.elapsed() > self.limits.wall {
                stop = Some("timeout");
            }
            if stop.is_none()
                && let Ok(Some(status)) = self.child.try_wait()
            {
                exited = Some(status);
                break;
            }
        }
        let Some(status) = exited else {
            self.terminate();
            return End::Stopped(stop.unwrap_or("cancelled"));
        };
        // What it left running ends with it.
        signal_group(self.child.id(), Signal::Kill);
        // Whatever was still in the pipe. A grandchild that left the group may hold it
        // open, so this waits for silence, not for the end of the stream, and not forever.
        let until = Instant::now() + DRAIN;
        while Instant::now() < until
            && let Ok(out) = self.lines.recv_timeout(Duration::from_millis(300))
        {
            let reason = match out {
                Out::Line(line) => on_line(&line),
                Out::Overflow => Some("output_limit"),
            };
            if let Some(reason) = reason {
                return End::Stopped(reason);
            }
        }
        let tail = self.stderr.lock().expect("stderr lock");
        End::Exited {
            ok: status.success(),
            stderr: String::from_utf8_lossy(&tail).into_owned(),
        }
    }

    fn terminate(&mut self) {
        let pid = self.child.id();
        // Codex gives each command it runs a group of its own, so the group
        // signal alone would leave them behind.
        let mut tree = descendants(pid);
        signal_group(pid, Signal::Term);
        for p in &tree {
            signal(*p, Signal::Term);
        }
        let deadline = Instant::now() + self.limits.grace;
        while Instant::now() < deadline && !matches!(self.child.try_wait(), Ok(Some(_))) {
            tree.extend(descendants(pid));
            std::thread::sleep(Duration::from_millis(20));
        }
        tree.sort_unstable();
        tree.dedup();
        signal_group(pid, Signal::Kill);
        for p in tree {
            signal(p, Signal::Kill);
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Run to completion and return stdout, or `None` on any failure.
pub fn capture(cmd: Command, input: &[u8], wall: Duration) -> Option<String> {
    let limits = Limits {
        wall,
        line_bytes: 64 * 1024,
        total_bytes: 256 * 1024,
        grace: Duration::from_millis(200),
    };
    let (running, mut stdin) = Running::spawn(cmd, limits).ok()?;
    // Small enough to fit in the pipe, so this cannot block.
    let _ = stdin.write_all(input);
    drop(stdin);
    let mut out = String::new();
    let end = running.supervise(&|| None, &mut |line| {
        out.push_str(line);
        out.push('\n');
        None
    });
    matches!(end, End::Exited { ok: true, .. }).then_some(out)
}

#[derive(Clone, Copy)]
enum Signal {
    Term,
    Kill,
}

#[cfg(unix)]
fn raw(signal: Signal) -> libc::c_int {
    match signal {
        Signal::Term => libc::SIGTERM,
        Signal::Kill => libc::SIGKILL,
    }
}

#[cfg(unix)]
fn signal_group(pid: u32, signal: Signal) {
    if let Ok(pid) = libc::pid_t::try_from(pid)
        && pid > 1
    {
        // SAFETY: plain syscall. The group is the child's own (`process_group(0)`).
        unsafe { libc::killpg(pid, raw(signal)) };
    }
}

#[cfg(unix)]
fn signal(pid: u32, signal: Signal) {
    if let Ok(pid) = libc::pid_t::try_from(pid)
        && pid > 1
    {
        // SAFETY: plain syscall on a pid seen moments ago under our child.
        unsafe { libc::kill(pid, raw(signal)) };
    }
}

#[cfg(not(unix))]
fn signal_group(_pid: u32, _signal: Signal) {}
#[cfg(not(unix))]
fn signal(_pid: u32, _signal: Signal) {}

#[cfg(target_os = "macos")]
fn descendants(pid: u32) -> Vec<u32> {
    let mut found = Vec::new();
    let mut queue = vec![pid];
    while let Some(parent) = queue.pop() {
        let mut pids = [0 as libc::pid_t; 512];
        // SAFETY: the buffer and its size in bytes describe the same array.
        let n = unsafe {
            libc::proc_listchildpids(
                parent.cast_signed(),
                pids.as_mut_ptr().cast(),
                libc::c_int::try_from(size_of_val(&pids)).unwrap_or(0),
            )
        };
        for p in pids.iter().take(usize::try_from(n).unwrap_or(0)) {
            if let Ok(p) = u32::try_from(*p)
                && p > 1
                && !found.contains(&p)
            {
                found.push(p);
                queue.push(p);
            }
        }
    }
    found
}

#[cfg(not(target_os = "macos"))]
fn descendants(_pid: u32) -> Vec<u32> {
    Vec::new()
}

/// Ending the app must end its children, also when the app is told to quit by
/// a signal rather than by its menu.
#[cfg(unix)]
mod signals {
    fn set() -> libc::sigset_t {
        // SAFETY: `sigemptyset` initialises the set before it is read.
        unsafe {
            let mut set = std::mem::zeroed();
            libc::sigemptyset(&raw mut set);
            for s in [libc::SIGINT, libc::SIGTERM, libc::SIGHUP] {
                libc::sigaddset(&raw mut set, s);
            }
            set
        }
    }

    pub fn hold() {
        let set = set();
        // SAFETY: only changes this thread's mask. Later threads inherit it, and so do
        // children: `release` is for them.
        unsafe { libc::pthread_sigmask(libc::SIG_BLOCK, &raw const set, std::ptr::null_mut()) };
    }

    /// In a child, before it is another program: a held `TERM` would never arrive, and
    /// ending it would always take the whole grace and a `KILL`.
    pub fn release() -> std::io::Result<()> {
        let set = set();
        // SAFETY: only changes the mask of the one thread there is.
        match unsafe {
            libc::pthread_sigmask(libc::SIG_UNBLOCK, &raw const set, std::ptr::null_mut())
        } {
            0 => Ok(()),
            error => Err(std::io::Error::from_raw_os_error(error)),
        }
    }

    pub fn wait() -> i32 {
        let (set, mut signal) = (set(), 0);
        // SAFETY: both pointers are valid for the call.
        unsafe { libc::sigwait(&raw const set, &raw mut signal) };
        signal
    }
}

/// Call first thing in `main`, before any thread exists.
pub fn hold_termination_signals() {
    #[cfg(unix)]
    signals::hold();
}

/// After `hold_termination_signals`: run `cleanup` on INT/TERM/HUP, then exit.
pub fn on_termination(cleanup: impl FnOnce() + Send + 'static) {
    #[cfg(unix)]
    std::thread::spawn(move || {
        let signal = signals::wait();
        cleanup();
        std::process::exit(128 + signal);
    });
    #[cfg(not(unix))]
    drop(cleanup);
}
