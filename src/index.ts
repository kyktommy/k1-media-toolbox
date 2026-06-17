import * as p from "@clack/prompts";
import chalk from "chalk";
import { resizeCommand } from "./commands/resize.js";
import { trimCommand } from "./commands/trim.js";
import { speedCommand } from "./commands/speed.js";
import { compressCommand } from "./commands/compress.js";
import { flipCommand } from "./commands/flip.js";
import { svg2pngCommand } from "./commands/svg2png.js";
import { interactiveCommand } from "./commands/interactive.js";
import { infoCommand } from "./commands/info.js";
import { checkFfmpeg } from "./utils/ffmpeg.js";

const BANNER = `
${chalk.bold.white("  k1")}${chalk.cyan("-media-toolbox")}
  ${chalk.dim("resize · trim · speed · compress · flip · svg→png · info  |  image · video · audio")}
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
          value: "interactive",
          label: `${chalk.bold.cyan("Interactive")}`,
          hint: "image — all-in-one form: format · resize · flip · quality",
        },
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
          value: "speed",
          label: `${chalk.blue("Speed")}`,
          hint: "audio — change tempo (1.25× · 1.5× · custom), keep pitch",
        },
        {
          value: "flip",
          label: `${chalk.yellow("Flip")}`,
          hint: "image — mirror horizontal · vertical · both",
        },
        {
          value: "svg2png",
          label: `${chalk.magenta("SVG → PNG")}`,
          hint: "image — rasterize svg to png at any size",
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
      p.outro(chalk.dim("Goodbye! Have a nice day!"));
      process.exit(0);
    }

    console.log();

    switch (action) {
      case "interactive":
        await interactiveCommand();
        break;
      case "resize":
        await resizeCommand();
        break;
      case "compress":
        await compressCommand();
        break;
      case "trim":
        await trimCommand();
        break;
      case "speed":
        await speedCommand();
        break;
      case "flip":
        await flipCommand();
        break;
      case "svg2png":
        await svg2pngCommand();
        break;
      case "info":
        await infoCommand();
        break;
    }

    console.log();
  }
}

export { mainMenu };
