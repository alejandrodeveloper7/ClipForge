# Mistakes already made (do not repeat)

**M-001 · Odd crops were enlarged by one pixel**
H.264 needs even sizes and rounding 405 to 406 resampled the whole image. At original size the crop now loses the odd pixel
(`evenDown`), so nothing is scaled.

**M-002 · A failed open closed the video that was already loaded**
`openVideo` closed the source on any error. It now does so only when the player had already moved to the new file.

## Inherited from HueGroups and MapForge (same stack)
- Build with MSVC on CI so `WebView2Loader.dll` is linked statically.
- FileDescription is only set by the rcedit step in CI; tauri-build ignores it.
- The development environment cannot push tags, so CI creates them.
- `[hidden]` needs `!important`, or any class with `display` wins.
