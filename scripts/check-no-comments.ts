import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "docs", "public", ".github"]);
const FULL_LINE = /^\s*(\/\/|\/\*)/;
const TRAILING = /[;,)}\]"'`\w]\s+\/\/\s/;
const JSX = /\{\s*\/\*/;

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name) && !name.endsWith(".d.ts")) {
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
      const withoutUrls = line.replace(/[a-z]+:\/\/\S*/gi, "");
      if (FULL_LINE.test(line) || TRAILING.test(withoutUrls) || JSX.test(line)) {
        hits.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
      }
    });
}

if (hits.length > 0) {
  console.error(hits.join("\n"));
  console.error(`\n${hits.length} code comment(s). Put rationale in docs/adr instead.`);
  process.exit(1);
}
console.log("check:comments: no code comments");
