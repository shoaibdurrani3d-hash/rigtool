// The desktop shell is deliberately thin: a native window around the web app + file dialogs and file access.
use std::path::Path;
use std::process::Command;
use std::time::UNIX_EPOCH;

// P3 Launch (Layer Manager 🖼): open a layer's picture (written by the app into its data folder) in the chosen picture app, or in the
// system's default app for that file type. Only picture files, and only an app file that exists.
#[tauri::command(async)]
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

// (async) = off the main thread: starting PowerShell takes a second or more, and the window froze that long when Voice & Lips opened.
// F9 Text to Speech (Cartoon Animator's TTS: the system's voices). Windows: System.Speech (the voices in Settings > Time & language > Speech)
// through Windows PowerShell, with the text, voice, speed and volume passed as environment variables (never as script text). The voice is
// written to a WAV file in the temp folder; the app reads it and deletes it.
fn powershell(script: &str, env: &[(&str, String)]) -> Result<String, String> {
    if !cfg!(target_os = "windows") {
        return Err("the system voices are only on Windows - use a Built-in voice".into());
    }
    let mut c = Command::new("powershell");
    c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]);
    for (k, v) in env {
        c.env(k, v);
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // no console window
    }
    let out = c.output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() { "the speech voice failed".into() } else { err });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}
const PS_HEAD: &str = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;";
// the installed voices: "name|gender|culture" per line
#[tauri::command(async)]
fn tts_voices() -> Result<Vec<String>, String> {
    let script = format!("{PS_HEAD}$s.GetInstalledVoices()|?{{$_.Enabled}}|%{{$_.VoiceInfo.Name+'|'+$_.VoiceInfo.Gender+'|'+$_.VoiceInfo.Culture}};$s.Dispose()");
    Ok(powershell(&script, &[])?.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect())
}
// say the text into a WAV file (rate -10..10, volume 0..100); returns the file's path
#[tauri::command(async)]
fn tts_speak(text: String, voice: Option<String>, rate: i32, volume: i32) -> Result<String, String> {
    if text.trim().is_empty() {
        return Err("no text".into());
    }
    let ms = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let out = std::env::temp_dir().join(format!("tooner2-tts-{ms}.wav"));
    let script = format!("{PS_HEAD}if($env:T2_VOICE){{$s.SelectVoice($env:T2_VOICE)}};$s.Rate=[int]$env:T2_RATE;$s.Volume=[int]$env:T2_VOL;$s.SetOutputToWaveFile($env:T2_OUT);$s.Speak($env:T2_TEXT);$s.Dispose()");
    let env = [
        ("T2_TEXT", text),
        ("T2_VOICE", voice.unwrap_or_default()),
        ("T2_RATE", rate.clamp(-10, 10).to_string()),
        ("T2_VOL", volume.clamp(0, 100).to_string()),
        ("T2_OUT", out.to_string_lossy().to_string()),
    ];
    powershell(&script, &env)?;
    if !out.is_file() {
        return Err("the voice file was not written".into());
    }
    Ok(out.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![open_in_app, file_mtime, tts_voices, tts_speak])
        .run(tauri::generate_context!())
        .expect("error while running Tooner 2");
}
