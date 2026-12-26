# Progress

_Last updated: 2026-12-26 · Version: 0.1.1 (phase 1: from a video to a GIF or clip)_

## State
v0.1.0 is released. The UI was checked in headless Chromium through the dev server with a real ffmpeg (open, time, area,
preview, size limit, cancel, export, unsupported format). The jobs are tested in CI on Windows with the ffmpeg.exe that ships.
The native window works on Windows.

## Done (v0.1.1)
- Zoomed timeline: right-drag to move, overview bar with a draggable box, zoom level, thumbnails that follow.

## Done
- README for a public audience, with images made from an original demo scene (D-009).
- MIT license. The release zip also carries `LICENSE.txt` and `THIRD-PARTY-NOTICES.txt` (D-010).

## Done (v0.1.0)
- Open by button or drop. Formats the webview cannot play get a light preview copy; exports always use the original.
- Time: timeline with thumbnails, wheel zoom, two grips, typed times, I / O keys, frame steps, looped playback.
- Area: Full, Free (draw, move, resize), 16:9, 1:1, 9:16.
- GIF: width, frame rate, colors, dithering, size estimate while editing. MP4: width, frame rate, sound.
- Maximum size: lowers quality only as needed; if it cannot fit, says which length would.
- Preview of the real file in a loop; Export reuses it when nothing changed. Several clips per video, "Show" in Explorer.

## Next steps
Next: selecting an area of the video as a zoom. The Area card already crops to it at its own size; what it should add is to be decided.

Later:
- **Several selections in one clip.** Mark more than one time range (for example 2.5 to 5 s and 8 to 9.5 s) and export one GIF or
  MP4 with the blocks back to back, no gap or transition between them. Today `S.in / S.out` and `job.in / job.out` hold a single
  range. It affects the timeline (add, select and remove ranges), looped playback (jump between blocks), total length, estimate,
  size limit and the sound, which must be cut at the same points.

Polish:
- Pixel art option (nearest-neighbour scaling, exact palette).
- Drag an exported file straight out of the app.

Phase 2, record Unity's Game view (takes of 1 to 4 minutes, ready for a video editor):
- Start with a technical test of a small Unity package that sends the Game view at a fixed size, whatever the editor layout.
- Optional mouse cursor, and game sound that is still heard while recording. Constant frame rate MP4.
- Open questions: FMOD / Wwise sound, and whether to record the whole editor too.

Phase 3: record other windows and builds, last 30 seconds, profiles per game, markers, find a loop, weight map.
Phase 4: per-network presets and limits, logo.
Out of scope: multi-track editing, transitions, music, and publishing to networks.
