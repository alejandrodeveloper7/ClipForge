# Mistakes already made (do not repeat)

**M-001 · Odd crops were enlarged by one pixel**
H.264 needs even sizes and rounding 405 to 406 resampled the whole image. At original size the crop now loses the odd pixel
(`evenDown`), so nothing is scaled.

**M-002 · A failed open closed the video that was already loaded**
`openVideo` closed the source on any error. It now does so only when the player had already moved to the new file.

**M-003 · The second MP4 pass failed, or hung, when it had one more frame than the first**
The first pass writes to `null`, which keeps every frame, and the second to MP4, which may add or drop one. With joined parts they
differed and x264 stopped. Both passes now use `-fps_mode vfr`. ffmpeg 6 hangs on that error; the bundled 8.1 passed by luck.

**M-004 · The new LICENSE lost the MIT text**
The Commons Clause was added on top of a copy cut too short, so the file ended before the MIT text it refers to. A test now looks
for both parts.

## Inherited from HueGroups and MapForge (same stack)
- Build with MSVC on CI so `WebView2Loader.dll` is linked statically.
- FileDescription is only set by the rcedit step in CI; tauri-build ignores it.
- The development environment cannot push tags, so CI creates them.
- `[hidden]` needs `!important`, or any class with `display` wins.
