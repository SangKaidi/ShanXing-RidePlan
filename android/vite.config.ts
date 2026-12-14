import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import {
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
const root = resolve("android/web"),
  outDir = resolve("android/build/web");
export default defineConfig({
  root,
  plugins: [
    react(),
    {
      name: "package-local-validator",
      closeBundle() {
        mkdirSync(resolve(outDir, "validator"), { recursive: true });
        for (const f of [
          "index-browser.mjs",
          "xmllint-browser.mjs",
          "xmllint.wasm",
        ])
          copyFileSync(
            "node_modules/xmllint-wasm/" + f,
            resolve(outDir, "validator", f),
          );
        let notes = "";
        for (const pkg of [
          "react",
          "react-dom",
          "scheduler",
          "leaflet",
          "lucide-react",
          "gcoord",
          "xmllint-wasm",
        ]) {
          for (const name of [
            "LICENSE",
            "LICENSE.md",
            "LICENSE.txt",
            "COPYING",
          ]) {
            const file = "node_modules/" + pkg + "/" + name;
            if (existsSync(file)) {
              notes += pkg + "\n" + readFileSync(file, "utf8") + "\n\n";
              break;
            }
          }
        }
        writeFileSync(resolve(outDir, "licenses.txt"), notes);
        copyFileSync("public/mark.svg", resolve(outDir, "mark.svg"));
      },
    },
  ],
  build: {
    outDir,
    emptyOutDir: true,
    target: "chrome100",
    sourcemap: false,
    assetsInlineLimit: 16000,
  },
});
