import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "scripts", "docs", "public"]);
const EFFECT = /\buse(Layout|Insertion)?Effect\b/;

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const hits: string[] = [];
for (const file of walk(ROOT, [])) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (EFFECT.test(line)) hits.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
    });
}

if (hits.length > 0) {
  console.error(hits.join("\n"));
  console.error(
    `\n${hits.length} React effect use(s). Effects are banned: see docs/adr/0006-ban-react-effects.md`
  );
  process.exit(1);
}
console.log("check:effects: no React effects");
