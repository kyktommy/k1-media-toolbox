import * as p from "@clack/prompts";
import chalk from "chalk";
import sharp from "sharp";
import ffmpeg from "fluent-ffmpeg";
import path from "path";
import fs from "fs";
import cliProgress from "cli-progress";
import {
  IMAGE_EXTS,
  VIDEO_EXTS,
  AUDIO_EXTS,
  isImage,
  isVideo,
  isAudio,
  resolveOutputPath,
  scanDir,
  formatBytes,
  getFileSize,
  ensureDir,
  makeStagingDir,
  zipFolder,
} from "../utils/file.js";
import { runFfmpeg } from "../utils/ffmpeg.js";
import { log } from "../utils/logger.js";
import { expandPath, promptFilePath, promptDirPath } from "../utils/prompt.js";

// ─── Batch output helpers ──────────────────────────────────────────────────────

type BatchOutput =
  | { cancelled: true }
  | { cancelled: false; outDir: string; zipPath: string; stagingDir: string };

/**
 * Folder (batch) mode → write to a temp staging dir, zipped on finalize (default
 * `<folder>_compressed.zip`). Single-file mode → optional output directory.
 */
async function promptOutput(folderDir: string | null): Promise<BatchOutput> {
  if (folderDir) {
    const zipInput = await p.text({
      message: "Output zip path",
      placeholder: `${folderDir}_compressed.zip`,
      initialValue: "",
    });
    if (p.isCancel(zipInput)) { p.cancel("Cancelled"); return { cancelled: true }; }
    const z = expandPath((zipInput as string).trim());
    return {
      cancelled: false,
      stagingDir: makeStagingDir(),
      zipPath: z || `${folderDir}_compressed.zip`,
      outDir: "", // unused in folder mode; loops use stagingDir
    };
  }

  const outDirInput = await p.text({
    message: "Output directory",
    placeholder: "Leave blank = same as input",
    initialValue: "",
  });
  if (p.isCancel(outDirInput)) { p.cancel("Cancelled"); return { cancelled: true }; }
  const outDir = expandPath((outDirInput as string).trim());
  if (outDir) ensureDir(outDir);
  return { cancelled: false, outDir, zipPath: "", stagingDir: "" };
}

/** Zip the staging dir into zipPath, remove the staging dir, report the result. */
function finalizeZip(stagingDir: string, zipPath: string): void {
  zipFolder(stagingDir, zipPath);
  fs.rmSync(stagingDir, { recursive: true, force: true });
  log.dim(`Zipped → ${zipPath} (${formatBytes(getFileSize(zipPath))})`);
}

// ─── Image compress ──────────────────────────────────────────────────────────

async function compressImages() {
  console.log();
  p.intro(chalk.bold.green("  Compress Images  ") + chalk.dim(" → webp · jpg · png"));

  const target = await p.select({
    message: "Input source",
    options: [
      { value: "file", label: "Single file" },
      { value: "folder", label: "Folder (batch)" },
    ],
  });
  if (p.isCancel(target)) { p.cancel("Cancelled"); return; }

  let inputPaths: string[] = [];
  let folderDir: string | null = null;

  if (target === "file") {
    const fp = await promptFilePath({
      message: "Image file path",
      extensions: IMAGE_EXTS,
      validate: (v) => {
        if (!fs.existsSync(v)) return "File not found";
        if (!isImage(v)) return "Not an image file";
      },
    });
    if (p.isCancel(fp)) { p.cancel("Cancelled"); return; }
    inputPaths = [fp as string];
  } else {
    const dirPath = await promptDirPath({
      message: "Folder path",
      validate: (v) => {
        if (!fs.existsSync(v)) return "Directory not found";
        if (!fs.statSync(v).isDirectory()) return "Not a directory";
      },
    });
    if (p.isCancel(dirPath)) { p.cancel("Cancelled"); return; }
    folderDir = dirPath as string;
    inputPaths = scanDir(dirPath as string, IMAGE_EXTS);
    if (inputPaths.length === 0) {
      log.warn("No image files found in that directory.");
      return;
    }
    log.dim(`Found ${inputPaths.length} image(s)`);
  }

  const format = await p.select({
    message: "Output format",
    options: [
      { value: "webp", label: "WebP", hint: "best compression, modern browsers" },
      { value: "jpg", label: "JPEG", hint: "universal, lossy" },
      { value: "png", label: "PNG", hint: "lossless" },
    ],
  });
  if (p.isCancel(format)) { p.cancel("Cancelled"); return; }
  const fmt = format as "webp" | "jpg" | "png";

  let quality = 80;
  if (fmt !== "png") {
    const q = await p.text({
      message: "Quality (1-100)",
      placeholder: "80",
      initialValue: "80",
      validate: (v) => {
        const n = parseInt(v ?? "");
        if (isNaN(n) || n < 1 || n > 100) return "Enter 1–100";
      },
    });
    if (p.isCancel(q)) { p.cancel("Cancelled"); return; }
    quality = parseInt(q as string);
  }

  const out = await promptOutput(folderDir);
  if (out.cancelled) return;
  const writeDir = out.stagingDir || out.outDir;

  console.log();

  const multiBar = new cliProgress.MultiBar(
    {
      format: `  ${chalk.cyan("{bar}")} {percentage}% | ${chalk.dim("{value}/{total}")} | {filename}`,
      barCompleteChar: "█",
      barIncompleteChar: "░",
      hideCursor: true,
      clearOnComplete: false,
    },
    cliProgress.Presets.shades_classic
  );

  let successCount = 0;
  let totalSaved = 0;

  const bars = inputPaths.map((fp) =>
    multiBar.create(100, 0, { filename: chalk.dim(path.basename(fp)) })
  );

  await Promise.all(
    inputPaths.map(async (fp, i) => {
      // bars array has same length as inputPaths, so index is always valid
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      const bar = bars[i]!;
      try {
        const ext = fmt === "jpg" ? ".jpg" : `.${fmt}`;
        const base = path.basename(fp, path.extname(fp));
        const outPath = writeDir
          ? path.join(writeDir, `${base}${ext}`)
          : resolveOutputPath(fp, "_compressed", ext);

        bar.update(20, { filename: chalk.dim(path.basename(fp)) });

        let sharpInst = sharp(fp);
        if (fmt === "webp") sharpInst = sharpInst.webp({ quality });
        else if (fmt === "jpg") sharpInst = sharpInst.jpeg({ quality });
        else sharpInst = sharpInst.png({ compressionLevel: 9 });

        bar.update(60, { filename: chalk.dim(path.basename(fp)) });
        await sharpInst.toFile(outPath);
        bar.update(100, { filename: chalk.green(path.basename(fp)) });

        const before = getFileSize(fp);
        const after = getFileSize(outPath);
        totalSaved += Math.max(0, before - after);
        successCount++;
      } catch {
        bar.update(100, { filename: chalk.red(path.basename(fp) + " (failed)") });
      }
    })
  );

  multiBar.stop();
  console.log();
  log.success(`${successCount}/${inputPaths.length} files compressed`);
  if (totalSaved > 0) log.dim(`Total saved: ${formatBytes(totalSaved)}`);
  if (out.stagingDir) finalizeZip(out.stagingDir, out.zipPath);
  p.outro(chalk.dim("Done"));
}

// ─── Video compress ───────────────────────────────────────────────────────────

async function compressVideo() {
  console.log();
  p.intro(chalk.bold.blue("  Compress Video  ") + chalk.dim(" same extension"));

  const target = await p.select({
    message: "Input source",
    options: [
      { value: "file", label: "Single file" },
      { value: "folder", label: "Folder (batch)" },
    ],
  });
  if (p.isCancel(target)) { p.cancel("Cancelled"); return; }

  let inputPaths: string[] = [];
  let folderDir: string | null = null;

  if (target === "file") {
    const fp = await promptFilePath({
      message: "Video file path",
      extensions: VIDEO_EXTS,
      validate: (v) => {
        if (!fs.existsSync(v)) return "File not found";
        if (!isVideo(v)) return "Not a video file";
      },
    });
    if (p.isCancel(fp)) { p.cancel("Cancelled"); return; }
    inputPaths = [fp as string];
  } else {
    const dirPath = await promptDirPath({
      message: "Folder path",
      validate: (v) => {
        if (!fs.existsSync(v)) return "Directory not found";
        if (!fs.statSync(v).isDirectory()) return "Not a directory";
      },
    });
    if (p.isCancel(dirPath)) { p.cancel("Cancelled"); return; }
    folderDir = dirPath as string;
    inputPaths = scanDir(dirPath as string, VIDEO_EXTS);
    if (inputPaths.length === 0) {
      log.warn("No video files found in that directory.");
      return;
    }
    log.dim(`Found ${inputPaths.length} video(s)`);
  }

  const preset = await p.select({
    message: "Compression preset",
    options: [
      { value: "fast", label: "Fast", hint: "larger file, faster encode" },
      { value: "medium", label: "Medium", hint: "balanced (recommended)" },
      { value: "slow", label: "Slow", hint: "smallest file, slowest encode" },
    ],
  });
  if (p.isCancel(preset)) { p.cancel("Cancelled"); return; }

  const crfInput = await p.text({
    message: "CRF quality (0=lossless, 51=worst, default 23)",
    placeholder: "23",
    initialValue: "23",
    validate: (v) => {
      const n = parseInt(v ?? "");
      if (isNaN(n) || n < 0 || n > 51) return "Enter 0–51";
    },
  });
  if (p.isCancel(crfInput)) { p.cancel("Cancelled"); return; }
  const crf = parseInt(crfInput as string);

  const out = await promptOutput(folderDir);
  if (out.cancelled) return;

  console.log();

  let successCount = 0;
  for (const [i, fp] of inputPaths.entries()) {
    const label = `[${i + 1}/${inputPaths.length}] ${path.basename(fp)}`;
    const sp = p.spinner();
    sp.start(label);

    try {
      const ext = path.extname(fp);
      const base = path.basename(fp, ext);
      const outPath = out.stagingDir
        ? path.join(out.stagingDir, `${base}${ext}`)
        : out.outDir
          ? path.join(out.outDir, `${base}_compressed${ext}`)
          : resolveOutputPath(fp, "_compressed");

      await runFfmpeg(
        ffmpeg(fp)
          .videoCodec("libx264")
          .addOption("-crf", String(crf))
          .addOption("-preset", preset as string)
          .addOption("-movflags", "+faststart")
          .output(outPath)
      );

      const before = formatBytes(getFileSize(fp));
      const after = formatBytes(getFileSize(outPath));
      sp.stop(chalk.green(`✔ ${label}  ${before} → ${after}`));
      successCount++;
    } catch (err: any) {
      sp.stop(chalk.red(`✖ ${label}  ${err.message}`));
    }
  }

  console.log();
  log.success(`${successCount}/${inputPaths.length} videos compressed`);
  if (out.stagingDir) finalizeZip(out.stagingDir, out.zipPath);
  p.outro(chalk.dim("Done"));
}

// ─── Audio compress ───────────────────────────────────────────────────────────

async function compressAudio() {
  console.log();
  p.intro(chalk.bold.yellow("  Compress Audio  ") + chalk.dim(" same extension"));

  const target = await p.select({
    message: "Input source",
    options: [
      { value: "file", label: "Single file" },
      { value: "folder", label: "Folder (batch)" },
    ],
  });
  if (p.isCancel(target)) { p.cancel("Cancelled"); return; }

  let inputPaths: string[] = [];
  let folderDir: string | null = null;

  if (target === "file") {
    const fp = await promptFilePath({
      message: "Audio file path",
      extensions: AUDIO_EXTS,
      validate: (v) => {
        if (!fs.existsSync(v)) return "File not found";
        if (!isAudio(v)) return "Not an audio file";
      },
    });
    if (p.isCancel(fp)) { p.cancel("Cancelled"); return; }
    inputPaths = [fp as string];
  } else {
    const dirPath = await promptDirPath({
      message: "Folder path",
      validate: (v) => {
        if (!fs.existsSync(v)) return "Directory not found";
        if (!fs.statSync(v).isDirectory()) return "Not a directory";
      },
    });
    if (p.isCancel(dirPath)) { p.cancel("Cancelled"); return; }
    folderDir = dirPath as string;
    inputPaths = scanDir(dirPath as string, AUDIO_EXTS);
    if (inputPaths.length === 0) {
      log.warn("No audio files found in that directory.");
      return;
    }
    log.dim(`Found ${inputPaths.length} audio file(s)`);
  }

  const bitrateOpt = await p.select({
    message: "Output bitrate",
    options: [
      { value: "320k", label: "320 kbps", hint: "high quality" },
      { value: "192k", label: "192 kbps", hint: "good quality (recommended)" },
      { value: "128k", label: "128 kbps", hint: "standard" },
      { value: "96k", label: "96 kbps", hint: "smaller file" },
    ],
  });
  if (p.isCancel(bitrateOpt)) { p.cancel("Cancelled"); return; }

  const out = await promptOutput(folderDir);
  if (out.cancelled) return;

  console.log();

  let successCount = 0;
  for (const [i, fp] of inputPaths.entries()) {
    const label = `[${i + 1}/${inputPaths.length}] ${path.basename(fp)}`;
    const sp = p.spinner();
    sp.start(label);

    try {
      const ext = path.extname(fp);
      const base = path.basename(fp, ext);
      const outPath = out.stagingDir
        ? path.join(out.stagingDir, `${base}${ext}`)
        : out.outDir
          ? path.join(out.outDir, `${base}_compressed${ext}`)
          : resolveOutputPath(fp, "_compressed");

      await runFfmpeg(
        ffmpeg(fp)
          .audioBitrate(bitrateOpt as string)
          .output(outPath)
      );

      const before = formatBytes(getFileSize(fp));
      const after = formatBytes(getFileSize(outPath));
      sp.stop(chalk.green(`✔ ${label}  ${before} → ${after}`));
      successCount++;
    } catch (err: any) {
      sp.stop(chalk.red(`✖ ${label}  ${err.message}`));
    }
  }

  console.log();
  log.success(`${successCount}/${inputPaths.length} audio files compressed`);
  if (out.stagingDir) finalizeZip(out.stagingDir, out.zipPath);
  p.outro(chalk.dim("Done"));
}

// ─── Entry ────────────────────────────────────────────────────────────────────

export async function compressCommand() {
  const mediaType = await p.select({
    message: "Compress which type?",
    options: [
      { value: "image", label: "Images", hint: "jpg · png · webp → webp / jpg / png" },
      { value: "video", label: "Video", hint: "mp4 · mov · mkv … same extension" },
      { value: "audio", label: "Audio", hint: "mp3 · wav · m4a … same extension" },
    ],
  });
  if (p.isCancel(mediaType)) { p.cancel("Cancelled"); return; }

  if (mediaType === "image") await compressImages();
  else if (mediaType === "video") await compressVideo();
  else await compressAudio();
}
