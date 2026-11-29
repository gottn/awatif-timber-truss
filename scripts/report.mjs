#!/usr/bin/env node
// Designs a truss model and writes its report: node scripts/report.mjs <model.ts> <out.html>
// The model module exports the model as default and, optionally, `assumptions`
// and `project`. A Vite module runner loads the TypeScript, core's included; it
// stays open, because the solver's WASM loader imports modules while it runs.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, createServerModuleRunner } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [modelPath, outPath] = process.argv.slice(2).map((p) => resolve(p));
if (!modelPath || !outPath) {
  console.error("Usage: node scripts/report.mjs <model.ts> <out.html>");
  process.exit(2);
}
const server = await createServer({
  root, configFile: false, logLevel: "error", appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false },
  resolve: { alias: { "@awatif/timber-truss": join(root, "src/index.ts") } },
  ssr: { noExternal: [/awatif/] }, // core ships TypeScript, so Vite transforms it
});
const runner = createServerModuleRunner(server.environments.ssr);
const load = (path) => runner.import(path);
const engineModule = await load(join(root, "node_modules/awatif/plugin/skills/awatif-model/scripts/engine.ts"));
const tool = await load(join(root, "src/index.ts"));
const example = await load(modelPath);
const model = example.default;

const engine = await engineModule.createEngine(model);
const analyze = async (name) => {
  if (engine.getAll().activeLoad === name) return engine.getAll();
  const next = engine.next();
  engine.setActiveLoad(name);
  return next;
};
const design = await tool.designTruss(model, analyze);

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const core = JSON.parse(readFileSync(join(root, "node_modules/awatif/components/package.json"), "utf8"));
const commit = pkg.devDependencies.awatif.split("#")[1]?.slice(0, 8);
const html = tool.renderReport(design, model, {
  project: example.project ?? { title: "Timber roof truss", revision: "A" },
  tool: { name: pkg.name, version: pkg.version }, // unpublished: no integrity
  core: `@awatif/components ${core.version} (madil4/awatif ${commit})`,
  inputHash: await tool.inputHash(model),
  generated: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  assumptions: example.assumptions,
});
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, html);
console.log(`${outPath}: governing ${design.governing} at ${design.utilization.toFixed(3)}, ${html.length} bytes`);
await runner.close();
await server.close();
