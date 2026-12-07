import esbuild from "esbuild";
import ts from "typescript";
import { readdir, readFile } from "fs/promises";
import { resolve } from "path";

const watch = process.argv.includes("--watch");

// OpenRCT2 runs plugins in Duktape, which only supports ES5. esbuild can't
// lower const/let, for-of or spread to ES5, so let TypeScript compile each
// file down first and leave esbuild to bundle the result.
const configFile = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
const { options: compilerOptions } = ts.parseJsonConfigFileContent(configFile.config, ts.sys, ".");
const typescriptToES5 = {
  name: "typescript-to-es5",
  setup(build) {
    build.onLoad({ filter: /\.ts$/ }, async (args) => {
      const source = await readFile(args.path, "utf8");
      const { outputText } = ts.transpileModule(source, { compilerOptions, fileName: args.path });
      return { contents: outputText, loader: "js" };
    });
  },
};

// Each subdirectory of src/ is a separate plugin.
// Entry: src/<plugin>/index.ts -> dist/<plugin>.js
const srcDir = "./src";
const entries = await readdir(srcDir, { withFileTypes: true }).then((dirs) =>
  dirs
    .filter((d) => d.isDirectory())
    .map((d) => ({ in: resolve(srcDir, d.name, "index.ts"), out: d.name }))
);

const ctx = await esbuild.context({
  entryPoints: entries,
  outdir: "./dist",
  bundle: true,
  minify: !watch,
  platform: "browser",
  format: "iife",
  target: "es5",
  plugins: [typescriptToES5],
  logLevel: "info",
});

if (watch) {
  await ctx.watch();
  console.log("Watching for changes...");
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
