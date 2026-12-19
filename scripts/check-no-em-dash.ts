import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Fails on any em dash (U+2014) in the repo's text files: code, UI copy, data,
// docs and config. Reword with a colon, comma, full stop or parentheses
// instead. To match the character in code or tests, write "\u2014".
// .env files are skipped so this check never reads secrets.

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);
// AGENTS.md is written by `next dev` on every start and is gitignored, so it is not repo text.
const SKIP_FILES = new Set(["package-lock.json", "AGENTS.md"]);
const EM_DASH = "\u2014";

function isBinary(buf: Buffer) {
  return buf.subarray(0, 8000).includes(0);
}

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || SKIP_FILES.has(name) || name.startsWith(".env")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const hits: string[] = [];
for (const file of walk(ROOT, [])) {
  const buf = readFileSync(file);
  if (isBinary(buf)) continue;
  buf
    .toString("utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line.includes(EM_DASH)) hits.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim().slice(0, 160)}`);
    });
}

if (hits.length > 0) {
  console.error(hits.join("\n"));
  console.error(`\n${hits.length} line(s) with an em dash. Em dashes are banned: reword with a colon, comma or full stop.`);
  process.exit(1);
}
console.log("check:em-dash: no em dashes");
