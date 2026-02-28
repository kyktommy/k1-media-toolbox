import * as p from "@clack/prompts";
import os from "os";
import nodePath from "path";
import fs from "fs";

export function expandPath(filePath: string): string {
  if (filePath.startsWith("~/") || filePath === "~") {
    return nodePath.join(os.homedir(), filePath.slice(1));
  }
  return filePath;
}

function listPathOptions(
  userInput: string,
  opts?: { directoryOnly?: boolean }
): { value: string; label: string }[] {
  const input = userInput.trim();
  if (!input) return [];

  const expanded = expandPath(input);

  try {
    let dir: string;
    if (fs.existsSync(expanded) && fs.lstatSync(expanded).isDirectory()) {
      dir = expanded;
    } else {
      dir = nodePath.dirname(expanded);
    }

    if (!fs.existsSync(dir) || !fs.lstatSync(dir).isDirectory()) return [];

    const baseName = nodePath.basename(expanded);
    const showHidden = baseName.startsWith(".");

    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => {
        const fullPath = nodePath.join(dir, entry.name);
        if (!fullPath.startsWith(expanded)) return false;
        if (!showHidden && entry.name.startsWith(".")) return false;
        if (opts?.directoryOnly && !entry.isDirectory()) return false;
        return true;
      })
      .map((entry) => {
        const fullPath = nodePath.join(dir, entry.name);
        const suffix = entry.isDirectory() ? "/" : "";
        let label = fullPath + suffix;
        if (input.startsWith("~")) {
          label = "~/" + nodePath.relative(os.homedir(), fullPath) + suffix;
        }
        return { value: fullPath, label };
      });
  } catch {
    return [];
  }
}

export async function promptFilePath(opts: {
  message: string;
  validate?: (expandedPath: string) => string | undefined;
}): Promise<string | symbol> {
  return p.autocomplete({
    message: opts.message,
    maxItems: 8,
    filter: () => true,
    validate(value) {
      if (!value || Array.isArray(value)) return "Path is required";
      if (opts.validate) return opts.validate(value);
    },
    options() {
      return listPathOptions(this.userInput);
    },
  });
}

export async function promptDirPath(opts: {
  message: string;
  placeholder?: string;
  validate?: (expandedPath: string) => string | undefined;
}): Promise<string | symbol> {
  return p.autocomplete({
    message: opts.message,
    placeholder: opts.placeholder,
    maxItems: 8,
    filter: () => true,
    validate(value) {
      if (!value || Array.isArray(value)) return "Path is required";
      if (opts.validate) return opts.validate(value);
    },
    options() {
      return listPathOptions(this.userInput, { directoryOnly: true });
    },
  });
}
