# Decisions

Format: **ID · date · title** – decision, why, alternatives rejected. Never delete; mark superseded.

**D-001 · 2026-12-24 · Same stack as MapForge and HueGroups: Tauri 2 + plain ES modules**
CI release, exe metadata, manifest, portable folder, look and docs harness are reused.

**D-002 · 2026-12-24 · Bundle ffmpeg.exe instead of decoding in the webview**
OBS writes MKV, Unity writes MP4 or WebM, phones write HEVC; ffmpeg reads them all, cuts on exact frames, and makes both
GIF and H.264 with sound. Cost: about 36 MB in the zip. It runs as a separate, unmodified program, so its GPL v3 does not
reach the app's code; the license and a link to the source ship with it. Pinned by version and SHA-256 in the workflow.
Rejected: `<video>` + WebCodecs (tiny, but needs our own demuxer, muxer and GIF encoder, and depends on the PC's codecs);
gifski (AGPL or paid, GIF only); ffprobe (100 MB more: `ffmpeg -i` prints what we need).

**D-003 · 2026-12-24 · GIF in two runs (palette file, then GIF)**
The usual single command with `split` keeps every frame in memory until the palette is ready, gigabytes on long clips.

**D-004 · 2026-12-24 · Size limit = search on one number**
`share` is the fraction of pixels per second kept. Frame rate, width and colors follow from it, so the search is one
dimension and ends in a few tries, started from the estimate. Floors: 240 px and 10 fps; under them it stops and says
which length would fit instead of delivering an ugly GIF. Limits are decimal MB, the strict reading.

**D-005 · 2026-12-24 · Preview copy only for the player**
When the webview cannot play a file, a VP8 WebM copy (720p at most) is made for playback. Exports always read the original.
VP8 because every Chromium plays it, including the test one.

**D-006 · 2026-12-24 · Dev server with the real ffmpeg**
`scripts/node-host.mjs` implements the Rust commands in Node, so the whole UI can be driven on Linux. It binds to localhost and
checks the Host header, because it can read files.

**D-007 · 2026-12-24 · Files are allowed one by one in the asset protocol**
The scope in tauri.conf.json is empty and `allow_media` adds the opened file, instead of exposing every disk.

**D-008 · 2026-12-24 · Releases publish themselves on merge to main**
Same as MapForge D-011: bump the version and merge; CI creates the tag and the release.

**D-009 · 2026-12-25 · README images come from an original, scripted scene**
`scripts/demo/make.mjs` draws a small side-scroller, records it, opens it in the real UI and writes `docs/images/`. The images can be
made again after any UI change and contain no third-party or paid assets. Rejected: captures of real games.

**D-010 · 2026-12-25 · MIT license, with notices generated in CI**
The app is MIT (since 0.3.0 with the Commons Clause, D-017). FFmpeg stays a separate GPL v3 program in the same zip (D-002), with its license and source link. The exe contains
Rust crates that ask to keep their notices (MIT, Apache 2.0, BSD, Unicode, MPL 2.0), so `scripts/notices.mjs` writes them from the
locked dependencies when the zip is made. Rejected: a committed notices file (goes stale); cargo-about (one more tool in CI).

**D-011 · 2026-12-25 · Release notes written by hand**
The workflow publishes `packaging/RELEASE_NOTES.md`. Rejected: GitHub's generated notes, which only list pull request titles.

**D-012 · 2026-12-26 · A zoomed timeline shows an overview bar and moves with the right button**
Left-drag already seeks, so the right button moves the view, as in many editors. The bar under the timeline appears only while zoomed
and keeps its space, so nothing jumps. Old thumbnails are moved with a CSS transform until the new ones are ready. Rejected: a native
scrollbar (says nothing about the clip or the playhead).

**D-013 · 2026-12-26 · Parts are separate inputs of one ffmpeg run, joined with `concat`**
`job.parts` is a list of [start, end] in video order, without overlaps, and one part is just a list of one. Each part is an input with its
own `-ss` and `-t`, so the time between them is never decoded and cuts are exact. Memory stays flat (132 MB for 20 s of 1080p60).
Rejected: `select` (decodes the gaps), the concat demuxer (cuts on keyframes), cutting files first (one more encode).
Parts cannot be reordered: that belongs to a video editor.

**D-014 · 2026-12-26 · "Share on" fills the normal controls**
A place sets area, width and maximum size, and any change by hand that breaks it goes back to "Anywhere". Limits live in `NETWORKS`,
taken from the sources of December 2026: Discord help (20 MB free), X developer docs (GIF 15 MB, 350 frames) and 140 s without
Premium, Bluesky (10 min, 300 MB), Steamworks (5 MB per image, 15 MB per page), itch.io guides (3 MB). When sources disagree, the lower
one is used. Being too long only warns. Vertical places are enlarged to 1080 × 1920, the only case where the image grows.

**D-015 · 2026-12-26 · The logo is placed by one function for the screen and for ffmpeg**
`logoRect` gives the rectangle in output pixels; the UI shows it in percent of the area. Size is relative to the average side, so it
looks alike in horizontal and vertical clips.

**D-016 · 2026-12-31 · Common base as a copied folder**
Settings, languages, color and the notice of new versions are the same in several apps. `src/common/` is copied unchanged and has
a version number. A package or a submodule was rejected: the apps have no build step, and one repository should be enough to build.
The app only tells about new versions: updating by itself would need a signature and replace an exe that is in use.

**D-017 · 2026-12-31 · MIT with the Commons Clause**
Anyone can use, read and change the app, also at work, but not sell it. It is "source available", not open source. Plain MIT was
replaced because it allows reselling the app. What the app exports has no conditions. FFmpeg stays a separate GPL v3 program (D-002).

**D-018 · 2026-12-31 · Content policy for the window**
The window had no limits (`csp: null`). Now it loads its own files, plus images and videos from the asset protocol, which only serves the
files that were opened (D-007), and can only contact `api.github.com`. The dev server sends the same policy, so the UI scenarios
fail when something is blocked. Inline styles stay allowed: the timeline is drawn with them.

**D-019 · 2026-12-31 · The background takes the hue of a color, never its light**
The person chooses among six backgrounds, besides the original colors. Only their hue is used: every grey keeps its place between dark
and light and gets a bit more light, so the hue is seen and the text stays readable. The greys are variables of `:root`, listed in
`GREYS` (`setup.js`). A free color was rejected: a light or strong one would leave text that cannot be read.
The area behind the video (`--view-bg`) and the shade outside the crop never change: a tinted surround misleads when judging the colors of a clip.
