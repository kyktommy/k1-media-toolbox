import * as p from "@clack/prompts";
import chalk from "chalk";
import ffmpeg from "fluent-ffmpeg";
import path from "path";
import fs from "fs";
import { isAudio, AUDIO_EXTS, resolveOutputPath, formatBytes, getFileSize } from "../utils/file.js";
import { getDuration, runFfmpeg, formatDuration } from "../utils/ffmpeg.js";
import { log } from "../utils/logger.js";
import { promptFilePath } from "../utils/prompt.js";

// ffmpeg's atempo filter only accepts 0.5–2.0, so chain it for factors outside that range.
function buildAtempoChain(factor: number): string[] {
  const filters: string[] = [];
  let remaining = factor;
  while (remaining > 2.0) {
    filters.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  filters.push(`atempo=${remaining.toFixed(4)}`);
  return filters;
}

export async function speedCommand() {
  console.log();
  p.intro(chalk.bold.blue("  Speed  ") + chalk.dim(" audio · change tempo, keep pitch"));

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

  const preset = await p.select({
    message: "Speed",
    options: [
      { value: "1.25", label: "1.25×", hint: "slightly faster" },
      { value: "1.5", label: "1.5×", hint: "faster" },
      { value: "2", label: "2×", hint: "double speed" },
      { value: "0.75", label: "0.75×", hint: "slower" },
      { value: "custom", label: "Custom…", hint: "enter any number, e.g. 1.35" },
    ],
  });
  if (p.isCancel(preset)) { p.cancel("Cancelled"); return; }

  let factor: number;
  if (preset === "custom") {
    const custom = await p.text({
      message: "Speed factor",
      placeholder: "1.35",
      validate: (v) => {
        const n = Number(v);
        if (!v || isNaN(n)) return "Enter a number";
        if (n <= 0) return "Must be greater than 0";
        if (n > 16) return "Too high (max 16×)";
      },
    });
    if (p.isCancel(custom)) { p.cancel("Cancelled"); return; }
    factor = Number(custom);
  } else {
    factor = Number(preset);
  }

  const newDuration = totalDuration / factor;
  log.dim(`${factor}× → ${formatDuration(totalDuration)} → ${formatDuration(newDuration)}`);
  console.log();

  const outPath = resolveOutputPath(input, `_${factor}x`);
  const filters = buildAtempoChain(factor);

  const sp = p.spinner();
  sp.start("Adjusting speed…");

  try {
    await runFfmpeg(
      ffmpeg(input)
        .audioFilters(filters)
        .output(outPath),
      (pct) => sp.message(`Adjusting speed… ${Math.round(pct)}%`)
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
