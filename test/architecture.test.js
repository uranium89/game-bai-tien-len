import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

function collectImports(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectImports(full));
    } else if (entry.name.endsWith(".js")) {
      const content = readFileSync(full, "utf8");
      const matches = [...content.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
      results.push({ file: full, imports: matches });
    }
  }
  return results;
}

test("architecture boundary: domain never imports app or infra; app never imports infra", () => {
  const domainFiles = collectImports(path.resolve("src/domain"));
  assert.ok(domainFiles.length > 0, "src/domain must exist");
  for (const { file, imports } of domainFiles) {
    for (const imp of imports) {
      assert.equal(imp.includes("/app/"), false, `${file} imports app: ${imp}`);
      assert.equal(imp.includes("/infra/"), false, `${file} imports infra: ${imp}`);
      assert.equal(imp.startsWith("node:http"), false, `${file} imports node:http`);
      assert.equal(imp.startsWith("node:net"), false, `${file} imports node:net`);
    }
  }

  const appFiles = collectImports(path.resolve("src/app"));
  assert.ok(appFiles.length > 0, "src/app must exist");
  for (const { file, imports } of appFiles) {
    for (const imp of imports) {
      assert.equal(imp.includes("/infra/"), false, `${file} imports infra: ${imp}`);
    }
  }
});
