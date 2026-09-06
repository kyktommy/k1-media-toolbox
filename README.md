# k1-media-toolbox

An interactive CLI for everyday image, video, and audio chores — resize, trim, change speed, compress, flip, and inspect media — without memorizing ffmpeg flags. Runs on [Bun](https://bun.sh), wraps [sharp](https://sharp.pixelplumbing.com) for images and [ffmpeg](https://ffmpeg.org) for video/audio, and guides every operation through prompts powered by [@clack/prompts](https://github.com/bombshell-dev/clack).

Output files are written next to the input with a descriptive suffix (e.g. `clip_compressed.mp4`, `photo_resized.png`), so the original is never overwritten.

## Requirements

- [Bun](https://bun.sh) (runtime)
- [ffmpeg](https://ffmpeg.org/download.html) including `ffprobe` — required for all video/audio features (resize video, trim, speed, compress video/audio, info). Image-only features work without it.

```bash
brew install ffmpeg   # macOS
```

The app checks for ffmpeg on launch and warns if it's missing.

## Installation

```bash
bun install
```

## Usage

```bash
bun start        # run the interactive menu
bun dev          # run with --watch (auto-reload on changes)
```

Launching drops you into a menu; pick an action with the arrow keys, answer the prompts, and the file is processed in place. File-path prompts support `~` expansion and `⇥` tab-autocomplete.

### Non-interactive (CLI)

```bash
bun index.ts compress [--format webp|jpg|png] [--quality 85] <files|folders...>
```

Compresses images headlessly and prints a one-line summary. Output lands next to each input and never overwrites the original: a different format saves as `<name>.<fmt>`, the same format (or an existing target) saves as `<name>_<YYYYMMDDHHmm>.<ext>`.

### Finder Quick Action (macOS)

```bash
./scripts/install-quick-action.sh
```

Installs and enables **Compress Image with k1** in `~/Library/Services` (if it still does not show up, enable it under Quick Actions → Customize…). Select one or more images and/or folders in Finder → right-click → **Quick Actions → Compress Image with k1**, pick webp / jpg / png in the dialog (quality 85), and a notification reports the result. The installed workflow calls `scripts/quick-action/compress-image.sh` in this repo, so edits to that script take effect without reinstalling; re-run the installer if you move the project. Remove it with `./scripts/uninstall-quick-action.sh`.

## Features

| Command | Media | What it does |
| --- | --- | --- |
| **Interactive** | image | All-in-one form — set format, resize, flip, and quality in a single pass |
| **Resize** | image · video | Scale by %, set width/height (aspect-preserving), or exact `WxH` |
| **Compress** | image · video · audio | Shrink files: images → webp/jpg/png, video via x264 CRF, audio by bitrate. Single file or batch folder |
| **Trim** | audio | Cut to a start→end range, trim from start, or keep only the first N seconds (stream-copy, no re-encode) |
| **Speed** | audio | Change tempo (1.25× · 1.5× · 2× · 0.75× · custom) while preserving pitch |
| **Flip** | image | Mirror horizontal, vertical, or both |
| **Info** | image · video · audio | Show metadata — dimensions, codec, bitrate, duration, sample rate, and more |

### Supported formats

- **Image** — jpg, jpeg, png, webp, gif, avif, tiff, bmp
- **Video** — mp4, mov, mkv, avi, webm, m4v, flv
- **Audio** — mp3, wav, aac, flac, m4a, ogg

## Command details

### Interactive
A single form for quick image edits. Choose an output format (`keep`, webp, jpg, png, avif), an optional resize (`WxH` or `P%`), a flip (none/horizontal/vertical/both), and quality (1–100, default 80). At least one transformation is required. Saved as `<name>_edited.<ext>`.

### Resize
Works on images (sharp) and video (ffmpeg `scale`). Modes:
- **Width × Height** — exact dimensions (fill)
- **Width only** / **Height only** — the other dimension follows the aspect ratio
- **Scale %** — 1–400% of the original

Saved as `<name>_resized.<ext>`.

### Compress
- **Images** → webp / jpg / png. Choose quality (1–100; PNG uses max lossless compression). Shows total bytes saved. Saved as `<name>_compressed.<fmt>`.
- **Video** → same container, re-encoded with libx264. Choose a preset (fast/medium/slow) and CRF (0 = lossless … 51 = worst, default 23). `+faststart` is applied. Saved as `<name>_compressed.<ext>`.
- **Audio** → same container, re-encoded at a chosen bitrate (320k / 192k / 128k / 96k). Saved as `<name>_compressed.<ext>`.

Each runs on a single file or batches over a whole folder, with an optional output directory.

### Trim
Audio only. Pick a mode (start→end range, trim from start, or keep first N), enter timestamps as `30`, `0:30`, or `1:02:15`. Uses stream-copy (`-c:a copy`) so there's no quality loss. Saved as `<name>_trimmed.<ext>`.

### Speed
Audio only. Change playback tempo with pitch preserved (ffmpeg `atempo`, auto-chained for factors beyond 0.5–2.0×). Presets plus a custom value up to 16×. Saved as `<name>_<factor>x.<ext>`.

### Flip
Image only. Mirror horizontally, vertically, or both (a 180° effect). Saved as `<name>_flipH/_flipV/_flipHV.<ext>`.

### Info
Inspect any image, video, or audio file. Images report format, dimensions, color space, channels, and alpha (sharp); video/audio report container, duration, bitrate, codecs, resolution, frame rate, sample rate, and channels (ffprobe).

## Project structure

```
index.ts              # entry point → src/index.ts mainMenu
src/
  index.ts            # banner + main menu loop
  commands/           # one file per feature (resize, trim, speed, compress, flip, info, interactive)
  utils/
    ffmpeg.ts         # ffmpeg/ffprobe helpers, runFfmpeg, timestamp parsing
    file.ts           # extension sets, path resolution, dir scanning, byte formatting
    form.ts           # multi-field interactive form (used by Interactive)
    prompt.ts         # path prompts with ~ expansion + tab autocomplete
    logger.ts         # consistent colored log output
```

## Tech stack

Bun · TypeScript · @clack/prompts · chalk · cli-progress · fluent-ffmpeg · sharp
