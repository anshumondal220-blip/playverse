import { existsSync, mkdirSync, rmSync, writeFileSync, cpSync, readFileSync } from "fs";
import { execFileSync } from "node:child_process";
import { join } from "path";

const root = join(__dirname, "..");
const viteRoot = join(root, "node_modules", "vite");
const demoConfig = join(root, "vite.demo.config.ts");
const outDir = join(root, "demo-dist");

if (!existsSync(demoConfig)) {
  console.error("Missing vite.demo.config.ts");
  process.exit(1);
}
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

execFileSync("bun", [join(viteRoot, "bin", "vite.js"), "build", "-c", demoConfig], {
  cwd: root,
  stdio: "inherit",
});

// Vite names the entry after the input file; rename to index.html for SPA fallback.
const entry = join(outDir, "index.demo.html");
if (existsSync(entry)) {
  writeFileSync(join(outDir, "index.html"), readFileSync(entry, "utf8"));
  rmSync(entry);
}

// Copy favicon if present
const favicon = join(root, "public", "favicon.svg");
if (existsSync(favicon)) {
  cpSync(favicon, join(outDir, "favicon.svg"));
}

// Bundle the Worker (static assets + online room API) that Sites uploads.
const worker = await Bun.build({
  entrypoints: [join(root, "deploy", "worker-entry.ts")],
  outdir: join(root, "deploy"),
  naming: "worker.js",
  target: "browser",
  format: "esm",
  minify: true,
});
if (!worker.success) {
  for (const log of worker.logs) console.error(log);
  console.error("Worker bundle failed");
  process.exit(1);
}

console.log(`\nDemo build ready: ${outDir}`);
console.log(`Worker bundle ready: ${join(root, "deploy", "worker.js")}`);
