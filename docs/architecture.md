# Architecture

```
ClipForge.exe (Rust, Tauri 2)             WebView2 window (src/)
┌───────────────────────────┐   IPC      ┌─────────────────────────────────────────┐
│ main.rs                   │◄──────────►│ host.js     commands, dialogs, drop      │
│  ffmpeg / cancel          │  progress  │   ▲                                     │
│  temp, copy, size, reveal │   event    │ app.js      state S, DOM, player, crop  │
└───────────┬───────────────┘            │   │ render / estimateGif (io)           │
            ▼ child process              │   ▼                                     │
        ffmpeg.exe                       │ encoder.js  order of jobs, size search  │
                                         │   │                                     │
                                         │   ▼                                     │
                                         │ plan.js     pure: args, crop, sizes     │
                                         └─────────────────────────────────────────┘
```

## Layers
| Layer | File | Responsibility | Must not |
|---|---|---|---|
| Native shell | `src-tauri/src/main.rs` | Run and cancel ffmpeg, temp folder, copy, Explorer, window | Know about GIFs, crops or limits |
| Planning | `src/plan.js` | Times, probe parsing, crop math, ffmpeg arguments, size search steps | Touch DOM, Tauri or files |
| Encoding | `src/encoder.js` | Run jobs in order through `io`, clean up temp files, `TooBig` | Touch DOM or Tauri |
| Platform | `src/host.js` | Tauri commands and dialogs, or the dev server | Hold app state |
| Common base | `src/common/`, `src/setup.js`, `src/i18n.js` | Settings, languages, colors, new versions | Know about videos; be edited for one app |
| App / UI | `src/app.js` | State `S`, player, timeline, crop, settings, export | Build ffmpeg arguments |
| Dev only | `scripts/` | Same commands in Node for tests and `npm run dev` | Ship |

## Data flow
1. **Open**: `ffmpeg -i` → `parseProbe`. The file is allowed in the asset protocol and given to `<video>`. If it does not
   play, `proxyArgs` makes a WebM copy that only the player and the thumbnails use.
2. **Edit**: `S.parts` ([start, end] in seconds) and `S.cur`, `S.crop` in source pixels, settings per format. Every change calls `changed()`,
   which saves prefs, drops an outdated result and, for GIFs, schedules `estimateGif`.
3. **Make**: `render(io, job, settings, max, out)`.
   `picture()` in plan.js builds the shared filters: join parts, crop, scale, logo.
   GIF: palette pass, then GIF pass; with a limit, up to 6 tries (`shrinkGif` / `nextShare`).
   MP4: constant quality; if over the limit, two passes at the bitrate of `mp4Plan`.
4. **Preview** shows that file. **Export** asks for a name and copies it, making it first if `jobKey()` changed.

## Files on disk
`%TEMP%/ClipForge/<pid>/` holds previews and tries, deleted on exit. `ClipForge_data/` next to the exe holds WebView data
(prefs are in localStorage, key `clipforge.prefs`). ffmpeg.exe sits next to ClipForge.exe; if missing, the one in PATH is used.

## File layout
```
src/            index.html, styles.css, app.js, host.js, encoder.js, plan.js, i18n.js, setup.js, common/ (shared by several apps)
src-tauri/      Cargo.toml, Cargo.lock, build.rs, tauri.conf.json, windows-app-manifest.xml, capabilities/, icons/, src/main.rs
tests/          plan.test.mjs (pure), encoder.test.mjs (real ffmpeg, generated video), common.test.mjs, ui/run.mjs
scripts/        node-host.mjs, dev-server.mjs, cross-windows-gnu.toml, notices.mjs, demo/ (README images)
docs/images/    hero.gif, screenshot.png
packaging/      README.txt (goes into the zip)
.github/workflows/build-release.yml
```
