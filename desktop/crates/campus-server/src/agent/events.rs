//! An append-only event log a page reads by long polling. The desktop's custom
//! protocol answers a request once, whole, so nothing here streams.

use std::sync::{Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

struct State {
    events: Vec<(u64, Value)>,
    next: u64,
    finished: Option<Instant>,
    waiting: usize,
    last_read: Instant,
}

pub struct EventLog {
    state: Mutex<State>,
    changed: Condvar,
}

impl Default for EventLog {
    fn default() -> Self {
        Self {
            state: Mutex::new(State {
                events: Vec::new(),
                next: 1,
                finished: None,
                waiting: 0,
                last_read: Instant::now(),
            }),
            changed: Condvar::new(),
        }
    }
}

impl EventLog {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().expect("event log lock")
    }

    fn append(state: &mut State, mut event: Value) {
        if state.finished.is_some() {
            return;
        }
        let seq = state.next;
        state.next += 1;
        event["seq"] = json!(seq);
        state.events.push((seq, event));
    }

    pub fn push(&self, event: Value) {
        Self::append(&mut self.lock(), event);
        self.changed.notify_all();
    }

    /// For events that only matter while they are the latest (a sound level, a
    /// partial transcript): the previous one of the same type is dropped.
    pub fn push_latest(&self, event: Value) {
        let mut state = self.lock();
        state.events.retain(|(_, e)| e["type"] != event["type"]);
        Self::append(&mut state, event);
        drop(state);
        self.changed.notify_all();
    }

    /// The last event. Anything pushed later is ignored.
    pub fn finish(&self, event: Value) {
        let mut state = self.lock();
        Self::append(&mut state, event);
        state.finished.get_or_insert_with(Instant::now);
        drop(state);
        self.changed.notify_all();
    }

    pub fn finished_at(&self) -> Option<Instant> {
        self.lock().finished
    }

    /// Block until finished, at most `wait`.
    pub fn wait_finished(&self, wait: Duration) {
        let _ = self
            .changed
            .wait_timeout_while(self.lock(), wait, |s| s.finished.is_none());
    }

    /// How long nobody has been reading.
    pub fn unread_for(&self) -> Duration {
        let state = self.lock();
        if state.waiting > 0 {
            Duration::ZERO
        } else {
            state.last_read.elapsed()
        }
    }

    /// Events after `after`, waiting up to `wait` for the first one.
    pub fn poll(&self, after: u64, wait: Duration) -> (Vec<Value>, bool) {
        let mut state = self.lock();
        state.waiting += 1;
        let had = |s: &State| s.finished.is_some() || s.next > after.saturating_add(1);
        if !had(&state) {
            state = self
                .changed
                .wait_timeout_while(state, wait, |s| !had(s))
                .expect("event log lock")
                .0;
            // Let a burst of tokens land in one answer.
            if state.finished.is_none() {
                drop(state);
                std::thread::sleep(Duration::from_millis(30));
                state = self.lock();
            }
        }
        state.waiting -= 1;
        state.last_read = Instant::now();
        let events = state
            .events
            .iter()
            .filter(|(seq, _)| *seq > after)
            .map(|(_, e)| e.clone())
            .collect();
        (events, state.finished.is_some())
    }
}
