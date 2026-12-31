#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};

/// The only address `open_url` accepts.
const REPO: &str = "https://github.com/alejandrodeveloper7/ClipForge";

/// Running ffmpeg processes by job id, so the UI can cancel them and none outlives the app.
#[derive(Default)]
struct Jobs(Mutex<HashMap<String, Arc<Mutex<Child>>>>);

#[derive(serde::Serialize)]
struct Outcome { ok: bool, log: String }

#[derive(serde::Serialize, Clone)]
struct Progress { id: String, seconds: f64 }

/// ffmpeg.exe next to the app; otherwise the one in PATH.
fn ffmpeg_path() -> PathBuf {
    let name = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
    std::env::current_exe().ok()
        .and_then(|e| e.parent().map(|d| d.join(name)))
        .filter(|p| p.exists())
        .unwrap_or_else(|| PathBuf::from(name))
}

fn command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

/// Run ffmpeg to the end. Emits "ffmpeg-progress" {id, seconds}; returns its log (last 64 KB).
#[tauri::command(async)]
fn ffmpeg(app: AppHandle, jobs: State<'_, Jobs>, id: String, args: Vec<String>) -> Result<Outcome, String> {
    let mut child = command(ffmpeg_path())
        .args(["-progress", "pipe:1", "-nostats"])
        .args(&args)
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start ffmpeg.exe (it must be next to ClipForge.exe): {e}"))?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let mut stderr = child.stderr.take().ok_or("no stderr")?;
    let child = Arc::new(Mutex::new(child));
    jobs.0.lock().unwrap().insert(id.clone(), child.clone());

    let log = std::thread::spawn(move || {
        let mut tail: Vec<u8> = Vec::new();
        let mut buf = [0u8; 8192];
        while let Ok(n) = stderr.read(&mut buf) {
            if n == 0 { break; }
            tail.extend_from_slice(&buf[..n]);
            if tail.len() > 65536 { tail.drain(..tail.len() - 65536); }
        }
        String::from_utf8_lossy(&tail).into_owned()
    });
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        if let Some(us) = line.strip_prefix("out_time_us=").and_then(|v| v.trim().parse::<i64>().ok()) {
            let _ = app.emit("ffmpeg-progress", Progress { id: id.clone(), seconds: us as f64 / 1e6 });
        }
    }
    // Never hold the lock while waiting: cancel() needs it.
    let status = loop {
        if let Some(s) = child.lock().unwrap().try_wait().map_err(|e| e.to_string())? { break s; }
        std::thread::sleep(Duration::from_millis(10));
    };
    jobs.0.lock().unwrap().remove(&id);
    Ok(Outcome { ok: status.success(), log: log.join().unwrap_or_default() })
}

#[tauri::command]
fn cancel(jobs: State<'_, Jobs>, id: String) {
    if let Some(c) = jobs.0.lock().unwrap().get(&id) { let _ = c.lock().unwrap().kill(); }
}

/// This run's folder for previews and half-done files. Deleted on exit.
fn work_dir() -> PathBuf { std::env::temp_dir().join("ClipForge").join(std::process::id().to_string()) }

fn in_work_dir(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if p.parent() == Some(work_dir().as_path()) { Ok(p) } else { Err(format!("{path}: not a temporary file")) }
}

#[tauri::command]
fn temp_dir() -> Result<String, String> {
    let dir = work_dir();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Size in bytes, or null when the file does not exist.
#[tauri::command]
fn file_size(path: String) -> Option<u64> { std::fs::metadata(path).ok().filter(|m| m.is_file()).map(|m| m.len()) }

#[tauri::command(async)]
fn copy_file(from: String, to: String) -> Result<(), String> {
    std::fs::copy(&from, &to).map(|_| ()).map_err(|e| format!("{to}: {e}"))
}

/// Rename inside the work folder.
#[tauri::command]
fn move_temp(from: String, to: String) -> Result<(), String> {
    std::fs::rename(in_work_dir(&from)?, in_work_dir(&to)?).map_err(|e| e.to_string())
}

/// Delete a file of the work folder. Missing files are fine.
#[tauri::command]
fn remove_temp(path: String) -> Result<(), String> { let _ = std::fs::remove_file(in_work_dir(&path)?); Ok(()) }

/// Let the webview load this one file through the asset protocol.
#[tauri::command]
fn allow_media(app: AppHandle, path: String) -> Result<(), String> {
    app.asset_protocol_scope().allow_file(&path).map_err(|e| e.to_string())
}

/// Open the folder in Explorer with the file selected.
#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    if !Path::new(&path).exists() { return Err(format!("{path} no longer exists")); }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Explorer parses its own command line: the quotes go around the path only.
        command("explorer.exe").raw_arg(format!("/select,\"{}\"", path.replace('/', "\\"))).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Open a page of the repository of this app in the browser. Nothing else can be opened.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let page = url.strip_prefix(REPO).ok_or("address not allowed")?;
    if !page.starts_with('/') || !page.bytes().all(|c| c.is_ascii_alphanumeric() || b"/-_.".contains(&c)) || page.contains("..") { return Err("address not allowed".into()); }
    open_in_browser(&url)
}

#[cfg(windows)]
fn open_in_browser(url: &str) -> Result<(), String> {
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(hwnd: *mut std::ffi::c_void, verb: *const u16, file: *const u16, args: *const u16, dir: *const u16, show: i32) -> isize;
    }
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (verb, file) = (wide("open"), wide(url));
    // SAFETY: both strings end in 0 and live until the call returns; the other pointers may be null.
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
    if r > 32 { Ok(()) } else { Err(format!("ShellExecute: {r}")) }
}
#[cfg(not(windows))]
fn open_in_browser(_: &str) -> Result<(), String> { Err("only on Windows".into()) }

/// Portable mode: keep WebView data next to the exe when that folder is writable.
fn portable_data_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.join("ClipForge_data");
    std::fs::create_dir_all(&dir).ok()?;
    let probe = dir.join(".write_test");
    std::fs::write(&probe, b"ok").ok()?;
    let _ = std::fs::remove_file(probe);
    Some(dir)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Jobs::default())
        .invoke_handler(tauri::generate_handler![
            ffmpeg, cancel, temp_dir, file_size, copy_file, move_temp, remove_temp, allow_media, reveal, open_url
        ])
        .setup(|app| {
            let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("ClipForge")
                .inner_size(1320.0, 840.0)
                .min_inner_size(980.0, 620.0)
                .drag_and_drop(true);
            if let Some(dir) = portable_data_dir() { b = b.data_directory(dir); }
            b.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while starting ClipForge")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                for c in app.state::<Jobs>().0.lock().unwrap().values() { let _ = c.lock().unwrap().kill(); }
                std::thread::sleep(Duration::from_millis(50)); // let ffmpeg release its files
                let _ = std::fs::remove_dir_all(work_dir());
            }
        });
}
