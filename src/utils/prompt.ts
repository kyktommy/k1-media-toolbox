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
  opts?: { directoryOnly?: boolean; extensions?: Set<string> }
): { value: string; label: string }[] {
  const input = userInput.trim();
  if (!input) return [];

  const expanded = expandPath(input);

  const makeLabel = (fullPath: string, isDir: boolean) => {
    const suffix = isDir ? "/" : "";
    if (input.startsWith("~")) {
      return "~/" + nodePath.relative(os.homedir(), fullPath) + suffix;
    }
    return fullPath + suffix;
  };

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

    const expandedLower = expanded.toLowerCase();
    const children = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => {
        const fullPath = nodePath.join(dir, entry.name);
        if (!fullPath.toLowerCase().startsWith(expandedLower)) return false;
        if (!showHidden && entry.name.startsWith(".")) return false;
        if (opts?.directoryOnly && !entry.isDirectory()) return false;
        if (opts?.extensions && !entry.isDirectory()) {
          if (!opts.extensions.has(nodePath.extname(entry.name).toLowerCase())) return false;
        }
        return true;
      })
      .map((entry) => {
        const fullPath = nodePath.join(dir, entry.name);
        let mtime = 0;
        try {
          mtime = fs.statSync(fullPath).mtimeMs;
        } catch {}
        return { value: fullPath, label: makeLabel(fullPath, entry.isDirectory()), mtime };
      })
      .sort((a, b) => b.mtime - a.mtime)
      .map(({ value, label }) => ({ value, label }));

    // In directory mode, the typed folder itself must be selectable — otherwise a
    // folder containing only files (no sub-folders) shows "No matches found".
    if (opts?.directoryOnly && fs.existsSync(expanded) && fs.lstatSync(expanded).isDirectory()) {
      const self = expanded.replace(/\/+$/, "") || "/"; // strip trailing slash
      children.unshift({ value: self, label: makeLabel(self, true) });
    }

    return children;
  } catch {
    return [];
  }
}

export function listPathMatches(
  userInput: string,
  opts?: { extensions?: Set<string>; directoryOnly?: boolean }
): string[] {
  return listPathOptions(userInput, opts).map((o) => o.label);
}

// biome-ignore lint/suspicious/noExplicitAny: accessing @clack/core internals for tab-complete
type AnyPrompt = any;

function setupTabComplete(prompt: AnyPrompt): void {
  prompt.on("key", (_: string | undefined, s: { name?: string }) => {
    if (s?.name === "tab" && prompt.focusedValue !== undefined) {
      const focused = prompt.filteredOptions?.find(
        (o: { value: string }) => o.value === prompt.focusedValue
      );
      if (focused) {
        const label: string = focused.label ?? String(focused.value);
        // Clear current rl line, write the completion, and move cursor to end
        prompt.rl?.write(null, { ctrl: true, name: "u" });
        prompt.rl?.write(label);
        prompt._cursor = prompt.rl?.cursor ?? label.length;
        prompt._setUserInput(label);
      }
    }
  });
}

export async function promptFilePath(opts: {
  message: string;
  extensions?: Set<string>;
  validate?: (expandedPath: string) => string | undefined;
}): Promise<string | symbol> {
  let initialized = false;
  return p.autocomplete({
    message: opts.message,
    maxItems: 8,
    filter: () => true,
    validate(value) {
      if (!value || Array.isArray(value)) return "Path is required";
      if (opts.validate) return opts.validate(value);
    },
    options() {
      if (!initialized) {
        initialized = true;
        setupTabComplete(this);
      }
      return listPathOptions(this.userInput, { extensions: opts.extensions });
    },
  });
}

export async function promptDirPath(opts: {
  message: string;
  placeholder?: string;
  validate?: (expandedPath: string) => string | undefined;
}): Promise<string | symbol> {
  let initialized = false;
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
      if (!initialized) {
        initialized = true;
        setupTabComplete(this);
      }
      return listPathOptions(this.userInput, { directoryOnly: true });
    },
  });
}
