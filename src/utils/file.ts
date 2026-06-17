import path from "path";
import fs from "fs";
import os from "os";
import AdmZip from "adm-zip";

export const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".tiff", ".bmp"]);
export const VIDEO_EXTS = new Set([".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".flv"]);
export const AUDIO_EXTS = new Set([".mp3", ".wav", ".aac", ".flac", ".m4a", ".ogg"]);

export function getExt(filePath: string): string {
  return path.extname(filePath).toLowerCase();
}

export function isImage(filePath: string): boolean {
  return IMAGE_EXTS.has(getExt(filePath));
}

export function isVideo(filePath: string): boolean {
  return VIDEO_EXTS.has(getExt(filePath));
}

export function isAudio(filePath: string): boolean {
  return AUDIO_EXTS.has(getExt(filePath));
}

export function resolveOutputPath(
  inputPath: string,
  suffix: string,
  newExt?: string
): string {
  const dir = path.dirname(inputPath);
  const base = path.basename(inputPath, path.extname(inputPath));
  const ext = newExt ?? path.extname(inputPath);
  return path.join(dir, `${base}${suffix}${ext}`);
}

export function scanDir(dirPath: string, extensions: Set<string>): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())) {
      results.push(path.join(dirPath, entry.name));
    }
  }
  return results;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function getFileSize(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

/** Create a fresh temp staging directory for batch output. */
export function makeStagingDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "k1mt-"));
}

/** Zip the contents of srcDir (flat, original filenames) into outZipPath. */
export function zipFolder(srcDir: string, outZipPath: string): void {
  const zip = new AdmZip();
  zip.addLocalFolder(srcDir);
  zip.writeZip(outZipPath);
}
