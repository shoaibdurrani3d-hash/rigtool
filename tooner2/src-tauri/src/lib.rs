// The desktop shell is deliberately thin: a native window around the web app + file dialogs and file access.
use std::path::Path;
use std::process::Command;
use std::time::UNIX_EPOCH;

// P3 Launch (Layer Manager 🖼): open a layer's picture (written by the app into its data folder) in the chosen picture app, or in the
// system's default app for that file type. Only picture files, and only an app file that exists.
#[tauri::command]
fn open_in_app(path: String, app: Option<String>) -> Result<(), String> {
    let p = Path::new(&path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !p.is_file() || !["png", "jpg", "jpeg", "webp", "svg"].contains(&ext.as_str()) {
        return Err("not a picture file".into());
    }
    let app = app.filter(|a| !a.trim().is_empty());
    let mut c = match app {
        Some(a) => {
            if !Path::new(&a).exists() {
                return Err(format!("the picture app was not found: {a}"));
            }
            if cfg!(target_os = "macos") && a.ends_with(".app") {
                let mut c = Command::new("open");
                c.arg("-a").arg(&a).arg(&path);
                c
            } else {
                let mut c = Command::new(&a);
                c.arg(&path);
                c
            }
        }
        None => {
            let mut c = Command::new(if cfg!(target_os = "windows") {
                "explorer"
            } else if cfg!(target_os = "macos") {
                "open"
            } else {
                "xdg-open"
            });
            c.arg(&path);
            c
        }
    };
    c.spawn().map(|_| ()).map_err(|e| e.to_string())
}

// when a file was last saved (ms since 1970): Launch reads the picture back each time this changes
#[tauri::command]
fn file_mtime(path: String) -> Option<u64> {
    let t = std::fs::metadata(&path).ok()?.modified().ok()?;
    t.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as u64)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![open_in_app, file_mtime])
        .run(tauri::generate_context!())
        .expect("error while running Tooner 2");
}
