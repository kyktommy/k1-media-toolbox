import * as p from "@clack/prompts";
import chalk from "chalk";
import { resizeCommand } from "./commands/resize.js";
import { trimCommand } from "./commands/trim.js";
import { compressCommand } from "./commands/compress.js";
import { infoCommand } from "./commands/info.js";
import { checkFfmpeg } from "./utils/ffmpeg.js";

const BANNER = `
${chalk.bold.white("  k1")}${chalk.cyan("-media-toolbox")}
  ${chalk.dim("resize · trim · compress · info  |  image · video · audio")}
`;

async function mainMenu() {
  console.log(BANNER);

  // Check ffmpeg availability upfront
  const hasFfmpeg = await checkFfmpeg();
  if (!hasFfmpeg) {
    console.log(
      chalk.yellow("  ⚠  ffmpeg not found.") +
        chalk.dim(" Video/audio features require ffmpeg.\n") +
        chalk.dim(
          "     Install: brew install ffmpeg  or  https://ffmpeg.org/download.html\n",
        ),
    );
  }

  while (true) {
    const action = await p.select({
      message: chalk.bold("What do you want to do?"),
      options: [
        {
          value: "resize",
          label: `${chalk.cyan("Resize")}`,
          hint: "image · video — scale or set dimensions",
        },
        {
          value: "compress",
          label: `${chalk.green("Compress")}`,
          hint: "image → webp/jpg/png  ·  video  ·  audio",
        },
        {
          value: "trim",
          label: `${chalk.magenta("Trim")}`,
          hint: "audio — cut mp3 / wav / m4a duration",
        },
        {
          value: "info",
          label: `${chalk.white("Info")}`,
          hint: "view media metadata — resolution · codec · bitrate · duration",
        },
        { value: "quit", label: chalk.dim("Quit") },
      ],
    });

    if (p.isCancel(action) || action === "quit") {
      p.outro(chalk.dim("Goodbye!"));
      process.exit(0);
    }

    console.log();

    switch (action) {
      case "resize":
        await resizeCommand();
        break;
      case "compress":
        await compressCommand();
        break;
      case "trim":
        await trimCommand();
        break;
      case "info":
        await infoCommand();
        break;
    }

    console.log();
  }
}

export { mainMenu };
