# ClipForge

![A gameplay recording with a time range and a vertical area selected, and the two clips made from it: a vertical short and a square GIF](docs/images/hero.gif)

**From a long recording to the clip worth sharing.** ClipForge is a portable Windows app that turns gameplay videos into GIFs and short clips. Drop a recording, mark the moment, frame the part that matters and export it. Tell it the maximum file size and it finds the best quality that fits.

![ClipForge with a gameplay video open: a 9:16 area over the image, two selected parts in the timeline and the export options on the right](docs/images/screenshot.png)

**Download:** get the latest `ClipForge-<version>-portable-win64.zip` from [Releases](../../releases), unzip the folder and run `ClipForge.exe`. There is nothing to install.

To update, close ClipForge and put the new `ClipForge.exe` and `ffmpeg.exe` in the place of the old ones. Your settings are in the `ClipForge_data` folder next to them, so leave that folder where it is.

## Highlights

- **Opens almost anything.** MP4, MKV, MOV, WebM, AVI and more, straight from OBS, Unity Recorder, a video editor or a phone.
- **Fits the size limit for you.** Choose 5, 10, 20 MB or your own number. Quality goes down only as much as needed, and if a clip cannot fit, it tells you what length would.
- **The best moments in a row.** Select several parts of a video and export them as one clip, back to back.
- **Ready for each place.** Pick X, Discord, YouTube Shorts, TikTok, a Steam page and more, and the shape, size and limits are set for you.
- **Any shape.** Keep the whole image, draw a free area, or use 16:9, 1:1 or 9:16 for vertical shorts.

## All features

- **Time:**
  - A timeline with thumbnails, two draggable ends and wheel zoom. While zoomed, drag with the right button to move along it; a bar shows which part of the video you are looking at.
  - Set the start and end while the video plays (`I` and `O`), or type them.
  - Several parts in one clip: add them with a button or draw them with `Shift` + drag. They play one after another, with no gap, sound included.
  - The selection plays in a loop while you adjust it.
- **Area:** full image, free rectangle, 16:9, 1:1 or 9:16, all of them movable and resizable on the video.
- **GIF:** width, frame rate, number of colors and three dithering styles, with the final size estimated while you edit.
- **MP4:** H.264 at high quality, with or without sound, at the original size or smaller.
- **Maximum size:** works for both formats. It balances width, frame rate, colors and bitrate to stay just under the limit.
- **Places to share:** X, Discord, Bluesky, Reddit, YouTube Shorts, TikTok, Instagram Reels, Steam pages and itch.io pages. Vertical ones come out at 1080 × 1920, and ClipForge warns you when the clip is too long for the place.
- **Logo:** your own image in a corner, in three sizes and with adjustable opacity. It is remembered for the next clip.
- **Preview:** plays the real file in a loop before you save it.
- **Several clips from one video:** export as many as you like. Each one is listed with its size and a button that shows it in its folder.
- **Your recordings are safe:** the original video is never modified.
- **Shortcuts:**

  | Key | Action |
  |---|---|
  | `Space` | Play or pause the selection |
  | `I` / `O` | Start / end the clip here |
  | `N` / `Delete` | Add a part / remove the current one |
  | `←` / `→` | One frame back / forward (`Shift`: one second) |
  | `Home` / `End` | Go to the start / end of the clip |
  | `Z` | Zoom the timeline to the clip |
  | `Ctrl+O`, `Ctrl+P`, `Ctrl+E` | Open, preview, export |
  | `Ctrl+A` | Select the whole video |

- **Interface:** English and Spanish, dark theme, and the background and accent colors of your choice.
- **New versions:** a notice inside the app when there is one. It can be turned off.
- **Private:** your videos stay on your PC. The only connection asks GitHub, once a day at most, whether there is a new version.

Requirements: Windows 11 with Microsoft Edge WebView2, which is already included. The .exe is not signed, so SmartScreen may warn the first time. Choose "More info" and then "Run anyway".

Something does not work, or you have an idea? [Open an issue](../../issues/new/choose).

## How it works

- [FFmpeg](https://ffmpeg.org) reads and writes the video. It comes in the zip as a separate program, so keep `ffmpeg.exe` next to `ClipForge.exe`.
- GIFs get a color palette made for the selected clip and area, not for the whole video.
- For a size limit, ClipForge measures a few short samples, estimates the result, and then encodes and adjusts until the file lands just under it.
- Videos that Windows cannot play in the app get a light temporary copy for the preview. Exports always use the original.

ClipForge is built with Tauri 2 (Rust) and plain JavaScript modules, with no JS dependencies.

## Building on Windows

1. Install [Rust](https://rustup.rs) with the Visual Studio Build Tools ("Desktop development with C++" workload).
2. In `src-tauri/`, run `cargo build --release`. The executable is written to `src-tauri/target/release/clipforge.exe`.
3. Put an `ffmpeg.exe` next to it, or have one in your `PATH`. The "essentials" build from [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) is the one ClipForge uses.

To try the interface in a browser, run `npm run dev` with [Node.js](https://nodejs.org) 22 and FFmpeg in your `PATH`, and open http://localhost:5178.

## Tests

`npm test` needs Node.js 22 and FFmpeg, and installs nothing. It checks the crop, time and size calculations, and makes real GIFs and MP4s from a generated video.

`node tests/ui/run.mjs` tries the interface in headless Chromium. It needs [Playwright](https://playwright.dev) installed globally and `NODE_PATH` set to the output of `npm root -g`.

## License

ClipForge is source available under the [MIT License with the Commons Clause](LICENSE). You can use it for free, also at work, read the code and change it. You cannot sell ClipForge, or a product or service whose value comes mostly from it.

What you make with ClipForge is yours: use the clips it exports anywhere, also commercially, with no conditions.

The download also contains FFmpeg, a separate and unmodified program under the GNU GPL v3. Its license is in the zip, and its source is linked from the [build's releases](https://github.com/GyanD/codexffmpeg/releases). The Rust libraries built into the app keep their own licenses, mostly MIT, Apache 2.0 and MPL 2.0.
