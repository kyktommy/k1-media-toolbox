import * as p from "@clack/prompts";
import chalk from "chalk";
import sharp from "sharp";
import path from "path";
import fs from "fs";
import cliProgress from "cli-progress";
import {
  getExt,
  resolveOutputPath,
  scanDir,
  formatBytes,
  getFileSize,
  makeStagingDir,
  zipFolder,
} from "../utils/file.js";
import { log } from "../utils/logger.js";
import { expandPath, promptFilePath, promptDirPath } from "../utils/prompt.js";

const SVG_EXTS = new Set([".svg"]);

type SizeOpts = { width?: number; height?: number };

export async function svg2pngCommand() {
  console.log();
  p.intro(chalk.bold.magenta("  SVG → PNG  ") + chalk.dim(" rasterize at any size"));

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
      message: "SVG file path",
      extensions: SVG_EXTS,
      validate: (v) => {
        if (!fs.existsSync(v)) return "File not found";
        if (getExt(v) !== ".svg") return "Not an SVG file";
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
    inputPaths = scanDir(dirPath as string, SVG_EXTS);
    if (inputPaths.length === 0) {
      log.warn("No SVG files found in that directory.");
      return;
    }
    log.dim(`Found ${inputPaths.length} SVG(s)`);
  }

  const size = await promptSize();
  if (!size) return;

  if (target === "file") {
    // single-file mode keeps the original detailed output
    const input = inputPaths[0]!;
    const outPath = resolveOutputPath(input, "", ".png");
    console.log();
    const s = p.spinner();
    s.start("Rendering…");
    try {
      await renderSvg(input, outPath, size);
      const meta = await sharp(outPath).metadata();
      s.stop(chalk.green("Done!"));
      log.success(`Saved → ${chalk.bold(path.basename(outPath))}`);
      log.dim(`${meta.width} × ${meta.height}px  (${formatBytes(getFileSize(outPath))})`);
    } catch (err: any) {
      s.stop(chalk.red("Failed"));
      log.error(err.message);
    }
    p.outro(chalk.dim("Done"));
    return;
  }

  // ── Folder (batch) mode → staging dir, zipped on finalize ──
  const zipInput = await p.text({
    message: "Output zip path",
    placeholder: `${folderDir}_png.zip`,
    initialValue: "",
  });
  if (p.isCancel(zipInput)) { p.cancel("Cancelled"); return; }
  const zipPath = expandPath((zipInput as string).trim()) || `${folderDir}_png.zip`;
  const stagingDir = makeStagingDir();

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
  const bars = inputPaths.map((fp) =>
    multiBar.create(100, 0, { filename: chalk.dim(path.basename(fp)) })
  );

  await Promise.all(
    inputPaths.map(async (fp, i) => {
      // bars array has same length as inputPaths, so index is always valid
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      const bar = bars[i]!;
      try {
        const base = path.basename(fp, path.extname(fp));
        const outPath = path.join(stagingDir, `${base}.png`);
        bar.update(40, { filename: chalk.dim(path.basename(fp)) });
        await renderSvg(fp, outPath, size);
        bar.update(100, { filename: chalk.green(path.basename(fp)) });
        successCount++;
      } catch {
        bar.update(100, { filename: chalk.red(path.basename(fp) + " (failed)") });
      }
    })
  );

  multiBar.stop();
  console.log();
  log.success(`${successCount}/${inputPaths.length} SVGs converted`);
  zipFolder(stagingDir, zipPath);
  fs.rmSync(stagingDir, { recursive: true, force: true });
  log.dim(`Zipped → ${zipPath} (${formatBytes(getFileSize(zipPath))})`);
  p.outro(chalk.dim("Done"));
}

/** Ask for the output size. Returns null if cancelled. */
async function promptSize(): Promise<SizeOpts | null> {
  const mode = await p.select({
    message: "Output size",
    options: [
      { value: "width", label: "Width only", hint: "preserve aspect ratio" },
      { value: "height", label: "Height only", hint: "preserve aspect ratio" },
      { value: "wh", label: "Width × Height", hint: "set exact dimensions" },
    ],
  });
  if (p.isCancel(mode)) { p.cancel("Cancelled"); return null; }

  if (mode === "width") {
    const w = await p.text({
      message: "Target width (px)",
      placeholder: "512",
      validate: (v) => {
        const n = parseInt(v ?? "");
        if (isNaN(n) || n < 1) return "Enter a valid width";
      },
    });
    if (p.isCancel(w)) { p.cancel("Cancelled"); return null; }
    return { width: parseInt(w as string) };
  }
  if (mode === "height") {
    const h = await p.text({
      message: "Target height (px)",
      placeholder: "512",
      validate: (v) => {
        const n = parseInt(v ?? "");
        if (isNaN(n) || n < 1) return "Enter a valid height";
      },
    });
    if (p.isCancel(h)) { p.cancel("Cancelled"); return null; }
    return { height: parseInt(h as string) };
  }

  const dims = await p.text({
    message: "Dimensions (WxH)",
    placeholder: "512x512",
    validate: (v) => {
      const [w, h] = (v ?? "").toLowerCase().split("x").map(Number);
      if (!w || !h || isNaN(w) || isNaN(h)) return "Format: 512x512";
    },
  });
  if (p.isCancel(dims)) { p.cancel("Cancelled"); return null; }
  const [w, h] = (dims as string).toLowerCase().split("x").map(Number);
  return { width: w, height: h };
}

/**
 * sharp renders the SVG at the requested resize target, so output stays crisp
 * even when scaling up — no blur from rasterizing first then resizing.
 */
async function renderSvg(input: string, outPath: string, size: SizeOpts): Promise<void> {
  await sharp(input)
    .resize({ width: size.width, height: size.height, fit: size.width && size.height ? "fill" : undefined })
    .png()
    .toFile(outPath);
}
