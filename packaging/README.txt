ClipForge {{VERSION}} - portable
===========================

Unzip the folder and run ClipForge.exe. No install needed. Keep ffmpeg.exe next to it.
App data is stored in "ClipForge_data" next to the exe (when the folder is writable).

First launch: Windows SmartScreen may say "Windows protected your PC" because the
exe isn't digitally signed. Click "More info" > "Run anyway".

Requires Microsoft Edge WebView2 Runtime (already included in Windows 11). If the app
doesn't open, install it from: https://developer.microsoft.com/microsoft-edge/webview2/

How to use
1. Drop a video on the window (OBS, Unity Recorder, Kdenlive...). The original is never changed.
2. Time: drag the two ends of the blue selection, type the times, or press I / O while it plays.
   The wheel zooms the timeline and dragging with the right button moves it; "Zoom to clip" helps with long videos.
   Add part (or Shift + drag) selects one more part; the clip plays all of them in a row.
3. Area: Full, Free (draw a rectangle on the video), 16:9, 1:1 or 9:16 (vertical).
   Share on: sets the shape, size and limits of a network or a store page. Logo: your image in a corner.
4. Format: GIF, or MP4 for a short with sound. Choose a maximum size if you need one.
5. Preview shows the real file in a loop. Export saves it.

Keys: Space play, I / O start / end, arrows one frame (Shift: 1 second), Home / End, Z zoom to clip,
N add a part, Delete remove it,
Ctrl+O open, Ctrl+P preview, Ctrl+E export, Ctrl+A whole video.

License
ClipForge is under the MIT License (LICENSE.txt). The libraries built into it are listed in THIRD-PARTY-NOTICES.txt.

Third-party software
ffmpeg.exe is FFmpeg (https://ffmpeg.org), an unmodified "essentials" build from https://www.gyan.dev/ffmpeg/builds/,
under the GNU GPL v3 (ffmpeg-LICENSE.txt). It is a separate program that ClipForge runs.
Source code and build details: https://github.com/GyanD/codexffmpeg/releases
