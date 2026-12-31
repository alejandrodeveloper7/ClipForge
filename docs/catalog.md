# Catalog – what exists (check here before creating anything)

Keep this in sync with the code, in the same commit.

## Dependencies
| Name | Version | Where | Why |
|---|---|---|---|
| tauri | 2 (`custom-protocol`, `protocol-asset`) | Rust | Window, IPC, serving the video to the webview |
| tauri-build | 2 | Rust build | Codegen, Windows resources |
| tauri-plugin-dialog | 2 | Rust + `T.dialog` | Open / save dialogs |
| serde | 1 | Rust | Command results |
| FFmpeg | 8.1.2 essentials (gyan.dev), GPL v3 | `ffmpeg.exe` in the zip, downloaded by CI | Decode, encode (D-002) |
| rcedit | v2.0.0 | CI only | FileDescription on the exe |

## Rust commands (`src-tauri/src/main.rs`), mirrored in `scripts/node-host.mjs`
| Command | Signature | Notes |
|---|---|---|
| `ffmpeg` | `(id, args) → {ok, log}` | Emits `ffmpeg-progress {id, seconds}`; log = last 64 KB |
| `cancel` | `(id)` | Kills that job |
| `temp_dir` | `() → path` | This run's work folder |
| `file_size` | `(path) → number \| null` | null = does not exist |
| `copy_file` | `(from, to)` | Final save |
| `move_temp`, `remove_temp` | `(from, to)`, `(path)` | Refuse paths outside the work folder |
| `allow_media` | `(path)` | Allows one file in the asset protocol |
| `reveal` | `(path)` | Explorer with the file selected |

| `open_url` | `(url)` | Only pages of this repository, in the browser. Not in the dev server |

Helpers: `ffmpeg_path`, `command` (no console window), `work_dir`, `in_work_dir`, `portable_data_dir`.

## Common base and texts
| Name | Purpose |
|---|---|
| `src/common/` | The same folder in several apps, see its `README.md`: `core.js` (pure), `texts.js`, `base.js` (`createBase`), `dialog.js` (`wireBase`), `common.css` |
| `src/setup.js` | `GREYS` (variables that follow the background color), `REPO`, `base`, `say(key, ...args)`, `onBaseChange(fn)` |
| `src/i18n.js` | `TEXTS`. One table with [English, Spanish] per key. Places and their notes are `net.*` |
| `.github/ISSUE_TEMPLATE/` | Forms for bugs and ideas |

## Planning (`src/plan.js`) – pure
| Export | Purpose |
|---|---|
| `MB`, `MIN_CLIP`, `MIN_VIEW`, `MIN_PART`, `MAX_PARTS`, `GIF_FPS`, `MIN_GIF_WIDTH`, `ASPECTS`, `DITHER` | Constants |
| `clamp`, `even` | Number helpers |
| `clampView(a, b, duration)` | Part of the video the timeline shows |
| `formatTime(t, decimals)`, `parseTime(text)`, `clampRange(a, b, lo, hi, moved)` | Times and selection |
| `clipLength`, `partBounds`, `partAt`, `partFor`, `addPart`, `sliceParts`, `nextPlay` | Parts of a clip (D-013) |
| `NETWORKS`, `networkSettings`, `networkLimits`, `networkTooLong` | Places to share (D-014). The last two receive `t(key, ...args)` |
| `LOGO_SIZES`, `logoRect(logo, size)` | Logo position (D-015) |
| `probeArgs(path)`, `parseProbe(log)` | → `{duration, w, h, fps, codec, audio}` or null |
| `fullCrop`, `aspectCrop`, `moveCrop`, `resizeCrop` | Crop rectangles in source pixels |
| `outSize(crop, width, enlarge)` | Even output size; 0 = original; grows only with `enlarge` |
| `paletteArgs`, `gifArgs`, `mp4Args`, `mp4PassArgs`, `proxyArgs` | ffmpeg arguments |
| `shrinkGif(s, crop, share)`, `nextShare(tries, max)` | GIF size search (D-004) |
| `mp4Plan(job, s, max, safety)` | Bitrates and width for a size |
| `gifEstimate(first, samples, frames)`, `formatSize(bytes)` | Estimate and display |
| `baseName`, `dirName`, `exportName` | File names |

## Encoding (`src/encoder.js`)
`render(io, job, settings, max, out, {onProgress, onNote}) → {path, size, w, h, fps}` · `estimateGif(io, job, s) → bytes` ·
`class TooBig {seconds}`. `onNote(key, ...values)` gives a text of i18n.js. `io = {run, size, temp, remove, move}`; `job = {path, w, h, fps, audio, parts, crop, logo?}`.

## Platform (`src/host.js`)
`IS_TAURI`, `VIDEO_EXTS`, `IMAGE_EXTS`, `Cancelled`, `ffmpeg(args, {signal, duration, onProgress, anyExit})`, `tempDir`, `fileSize`, `copyFile`,
`moveFile`, `removeTemp`, `reveal`, `mediaUrl`, `pickVideo(names)`, `pickImage(names)`, `pickSave`, `onDrop`, `appVersion`, `openUrl`.

## UI patterns (`src/app.js`, `src/styles.css`)
- `renderTexts()` puts every text on screen; also after changing the language.
- `changed()` after anything that alters the output; `jobKey()` says if a result is still valid.
- `drag(el, start, button = 0)`: pointer drag; `start` returns the move handler. `body.panning` = grabbing cursor. Used by grips, timeline and crop.
- Parts: `setRange` edits the current one, `setParts` changes the list, `pickPart` selects. `buildParts` makes their elements.
- Places: `useNetwork`, `fitNetwork` (after area or format changes), `leaveNetwork`. Logo: `loadLogo`, `logo()`, `renderMark()`.
- Zoom: `setView(a, b)` is the only way to change `S.view`; `renderOverview()` draws the bar, `placeStrip()` moves the old thumbnails.
- `setBusy(ctl)`, `makeResult()`, `toast(msg, err)`, `loading(text)`, `debounce`, `fillSelect(el, items, value)`.
- `.card` + `.card-title`, `.srow` + `.lab`, `.seg` / `.seg.wide`, `button.primary`, `button.icon`, `.ic-*` masks, `.drop-card`.
- `data-only="gif|mp4"` shows a control for one format.
- Colors: MapForge's variables plus `--on-accent` (text on the accent), `--rest` (parts not being edited), `--hot` (logo) and `--shade` (outside the crop and the selection).

## Dev
`npm run dev` (`scripts/dev-server.mjs`): localhost only, `?open=/path` opens a video, `window.__clipforge` exposes `{S, openVideo, loadLogo}`.

`node tests/ui/run.mjs`: UI scenarios, with a fake Tauri on top of the dev server. `tests/common.test.mjs` is the same file in several apps.

`node scripts/demo/make.mjs`: makes `docs/images/` (needs Playwright and ffmpeg). `scripts/demo/scene.js` exports `scene(g, t)`, the
original demo game drawn on a canvas.

`node scripts/notices.mjs <output.txt>`: writes the license notices of the Rust crates in the exe (D-010). CI only; needs cargo.
`packaging/licenses/` holds the license of the WebView2 loader, which its crate leaves out.
`packaging/RELEASE_NOTES.md`: text of the next GitHub Release.
