import sharp from "sharp";
import path from "path";
import fs from "fs";

export type ImageFormat = "webp" | "jpg" | "png";

export function encodeImage({ input, output, format, quality }: {
  input: string;
  output: string;
  format: ImageFormat;
  quality: number;
}): Promise<unknown> {
  let inst = sharp(input);
  if (format === "webp") inst = inst.webp({ quality });
  else if (format === "jpg") inst = inst.jpeg({ quality });
  else inst = inst.png({ compressionLevel: 9 });
  return inst.toFile(output);
}

/** Local time as `YYYYMMDDHHmm`. */
function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`;
}

/**
 * Output path next to the input that never clobbers the original:
 * same format → `<name>_<timestamp>.<ext>`, different format → `<name>.<fmt>`
 * (falling back to the timestamp suffix if that file already exists).
 */
export function safeOutputPath(input: string, format: ImageFormat): string {
  const dir = path.dirname(input);
  const ext = path.extname(input);
  const base = path.basename(input, ext);
  const inFmt = ext.toLowerCase() === ".jpeg" ? "jpg" : ext.slice(1).toLowerCase();
  const sameFormat = inFmt === format;
  const plain = path.join(dir, `${base}.${format}`);
  if (!sameFormat && !fs.existsSync(plain)) return plain;
  return path.join(dir, `${base}_${timestamp()}${sameFormat ? ext : `.${format}`}`);
}
