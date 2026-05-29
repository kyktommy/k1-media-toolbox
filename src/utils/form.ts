import chalk from "chalk";
import readline from "readline";
import { listPathMatches } from "./prompt.js";

type Option = { label: string; value: string };

export type FormField =
  | {
      key: string;
      label: string;
      type: "text";
      value: string;
      placeholder?: string;
      presets?: Option[];
      presetIndex?: number;
    }
  | {
      key: string;
      label: string;
      type: "path";
      value: string;
      placeholder?: string;
      extensions?: Set<string>;
      presets?: Option[];
      presetIndex?: number;
      _matches?: string[];
      _matchIndex?: number;
      _matchOffset?: number;
    }
  | {
      key: string;
      label: string;
      type: "cycle";
      options: Option[];
      index: number;
    };

export type FormResult = Record<string, string>;
export const FORM_CANCEL = Symbol("FORM_CANCEL");
export type FormCancel = typeof FORM_CANCEL;
export const isFormCancel = (v: unknown): v is FormCancel => v === FORM_CANCEL;

export async function runForm(opts: {
  title: string;
  fields: FormField[];
  validate?: (values: FormResult) => string | undefined;
}): Promise<FormResult | FormCancel> {
  const { title, fields, validate } = opts;

  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    let focused = 0;
    let error: string | undefined;
    let lines = 0;

    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    stdout.write("\x1b[?25l");

    const cleanup = () => {
      if (stdin.isTTY) stdin.setRawMode(false);
      stdout.write("\x1b[?25h");
      stdin.off("data", onData);
      stdin.pause();
    };

    const getValues = (): FormResult => {
      const out: FormResult = {};
      for (const f of fields) {
        out[f.key] = f.type === "cycle" ? (f.options[f.index]?.value ?? "") : f.value;
      }
      return out;
    };

    const labelW = Math.max(...fields.map((f) => f.label.length));

    const render = () => {
      if (lines > 0) {
        readline.moveCursor(stdout, 0, -lines);
        readline.cursorTo(stdout, 0);
        readline.clearScreenDown(stdout);
      }

      const out: string[] = [];
      out.push("");
      out.push("  " + chalk.bold.cyan(title));
      out.push("");

      fields.forEach((f, i) => {
        const focusMark = i === focused ? chalk.cyan("›") : " ";
        const label = chalk.bold(f.label.padEnd(labelW));
        let valueText: string;
        let hint = "";

        if (f.type === "cycle") {
          valueText = chalk.white(f.options[f.index]?.label ?? "");
          hint = chalk.dim(
            "⇥ " +
              f.options
                .map((o, idx) => (idx === f.index ? chalk.cyan(o.label) : chalk.dim(o.label)))
                .join(" · "),
          );
        } else {
          const caret = i === focused ? chalk.cyan("▎") : "";
          valueText = f.value
            ? chalk.white(f.value) + caret
            : (f.placeholder ? chalk.dim(f.placeholder) : "") + caret;
          if (f.presets?.length) {
            hint = chalk.dim("⇥ " + f.presets.map((p) => p.label).join(" · "));
          } else if (f.type === "path") {
            if (f._matches && f._matches.length > 0) {
              const n = f._matches.length;
              hint = chalk.dim(`⇥ cycle · ${n} match${n === 1 ? "" : "es"}`);
            } else if (i === focused && f.value) {
              hint = chalk.dim("no matches");
            } else if (i === focused) {
              hint = chalk.dim("type to search");
            }
          }
        }

        out.push(`  ${focusMark} ${label}  ${valueText}  ${hint}`);

        if (
          i === focused &&
          f.type === "path" &&
          f._matches &&
          f._matches.length > 0
        ) {
          const total = f._matches.length;
          const offset = f._matchOffset ?? 0;
          const activeIdx = f._matchIndex ?? -1;
          const visible = f._matches.slice(offset, offset + PATH_WINDOW);

          if (offset > 0) {
            out.push("        " + chalk.dim(`↑ ${offset} more`));
          }
          visible.forEach((m, idx) => {
            const absIdx = offset + idx;
            const isActive = absIdx === activeIdx;
            const itemMark = isActive ? chalk.cyan("›") : " ";
            const text = isActive ? chalk.cyan(m) : chalk.dim(m);
            out.push(`      ${itemMark}  ${text}`);
          });
          const below = total - (offset + visible.length);
          if (below > 0) {
            out.push("        " + chalk.dim(`↓ ${below} more`));
          }
        }
      });

      out.push("");
      out.push(
        error
          ? "  " + chalk.red("✖ " + error)
          : "  " + chalk.dim("↑↓ move · ⇥ cycle · type to edit · ⏎ apply · esc cancel"),
      );

      const text = out.join("\n") + "\n";
      stdout.write(text);
      lines = out.length;
    };

    const moveFocus = (dir: 1 | -1) => {
      focused = (focused + dir + fields.length) % fields.length;
      error = undefined;
      render();
    };

    const PATH_WINDOW = 5;

    const refreshPathMatches = (f: FormField) => {
      if (f.type !== "path") return;
      if (!f.value) {
        f._matches = undefined;
        f._matchIndex = undefined;
        f._matchOffset = undefined;
        return;
      }
      f._matches = listPathMatches(f.value, { extensions: f.extensions });
      f._matchIndex = undefined;
      f._matchOffset = 0;
    };

    const cycle = (dir: 1 | -1) => {
      const f = fields[focused]!;
      if (f.type === "cycle") {
        f.index = (f.index + dir + f.options.length) % f.options.length;
      } else if (f.presets?.length) {
        const n = f.presets.length;
        const cur = f.presetIndex ?? (dir === 1 ? -1 : 0);
        const next = (cur + dir + n) % n;
        f.presetIndex = next;
        f.value = f.presets[next]!.value;
      } else if (f.type === "path") {
        if (!f._matches || f._matches.length === 0) {
          error = "No matches";
          render();
          return;
        }
        const n = f._matches.length;
        const cur = f._matchIndex ?? (dir === 1 ? -1 : 0);
        const nextIdx = (cur + dir + n) % n;
        f._matchIndex = nextIdx;
        f.value = f._matches[nextIdx]!.replace(/\/$/, "");

        const offset = f._matchOffset ?? 0;
        if (nextIdx < offset) {
          f._matchOffset = nextIdx;
        } else if (nextIdx >= offset + PATH_WINDOW) {
          f._matchOffset = nextIdx - PATH_WINDOW + 1;
        }
      }
      error = undefined;
      render();
    };

    const backspace = () => {
      const f = fields[focused]!;
      if (f.type === "cycle") return;
      f.value = f.value.slice(0, -1);
      f.presetIndex = undefined;
      refreshPathMatches(f);
      error = undefined;
      render();
    };

    const insertText = (raw: string) => {
      const f = fields[focused]!;
      if (f.type === "cycle") return;
      let clean = raw.replace(/[\x00-\x1f\x7f]/g, "");
      if (!clean) return;
      let next = f.value + clean;
      if (f.type === "path") next = next.replace(/^['"]|['"]$/g, "");
      f.value = next;
      f.presetIndex = undefined;
      refreshPathMatches(f);
      error = undefined;
      render();
    };

    const cancel = () => {
      cleanup();
      resolve(FORM_CANCEL);
    };

    const submit = () => {
      const values = getValues();
      const err = validate?.(values);
      if (err) {
        error = err;
        render();
        return;
      }
      cleanup();
      resolve(values);
    };

    const onData = (data: string) => {
      switch (data) {
        case "\x03":
        case "\x1b":
          return cancel();
        case "\r":
        case "\n":
          return submit();
        case "\x1b[A":
          return moveFocus(-1);
        case "\x1b[B":
          return moveFocus(1);
        case "\t":
          return cycle(1);
        case "\x1b[Z":
          return cycle(-1);
        case "\x7f":
        case "\b":
          return backspace();
        default:
          return insertText(data);
      }
    };

    stdin.on("data", onData);
    render();
  });
}
