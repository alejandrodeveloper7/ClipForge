// The only file that knows where the app runs: Tauri, or a plain browser with scripts/dev-server.mjs.
const T = window.__TAURI__;
export const IS_TAURI = !!(T && T.core);
export const VIDEO_EXTS = ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', 'flv', 'ts', 'wmv', 'mpg', 'mpeg', 'gif'];
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp'];

const listeners = new Map(); // job id -> progress callback (seconds done)
let serial = 0;

async function post(name, body) {
  const r = await fetch('/api/' + name, { method: 'POST', body: JSON.stringify(body || {}) });
  if (!r.ok) throw await r.text();
  return r.json();
}
const call = (name, body) => (IS_TAURI ? T.core.invoke(name, body) : post(name, body));

if (IS_TAURI) T.event.listen('ffmpeg-progress', ({ payload }) => listeners.get(payload.id)?.(payload.seconds));

export class Cancelled extends Error { constructor() { super('Cancelled'); this.name = 'Cancelled'; } }

/** Run ffmpeg. Resolves to its log; rejects with the last lines of it, or with Cancelled. */
export async function ffmpeg(args, { signal, duration, onProgress, anyExit = false } = {}) {
  if (signal?.aborted) throw new Cancelled();
  const id = `${Date.now()}-${++serial}`;
  const stop = () => call('cancel', { id });
  signal?.addEventListener('abort', stop);
  if (onProgress && duration) listeners.set(id, (s) => onProgress(Math.min(1, Math.max(0, s / duration))));
  try {
    const { ok, log } = await call('ffmpeg', { id, args });
    if (signal?.aborted) throw new Cancelled();
    if (!ok && !anyExit) throw new Error(log.trim().split(/\r?\n/).slice(-3).join('\n') || 'ffmpeg failed');
    return log;
  } finally { signal?.removeEventListener('abort', stop); listeners.delete(id); }
}

/** Version of the running app, or '' in the dev server. */
export const appVersion = async () => (IS_TAURI ? T.app.getVersion().catch(() => '') : '');
/** Open a page in the browser. main.rs only accepts pages of this repository. */
export const openUrl = async (url) => { if (IS_TAURI) await call('open_url', { url }); else window.open(url, '_blank', 'noopener'); };
export const tempDir = () => call('temp_dir');
export const fileSize = (path) => call('file_size', { path });
export const copyFile = (from, to) => call('copy_file', { from, to });
export const moveFile = (from, to) => call('move_temp', { from, to });
export const removeTemp = (path) => call('remove_temp', { path });
export const reveal = (path) => call('reveal', { path });
/** URL that <video> and <img> can load. */
export async function mediaUrl(path) {
  if (!IS_TAURI) return '/media?path=' + encodeURIComponent(path);
  await call('allow_media', { path });
  return T.core.convertFileSrc(path);
}

/** `names` = {videos, images, allFiles}: the kinds of files, in the language of the person. */
export async function pickVideo(names) {
  if (!IS_TAURI) return window.prompt('Video path');
  return T.dialog.open({ multiple: false, filters: [{ name: names.videos, extensions: VIDEO_EXTS }, { name: names.allFiles, extensions: ['*'] }] });
}
export async function pickImage(names) {
  if (!IS_TAURI) return window.prompt('Image path');
  return T.dialog.open({ multiple: false, filters: [{ name: names.images, extensions: IMAGE_EXTS }] });
}
export async function pickSave(defaultPath, ext) {
  if (!IS_TAURI) return defaultPath;
  const p = await T.dialog.save({ defaultPath, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  return p && !p.toLowerCase().endsWith('.' + ext) ? `${p}.${ext}` : p;
}

export function onDrop(show, open) {
  if (!IS_TAURI) return;
  T.webview.getCurrentWebview().onDragDropEvent(({ payload: p }) => {
    if (p.type === 'enter' || p.type === 'over') show(true);
    else show(false);
    if (p.type === 'drop' && p.paths.length) open(p.paths[0]);
  });
}
