import chalk from "chalk";
import sharp from "sharp";
import path from "path";
import fs from "fs";
import {
  IMAGE_EXTS,
  isImage,
  resolveOutputPath,
  formatBytes,
  getFileSize,
} from "../utils/file.js";
import { expandPath } from "../utils/prompt.js";
import { runForm, isFormCancel } from "../utils/form.js";
import { log } from "../utils/logger.js";

const FORMAT_OPTS = [
  { label: "keep", value: "" },
  { label: "webp", value: "webp" },
  { label: "jpg", value: "jpg" },
  { label: "png", value: "png" },
  { label: "avif", value: "avif" },
];

const FLIP_OPTS = [
  { label: "none", value: "" },
  { label: "horizontal", value: "h" },
  { label: "vertical", value: "v" },
  { label: "both", value: "hv" },
];

const RESIZE_PRESETS = [
  { label: "50%", value: "50%" },
  { label: "25%", value: "25%" },
  { label: "1920x1080", value: "1920x1080" },
  { label: "1280x720", value: "1280x720" },
  { label: "800x600", value: "800x600" },
];

const QUALITY_PRESETS = [
  { label: "75", value: "75" },
  { label: "60", value: "60" },
  { label: "85", value: "85" },
  { label: "95", value: "95" },
];

const RESIZE_RE = /^(\d+)x(\d+)$|^(\d+)%$/;

export async function interactiveCommand() {
  console.log();

  const result = await runForm({
    title:
      "Interactive  " + chalk.dim("image · format · resize · flip · quality"),
    fields: [
      {
        key: "file",
        label: "File",
        type: "path",
        value: "",
        placeholder: "type/paste path, ⇥ to autocomplete",
        extensions: IMAGE_EXTS,
      },
      {
        key: "format",
        label: "Format",
        type: "cycle",
        options: FORMAT_OPTS,
        index: 0,
      },
      {
        key: "resize",
        label: "Resize",
        type: "text",
        value: "",
        placeholder: "WxH or P%  (blank = keep)",
        presets: RESIZE_PRESETS,
      },
      {
        key: "flip",
        label: "Flip",
        type: "cycle",
        options: FLIP_OPTS,
        index: 0,
      },
      {
        key: "quality",
        label: "Quality",
        type: "text",
        value: "",
        placeholder: "1-100  (blank = 80)",
        presets: QUALITY_PRESETS,
      },
    ],
    validate(v) {
      const file = expandPath((v.file ?? "").trim());
      if (!file) return "File is required";
      if (!fs.existsSync(file)) return "File not found";
      if (!isImage(file)) return "Not an image file";

      const r = (v.resize ?? "").trim();
      if (r && !RESIZE_RE.test(r))
        return "Resize must be like '200x200' or '50%'";

      const q = (v.quality ?? "").trim();
      if (q) {
        const n = Number(q);
        if (!Number.isInteger(n) || n < 1 || n > 100)
          return "Quality must be an integer 1–100";
      }

      const noChange = !v.format && !r && !v.flip && !q;
      if (noChange) return "Nothing to do — pick at least one transformation";
    },
  });

  if (isFormCancel(result)) {
    log.dim("Cancelled");
    return;
  }

  const input = expandPath((result.file ?? "").trim());
  const format = (result.format ?? "") as "" | "webp" | "jpg" | "png" | "avif";
  const resizeSpec = (result.resize ?? "").trim();
  const flip = result.flip ?? "";
  const qualityRaw = (result.quality ?? "").trim();
  const quality = qualityRaw ? parseInt(qualityRaw, 10) : 80;

  let img = sharp(input);

  if (resizeSpec.endsWith("%")) {
    const meta = await sharp(input).metadata();
    const factor = parseInt(resizeSpec, 10) / 100;
    const w = Math.max(1, Math.round((meta.width ?? 0) * factor));
    const h = Math.max(1, Math.round((meta.height ?? 0) * factor));
    img = img.resize(w, h);
  } else if (resizeSpec) {
    const [w, h] = resizeSpec.split("x").map((n) => parseInt(n, 10));
    img = img.resize(w, h, { fit: "fill" });
  }

  if (flip.includes("h")) img = img.flop();
  if (flip.includes("v")) img = img.flip();

  let outExt = path.extname(input);
  if (format === "webp") {
    img = img.webp({ quality });
    outExt = ".webp";
  } else if (format === "jpg") {
    img = img.jpeg({ quality });
    outExt = ".jpg";
  } else if (format === "png") {
    img = img.png({ compressionLevel: 9 });
    outExt = ".png";
  } else if (format === "avif") {
    img = img.avif({ quality });
    outExt = ".avif";
  }

  const outPath = resolveOutputPath(input, "_edited", outExt);

  try {
    await img.toFile(outPath);
    log.success(`Saved → ${chalk.bold(path.basename(outPath))}`);
    log.dim(
      `${formatBytes(getFileSize(input))} → ${formatBytes(getFileSize(outPath))}`,
    );
  } catch (err: any) {
    log.error(err.message);
  }
}
