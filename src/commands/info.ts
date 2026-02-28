import * as p from "@clack/prompts";
import chalk from "chalk";
import sharp from "sharp";
import path from "path";
import fs from "fs";
import { isImage, isVideo, isAudio, IMAGE_EXTS, VIDEO_EXTS, AUDIO_EXTS, formatBytes, getFileSize } from "../utils/file.js";
import { probeFile, formatDuration } from "../utils/ffmpeg.js";
import { log } from "../utils/logger.js";
import { promptFilePath } from "../utils/prompt.js";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function row(label: string, value: string) {
  console.log(`  ${chalk.dim(label.padEnd(14))} ${value}`);
}

function sectionHeader(title: string) {
  console.log(chalk.dim(`\n  ── ${title} ${"─".repeat(Math.max(0, 50 - title.length))}`));
}

function formatBitrate(bps: number | undefined): string {
  if (!bps) return "N/A";
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1)} Mbps`;
  if (bps >= 1_000) return `${Math.round(bps / 1_000)} kbps`;
  return `${bps} bps`;
}

// ─── Image info ──────────────────────────────────────────────────────────────

async function showImageInfo(filePath: string) {
  const sp = p.spinner();
  sp.start("Reading metadata…");

  try {
    const meta = await sharp(filePath).metadata();
    sp.stop(chalk.dim("Metadata loaded"));

    sectionHeader("Image");
    row("File", path.basename(filePath));
    row("Size", formatBytes(getFileSize(filePath)));
    row("Format", (meta.format ?? "unknown").toUpperCase());
    row("Dimensions", `${meta.width ?? "?"} × ${meta.height ?? "?"} px`);
    if (meta.density) row("Density", `${meta.density} DPI`);
    if (meta.space) row("Color space", meta.space);
    if (meta.channels) row("Channels", String(meta.channels));
    if (meta.hasAlpha !== undefined) row("Alpha", meta.hasAlpha ? "Yes" : "No");
    if (meta.pages && meta.pages > 1) row("Pages/Frames", String(meta.pages));
    console.log();
  } catch (err: any) {
    sp.stop(chalk.red("Failed"));
    log.error(err.message);
  }
}

// ─── Video info ──────────────────────────────────────────────────────────────

async function showVideoInfo(filePath: string) {
  const sp = p.spinner();
  sp.start("Probing file…");

  try {
    const data = await probeFile(filePath);
    sp.stop(chalk.dim("Probe complete"));

    const fmt = data.format;

    sectionHeader("File");
    row("File", path.basename(filePath));
    row("Size", formatBytes(getFileSize(filePath)));
    row("Container", (fmt.format_long_name ?? fmt.format_name ?? "unknown"));
    if (fmt.duration) row("Duration", formatDuration(fmt.duration));
    if (fmt.bit_rate) row("Bitrate", formatBitrate(Number(fmt.bit_rate)));

    const videoStream = data.streams.find((s) => s.codec_type === "video");
    if (videoStream) {
      sectionHeader("Video Stream");
      if (videoStream.codec_long_name || videoStream.codec_name) {
        row("Codec", videoStream.codec_long_name ?? videoStream.codec_name ?? "");
      }
      if (videoStream.width && videoStream.height) {
        row("Resolution", `${videoStream.width} × ${videoStream.height}`);
      }
      if (videoStream.display_aspect_ratio) {
        row("Aspect ratio", videoStream.display_aspect_ratio);
      }
      if (videoStream.r_frame_rate) {
        const [num, den] = videoStream.r_frame_rate.split("/").map(Number);
        if (num && den) row("Frame rate", `${(num / den).toFixed(2)} fps`);
      }
      if (videoStream.pix_fmt) row("Pixel format", videoStream.pix_fmt);
      if (videoStream.bit_rate) row("Bitrate", formatBitrate(Number(videoStream.bit_rate)));
    }

    const audioStream = data.streams.find((s) => s.codec_type === "audio");
    if (audioStream) {
      sectionHeader("Audio Stream");
      if (audioStream.codec_long_name || audioStream.codec_name) {
        row("Codec", audioStream.codec_long_name ?? audioStream.codec_name ?? "");
      }
      if (audioStream.sample_rate) row("Sample rate", `${audioStream.sample_rate} Hz`);
      if (audioStream.channels) row("Channels", String(audioStream.channels));
      if (audioStream.bit_rate) row("Bitrate", formatBitrate(Number(audioStream.bit_rate)));
    }

    console.log();
  } catch (err: any) {
    sp.stop(chalk.red("Failed"));
    log.error(err.message);
  }
}

// ─── Audio info ──────────────────────────────────────────────────────────────

async function showAudioInfo(filePath: string) {
  const sp = p.spinner();
  sp.start("Probing file…");

  try {
    const data = await probeFile(filePath);
    sp.stop(chalk.dim("Probe complete"));

    const fmt = data.format;

    sectionHeader("File");
    row("File", path.basename(filePath));
    row("Size", formatBytes(getFileSize(filePath)));
    row("Container", (fmt.format_long_name ?? fmt.format_name ?? "unknown"));
    if (fmt.duration) row("Duration", formatDuration(fmt.duration));
    if (fmt.bit_rate) row("Bitrate", formatBitrate(Number(fmt.bit_rate)));

    const audioStream = data.streams.find((s) => s.codec_type === "audio");
    if (audioStream) {
      sectionHeader("Audio Stream");
      if (audioStream.codec_long_name || audioStream.codec_name) {
        row("Codec", audioStream.codec_long_name ?? audioStream.codec_name ?? "");
      }
      if (audioStream.sample_rate) row("Sample rate", `${audioStream.sample_rate} Hz`);
      if (audioStream.channels) row("Channels", String(audioStream.channels));
      if (audioStream.channel_layout) row("Layout", audioStream.channel_layout);
      if (audioStream.bit_rate) row("Bitrate", formatBitrate(Number(audioStream.bit_rate)));
      if (audioStream.bits_per_raw_sample) row("Bit depth", `${audioStream.bits_per_raw_sample} bit`);
    }

    console.log();
  } catch (err: any) {
    sp.stop(chalk.red("Failed"));
    log.error(err.message);
  }
}

// ─── Entry ───────────────────────────────────────────────────────────────────

export async function infoCommand() {
  console.log();
  p.intro(chalk.bold.white("  Media Info  ") + chalk.dim(" image · video · audio"));

  const filePath = await promptFilePath({
    message: "File path",
    extensions: new Set([...IMAGE_EXTS, ...VIDEO_EXTS, ...AUDIO_EXTS]),
    validate: (fp) => {
      if (!fs.existsSync(fp)) return "File not found";
      if (!isImage(fp) && !isVideo(fp) && !isAudio(fp))
        return "Unsupported file type — use an image, video, or audio file";
    },
  });
  if (p.isCancel(filePath)) { p.cancel("Cancelled"); return; }

  const fp = filePath as string;

  if (isImage(fp)) await showImageInfo(fp);
  else if (isVideo(fp)) await showVideoInfo(fp);
  else if (isAudio(fp)) await showAudioInfo(fp);

  p.outro(chalk.dim("Done"));
}
