import * as p from "@clack/prompts";
import chalk from "chalk";
import sharp from "sharp";
import path from "path";
import fs from "fs";
import { isImage, IMAGE_EXTS, resolveOutputPath, formatBytes, getFileSize } from "../utils/file.js";
import { log } from "../utils/logger.js";
import { promptFilePath } from "../utils/prompt.js";

export async function flipCommand() {
  console.log();
  p.intro(chalk.bold.cyan("  Flip  ") + chalk.dim(" image"));

  const filePath = await promptFilePath({
    message: "File path",
    extensions: IMAGE_EXTS,
    validate: (v) => {
      if (!fs.existsSync(v)) return "File not found";
      if (!isImage(v)) return "Unsupported file. Use an image file.";
    },
  });
  if (p.isCancel(filePath)) { p.cancel("Cancelled"); return; }

  const input = filePath as string;

  const direction = await p.select({
    message: "Flip direction",
    options: [
      { value: "horizontal", label: "Horizontal", hint: "mirror left ↔ right" },
      { value: "vertical", label: "Vertical", hint: "mirror top ↕ bottom" },
      { value: "both", label: "Both", hint: "180° rotation effect" },
    ],
  });
  if (p.isCancel(direction)) { p.cancel("Cancelled"); return; }

  const suffix =
    direction === "horizontal" ? "_flipH" :
    direction === "vertical" ? "_flipV" : "_flipHV";
  const outPath = resolveOutputPath(input, suffix);

  console.log();
  const s = p.spinner();
  s.start("Flipping…");

  try {
    let img = sharp(input);
    if (direction === "horizontal" || direction === "both") img = img.flop();
    if (direction === "vertical" || direction === "both") img = img.flip();
    await img.toFile(outPath);

    s.stop(chalk.green("Done!"));
    log.success(`Saved → ${chalk.bold(path.basename(outPath))}`);
    log.dim(`${formatBytes(getFileSize(input))} → ${formatBytes(getFileSize(outPath))}`);
  } catch (err: any) {
    s.stop(chalk.red("Failed"));
    log.error(err.message);
  }

  p.outro(chalk.dim("Done"));
}
