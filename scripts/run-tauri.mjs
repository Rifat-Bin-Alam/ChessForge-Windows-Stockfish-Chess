import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

const home = os.homedir();
const localAppData =
  process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");

const extraPaths = [
  path.join(home, ".cargo", "bin"),
  path.join(localAppData, "Programs", "winlibs", "mingw64", "bin"),
];

const currentPath = process.env.PATH || process.env.Path || "";
const mergedPath = [...extraPaths, currentPath].filter(Boolean).join(path.delimiter);

const args = process.argv.slice(2);
const tauriBin = path.join(
  process.cwd(),
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tauri.cmd" : "tauri"
);

const child = spawn(tauriBin, args, {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    PATH: mergedPath,
    Path: mergedPath,
  },
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
