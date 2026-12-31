# ClipForge – working rules

Portable Windows 11 desktop app (Tauri 2 + vanilla JS + a bundled ffmpeg.exe) that turns recorded videos into
GIFs and short clips: pick time, area, format and maximum size. Phase 2 will record Unity's Game view.

## Before touching code
1. Read `docs/progress.md` (current state, next steps).
2. Read `docs/catalog.md` before creating **any** function, module, command, dependency or UI pattern.
   If something similar exists, reuse or extend it. Do not duplicate.
3. Skim `docs/mistakes.md` so known errors are not repeated.
4. For structural changes, read `docs/architecture.md` and the relevant entries in `docs/decisions.md`.

## After every change (same commit)
- `docs/progress.md`: update state, done items, next steps.
- `docs/catalog.md`: add / change / remove every module, export, command, dependency or reusable helper you touched.
- `docs/decisions.md`: add an entry for any non-obvious choice (what, why, alternatives rejected).
- `docs/mistakes.md`: add any bug or wrong approach worth not repeating, with the fix.
- `docs/architecture.md`: update if layers, data flow or file layout changed.

## Public repo
- The repo may be public. `README.md` is for users: what the app does, its features, how to build and test.
  Release and harness details stay in this file and `docs/`.
- Never commit paid or third-party assets. README images come from the original scene in `scripts/demo/` (D-009).
- Write docs, comments, commit messages, pull requests and release notes neutrally: no personal data, no quotes of
  conversations, no links to private threads or sessions, no notes about who said or tested what.

## Checks and releases
- Run `npm test` (Node 22, no install, needs ffmpeg) before every commit. CI runs it on Windows with the ffmpeg.exe that ships.
- UI changes: `NODE_PATH=$(npm root -g) node tests/ui/run.mjs [screenshot folder]` (needs Playwright installed globally and ffmpeg;
  `ONLY=<part of a name>` runs one scenario). A new flow adds a scenario. To try things by hand: `npm run dev` (real ffmpeg behind a normal browser, D-006).
- Rust changes: `cargo check --target x86_64-pc-windows-gnu` in `src-tauri` (needs `gcc-mingw-w64-x86-64`).
- Release: write what is new in `packaging/RELEASE_NOTES.md` (it becomes the release text), bump the version (see below) and merge to `main`. GitHub Actions builds on Windows and, when no
  release `vX.Y.Z` exists yet, creates the tag and publishes `ClipForge-X.Y.Z-portable-win64.zip` (D-008).
  A merge without a version bump builds but publishes nothing. Never hand-build release zips.

## Code rules
- `src/plan.js` is pure: no DOM, no Tauri, no globals. Every ffmpeg argument, crop and size rule lives there.
- `src/encoder.js` runs those jobs in order through an injected `io`. No DOM, no Tauri.
- `src/host.js` is the only file that knows whether the app runs in Tauri or in the dev server.
- `src/app.js` owns UI state (`S`) and DOM. It calls the modules above, never re-implements them.
- Rust (`src-tauri/src/main.rs`) only does what the webview cannot: processes, files, Explorer, window. Keep commands
  small and generic, and mirror each one in `scripts/node-host.mjs`.
- Never write next to the user's video except the file they export. Temporary files go through `io.temp` / `tempPath`.
- No new runtime dependency without a decision entry. The JS side has zero dependencies on purpose.
- Every text of the interface lives in `src/i18n.js`, in English and Spanish at the same time. In `app.js` it is `say()`, because `t` is a time.
  `plan.js` receives that function and `encoder.js` gives keys: they never write a text.
- `src/common/` is the common base shared by several apps. Never edit it for ClipForge only: read its `README.md` first.
- The only address the app contacts is `api.github.com` (`csp` in `tauri.conf.json`). `open_url` opens only pages of this repository.
- The license is MIT with the Commons Clause: write "source available", never "open source".
- Dark theme only; colors come from the CSS variables in `src/styles.css`. A new grey (surface, line, dim text) is one more variable there and in `GREYS` (`src/setup.js`), or it ignores the background color.
- Bump the version in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, the root package in `src-tauri/Cargo.lock`
  and the `assemblyIdentity` in `src-tauri/windows-app-manifest.xml` (as X.Y.Z.0) together. CI fails if they differ.
