import { readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const roots = ["src", "api", "public", "test", "regression", "scripts"];
const files = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
      files.push(full);
    }
  }
}

for (const r of roots) {
  walk(path.resolve(r));
}

const errors = [];
for (const file of files) {
  const syntax = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (syntax.status !== 0) {
    errors.push(`Syntax check failed for ${file}:\n${syntax.stderr}`);
  }

  const content = readFileSync(file, "utf8");
  if ((file.includes(`${path.sep}src${path.sep}`) || file.includes(`${path.sep}public${path.sep}`)) && /\binnerHTML\b/.test(content)) {
    errors.push(`Forbidden innerHTML usage in ${file}`);
  }
  if ((file.includes(`${path.sep}src${path.sep}`) || file.includes(`${path.sep}public${path.sep}`)) && /\beval\s*\(/.test(content)) {
    errors.push(`Forbidden eval() usage in ${file}`);
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`Lint & syntax check passed across ${files.length} files.`);
