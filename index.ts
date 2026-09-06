#!/usr/bin/env bun
import { mainMenu } from "./src/index.js";
import { compressCli } from "./src/commands/compress-cli.js";

const [cmd, ...rest] = process.argv.slice(2);
const run = cmd === "compress" ? compressCli(rest) : mainMenu();

run.catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
