import * as p from "@clack/prompts";
import chalk from "chalk";
import sharp from "sharp";
import ffmpeg from "fluent-ffmpeg";
import path from "path";
import fs from "fs";
import { isImage, isVideo, IMAGE_EXTS, VIDEO_EXTS, resolveOutputPath, formatBytes, getFileSize } from "../utils/file.js";
import { runFfmpeg, probeFile } from "../utils/ffmpeg.js";
import { log } from "../utils/logger.js";
import { promptFilePath } from "../utils/prompt.js";

export async function resizeCommand() {
  console.log();
  p.intro(chalk.bold.cyan("  Resize  ") + chalk.dim(" image · video"));

  const filePath = await promptFilePath({
    message: "File path",
    extensions: new Set([...IMAGE_EXTS, ...VIDEO_EXTS]),
    validate: (v) => {
      if (!fs.existsSync(v)) return "File not found";
      if (!isImage(v) && !isVideo(v))
        return "Unsupported file. Use an image or video file.";
    },
  });
  if (p.isCancel(filePath)) { p.cancel("Cancelled"); return; }

  const input = filePath as string;
  const type = isImage(input) ? "image" : "video";

  // Get current dimensions
  let origWidth = 0, origHeight = 0;
  if (type === "image") {
    const meta = await sharp(input).metadata();
    origWidth = meta.width ?? 0;
    origHeight = meta.height ?? 0;
  } else {
    const probe = await probeFile(input);
    const vs = probe.streams.find((s) => s.codec_type === "video");
    origWidth = vs?.width ?? 0;
    origHeight = vs?.height ?? 0;
  }

  log.dim(`Current: ${origWidth} × ${origHeight}px  (${formatBytes(getFileSize(input))})`);
  console.log();

  const mode = await p.select({
    message: "Resize mode",
    options: [
      { value: "wh", label: "Width × Height", hint: "set exact dimensions" },
      { value: "width", label: "Width only", hint: "preserve aspect ratio" },
      { value: "height", label: "Height only", hint: "preserve aspect ratio" },
      { value: "scale", label: "Scale %", hint: "e.g. 50 = half size" },
    ],
  });
  if (p.isCancel(mode)) { p.cancel("Cancelled"); return; }

  let targetW = 0, targetH = 0;

  if (mode === "scale") {
    const pct = await p.text({
      message: "Scale percentage",
      placeholder: "50",
      validate: (v) => {
        const n = parseFloat(v ?? "");
        if (isNaN(n) || n <= 0 || n > 400) return "Enter a number between 1 and 400";
      },
    });
    if (p.isCancel(pct)) { p.cancel("Cancelled"); return; }
    const factor = parseFloat(pct as string) / 100;
    targetW = Math.round(origWidth * factor);
    targetH = Math.round(origHeight * factor);
  } else if (mode === "width") {
    const w = await p.text({
      message: "Target width (px)",
      placeholder: "1280",
      validate: (v) => {
        const n = parseInt(v ?? "");
        if (isNaN(n) || n < 1) return "Enter a valid width";
      },
    });
    if (p.isCancel(w)) { p.cancel("Cancelled"); return; }
    targetW = parseInt(w as string);
    targetH = -2;
  } else if (mode === "height") {
    const h = await p.text({
      message: "Target height (px)",
      placeholder: "720",
      validate: (v) => {
        const n = parseInt(v ?? "");
        if (isNaN(n) || n < 1) return "Enter a valid height";
      },
    });
    if (p.isCancel(h)) { p.cancel("Cancelled"); return; }
    targetW = -2;
    targetH = parseInt(h as string);
  } else {
    const dims = await p.text({
      message: "Dimensions (WxH)",
      placeholder: "1920x1080",
      validate: (v) => {
        const [w, h] = (v ?? "").toLowerCase().split("x").map(Number);
        if (!w || !h || isNaN(w) || isNaN(h)) return "Format: 1920x1080";
      },
    });
    if (p.isCancel(dims)) { p.cancel("Cancelled"); return; }
    const [w, h] = (dims as string).toLowerCase().split("x").map(Number);
    targetW = w ?? 0;
    targetH = h ?? 0;
  }

  const outPath = resolveOutputPath(input, "_resized");

  console.log();
  const s = p.spinner();
  s.start("Resizing…");

  try {
    if (type === "image") {
      const resizeOpts: sharp.ResizeOptions = {};
      if (targetW > 0 && targetH > 0) {
        resizeOpts.width = targetW;
        resizeOpts.height = targetH;
        resizeOpts.fit = "fill";
      } else if (targetW > 0) {
        resizeOpts.width = targetW;
      } else {
        resizeOpts.height = targetH;
      }
      await sharp(input).resize(resizeOpts).toFile(outPath);
    } else {
      await runFfmpeg(
        ffmpeg(input)
          .videoFilters(`scale=${targetW}:${targetH}`)
          .output(outPath)
      );
    }

    s.stop(chalk.green("Done!"));
    log.success(`Saved → ${chalk.bold(path.basename(outPath))}`);
    log.dim(`${formatBytes(getFileSize(input))} → ${formatBytes(getFileSize(outPath))}`);
  } catch (err: any) {
    s.stop(chalk.red("Failed"));
    log.error(err.message);
  }

  p.outro(chalk.dim("Done"));
}
