import { parseArgs } from "util";
import fs from "fs";
import { IMAGE_EXTS, isImage, scanDir, formatBytes, getFileSize } from "../utils/file.js";
import { encodeImage, safeOutputPath, type ImageFormat } from "../utils/image.js";

const FORMATS = new Set<string>(["webp", "jpg", "png"]);

/**
 * Non-interactive: `k1 compress [--format webp|jpg|png] [--quality 85] <files|dirs...>`
 * Prints a one-line summary (used as the Finder notification text).
 */
export async function compressCli(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      format: { type: "string", short: "f", default: "webp" },
      quality: { type: "string", short: "q", default: "85" },
    },
    allowPositionals: true,
  });

  const format = values.format as string;
  const quality = parseInt(values.quality as string);
  if (!FORMATS.has(format)) throw new Error(`--format must be webp, jpg or png (got "${format}")`);
  if (isNaN(quality) || quality < 1 || quality > 100) throw new Error("--quality must be 1–100");
  if (positionals.length === 0) throw new Error("No input files given");

  const files = positionals.flatMap((p) =>
    fs.existsSync(p) && fs.statSync(p).isDirectory() ? scanDir(p, IMAGE_EXTS) : [p]
  );
  const images = files.filter((f) => fs.existsSync(f) && isImage(f));
  const skipped = files.length - images.length;

  let ok = 0;
  let saved = 0;
  await Promise.all(
    images.map(async (input) => {
      try {
        const output = safeOutputPath(input, format as ImageFormat);
        await encodeImage({ input, output, format: format as ImageFormat, quality });
        saved += Math.max(0, getFileSize(input) - getFileSize(output));
        ok++;
      } catch {}
    })
  );

  const parts = [`${ok}/${images.length} image(s) → ${format}`];
  if (saved > 0) parts.push(`saved ${formatBytes(saved)}`);
  if (skipped > 0) parts.push(`${skipped} skipped`);
  console.log(parts.join(", "));
  if (ok === 0) process.exit(1);
}
