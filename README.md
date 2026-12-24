# ClipForge

Portable Windows 11 app that turns recorded videos into GIFs and short MP4 clips.

- Opens what OBS, Unity Recorder, Kdenlive or a phone record (MP4, MKV, MOV, WebM, AVI…).
- Pick the time on a zoomable timeline and the area on the video: full, free, 16:9, 1:1 or 9:16.
- Set a maximum size and it lowers the quality only as much as needed, or tells you what length would fit.
- Preview the real file before saving. The original video is never changed.

Download the zip from **Releases**, unzip it and run `ClipForge.exe`.

## Development
- `npm test`: Node 22 and an `ffmpeg` in PATH (or `FFMPEG=path`). No install.
- `npm run dev`: the UI in a normal browser at http://localhost:5178.
- Release: bump the version and merge to `main`. GitHub Actions does the rest.

Start at [CLAUDE.md](CLAUDE.md); the documentation is in [docs/](docs/progress.md).
FFmpeg is a separate program under the GPL v3, shipped unmodified.
