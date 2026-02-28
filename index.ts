#!/usr/bin/env bun
import { mainMenu } from "./src/index.js";

mainMenu().catch((err) => {
  console.error(err);
  process.exit(1);
});
