# Progress

_Last updated: 2026-12-31 · Version: 0.4.0 (from a video to a GIF or clip)_

## State
v0.1.0 is released. The UI was checked in headless Chromium through the dev server with a real ffmpeg (open, time, area,
preview, size limit, cancel, export, unsupported format). The jobs are tested in CI on Windows with the ffmpeg.exe that ships.
The native window works on Windows.

## Done (v0.4.0)
- Background color, besides the accent: six dark backgrounds from the common base (D-019).

## Done (v0.3.0)
- Common base (`src/common/`): settings, English and Spanish, app color, notice of new versions, link for bugs and ideas (D-016).
- MIT with the Commons Clause (D-017), forms for issues.
- The window can only load its own files and the videos that were opened, and ask GitHub for versions (D-018).
- UI scenarios with a real ffmpeg in headless Chromium.
- To check by hand on Windows: opening a video, its thumbnails and the logo under the new content policy, and opening the download page.

## Done (v0.2.0)
- Several parts in one clip: timeline, looped playback, estimate, size limit and sound (D-013).
- "Share on" with the limits of nine places (D-014), and a logo in a corner (D-015).

## Done (v0.1.1)
- Zoomed timeline: right-drag to move, overview bar with a draggable box, zoom level, thumbnails that follow.

## Done
- README for a public audience, with images made from an original demo scene (D-009).
- License of the app. The release zip also carries `LICENSE.txt` and `THIRD-PARTY-NOTICES.txt` (D-010).

## Done (v0.1.0)
- Open by button or drop. Formats the webview cannot play get a light preview copy; exports always use the original.
- Time: timeline with thumbnails, wheel zoom, two grips, typed times, I / O keys, frame steps, looped playback.
- Area: Full, Free (draw, move, resize), 16:9, 1:1, 9:16.
- GIF: width, frame rate, colors, dithering, size estimate while editing. MP4: width, frame rate, sound.
- Maximum size: lowers quality only as needed; if it cannot fit, says which length would.
- Preview of the real file in a loop; Export reuses it when nothing changed. Several clips per video, "Show" in Explorer.

## Next steps
Small improvements, for any version:
- Pixel art option (nearest-neighbour scaling, exact palette).
- Drag an exported file straight into another app, such as a video editor.

Phase 2, record Unity's Game view (takes of 1 to 4 minutes, ready for a video editor):
- Start with a technical test of a small Unity package that sends the Game view at a fixed size, whatever the editor layout.
- Optional mouse cursor, and game sound that is still heard while recording. Constant frame rate MP4.
- Open questions: FMOD / Wwise sound, and whether to record the whole editor too.

Phase 3: record other windows and builds, last 30 seconds, profiles per game, markers, find a loop, weight map.
Check the limits in `NETWORKS` from time to time: they change.
Out of scope: multi-track editing, transitions, music, and publishing to networks.
