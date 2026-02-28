import chalk from "chalk";
import cliProgress from "cli-progress";

export const log = {
  info: (msg: string) => console.log(chalk.cyan("  ℹ"), msg),
  success: (msg: string) => console.log(chalk.green("  ✔"), msg),
  warn: (msg: string) => console.log(chalk.yellow("  ⚠"), msg),
  error: (msg: string) => console.log(chalk.red("  ✖"), msg),
  dim: (msg: string) => console.log(chalk.dim("  " + msg)),
};

export function createProgressBar(label: string) {
  const bar = new cliProgress.SingleBar(
    {
      format:
        `  ${chalk.cyan("{bar}")} {percentage}% | ${chalk.dim("{value}/{total}")} | ${label}`,
      barCompleteChar: "█",
      barIncompleteChar: "░",
      hideCursor: true,
      clearOnComplete: false,
    },
    cliProgress.Presets.shades_classic
  );
  return bar;
}

export function createMultiBar() {
  return new cliProgress.MultiBar(
    {
      format:
        `  ${chalk.cyan("{bar}")} {percentage}% | ${chalk.dim("{value}/{total}")} | {filename}`,
      barCompleteChar: "█",
      barIncompleteChar: "░",
      hideCursor: true,
      clearOnComplete: false,
    },
    cliProgress.Presets.shades_classic
  );
}
