//! What a Mac app has around its page: the menu bar, and a side bar made of the
//! system's own glass. Everything here only asks the page to do something; the page
//! decides what is on the bar and what each thing does (`src/app/native-window.ts`).

pub mod menu;
pub mod rail;

use tauri::{AppHandle, Manager};

/// Tells the page that `id` was chosen: a section (`/today`) or an action (`buscar`).
pub fn tell(app: &AppHandle, id: &str) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    // JSON is JavaScript here: no id can become code.
    let detail = serde_json::Value::from(id);
    let _ = window.eval(format!(
        "window.dispatchEvent(new CustomEvent('campus:native',{{detail:{detail}}}))"
    ));
}
