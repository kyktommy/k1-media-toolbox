import * as p from "@clack/prompts";
import chalk from "chalk";
import ffmpeg from "fluent-ffmpeg";
import path from "path";
import fs from "fs";
import { isAudio, AUDIO_EXTS, resolveOutputPath, formatBytes, getFileSize } from "../utils/file.js";
import { getDuration, runFfmpeg, parseTimestamp, formatDuration } from "../utils/ffmpeg.js";
import { log } from "../utils/logger.js";
import { promptFilePath } from "../utils/prompt.js";

export async function trimCommand() {
  console.log();
  p.intro(chalk.bold.magenta("  Trim  ") + chalk.dim(" audio · mp3 / wav / m4a …"));

  const filePath = await promptFilePath({
    message: "Audio file path",
    extensions: AUDIO_EXTS,
    validate: (v) => {
      if (!fs.existsSync(v)) return "File not found";
      if (!isAudio(v)) return "Unsupported. Use an audio file (mp3, wav, aac, m4a, flac…)";
    },
  });
  if (p.isCancel(filePath)) { p.cancel("Cancelled"); return; }

  const input = filePath as string;

  const s = p.spinner();
  s.start("Reading file…");
  let totalDuration = 0;
  try {
    totalDuration = await getDuration(input);
    s.stop(chalk.dim(`Duration: ${formatDuration(totalDuration)}  (${formatBytes(getFileSize(input))})`));
  } catch {
    s.stop(chalk.red("Could not read file duration — is ffprobe installed?"));
    return;
  }

  console.log();

  const mode = await p.select({
    message: "Trim mode",
    options: [
      { value: "range", label: "Start → End", hint: "keep a specific range" },
      { value: "start", label: "Trim from start", hint: "remove N seconds from beginning" },
      { value: "end", label: "Trim from end", hint: "keep only first N seconds/timestamp" },
    ],
  });
  if (p.isCancel(mode)) { p.cancel("Cancelled"); return; }

  let startSec = 0;
  let endSec = totalDuration;

  if (mode === "range" || mode === "start") {
    const startTs = await p.text({
      message: "Start time",
      placeholder: "0:30  or  30  or  1:02:15",
      initialValue: "0:00",
      validate: (v) => {
        const n = parseTimestamp(v ?? "0");
        if (isNaN(n) || n < 0) return "Invalid timestamp";
        if (n >= totalDuration) return `Must be less than ${formatDuration(totalDuration)}`;
      },
    });
    if (p.isCancel(startTs)) { p.cancel("Cancelled"); return; }
    startSec = parseTimestamp(startTs as string);
  }

  if (mode === "range" || mode === "end") {
    const endTs = await p.text({
      message: "End time",
      placeholder: "1:30  or  90",
      initialValue: formatDuration(totalDuration),
      validate: (v) => {
        const n = parseTimestamp(v ?? "0");
        if (isNaN(n) || n <= 0) return "Invalid timestamp";
        if (n <= startSec) return `Must be greater than ${formatDuration(startSec)}`;
        if (n > totalDuration) return `Must be ≤ ${formatDuration(totalDuration)}`;
      },
    });
    if (p.isCancel(endTs)) { p.cancel("Cancelled"); return; }
    endSec = parseTimestamp(endTs as string);
  }

  const duration = endSec - startSec;
  log.dim(`Keeping: ${formatDuration(startSec)} → ${formatDuration(endSec)}  (${formatDuration(duration)})`);
  console.log();

  const outPath = resolveOutputPath(input, "_trimmed");

  const sp = p.spinner();
  sp.start("Trimming…");

  try {
    await runFfmpeg(
      ffmpeg(input)
        .setStartTime(startSec)
        .setDuration(duration)
        .audioCodec("copy")
        .output(outPath)
    );

    sp.stop(chalk.green("Done!"));
    log.success(`Saved → ${chalk.bold(path.basename(outPath))}`);
    log.dim(`${formatBytes(getFileSize(input))} → ${formatBytes(getFileSize(outPath))}`);
  } catch (err: any) {
    sp.stop(chalk.red("Failed"));
    log.error(err.message);
  }

  p.outro(chalk.dim("Done"));
}
