import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { verifyDrugPack } from "../lib/verification-engine";
import { extractPackFromImages } from "../lib/vision-extractor";

// Reads sample pack photos with the live vision model several times each and
// tallies the verdicts, to show how a photo's quality changes the answer.
// Needs GEMINI_API_KEY; not part of `npm test`.
//
//   node --env-file=.env.local node_modules/.bin/tsx scripts/read-sample-photos.ts [runs] [photo[+back] ...]
//
// With no photos it reads every file in scripts/sample-photos. A front and back
// pair is given as front.jpg+back.jpg. At most 3 reads run at once: more makes
// the model time out, which says nothing about the photo.

const ROOT = resolve(__dirname, "..");
const runs = Number(process.argv[2] ?? 3);
const given = process.argv.slice(3);
const jobs =
  given.length > 0
    ? given
    : readdirSync(resolve(ROOT, "scripts/sample-photos"))
        .filter((f) => f.endsWith(".jpg"))
        .map((f) => resolve(ROOT, "scripts/sample-photos", f));

const tally = new Map<string, Record<string, number>>();

async function readJob(job: string) {
  const images = job.split("+").map((f) => ({ base64: readFileSync(f).toString("base64"), mime_type: "image/jpeg" as const }));
  const name = job.split("/").pop()!;
  const counts: Record<string, number> = {};
  tally.set(name, counts);
  for (let i = 1; i <= runs; i++) {
    try {
      const { pack } = await extractPackFromImages(images);
      const v = verifyDrugPack(pack, { lga: "Ilorin South" });
      counts[v.verdict] = (counts[v.verdict] ?? 0) + 1;
      const codes = v.findings.filter((f) => f.severity !== "INFO").map((f) => f.code).join(",");
      console.log(
        `${name} #${i} -> ${v.verdict} [${codes}] name=${JSON.stringify(pack.product_name)} reg=${JSON.stringify(pack.nafdac_reg_no)} batch=${JSON.stringify(pack.batch_no)} maker=${JSON.stringify(pack.stated_manufacturer)} low=${JSON.stringify(pack.low_confidence_fields)}`
      );
    } catch (err) {
      counts.ERROR = (counts.ERROR ?? 0) + 1;
      console.log(`${name} #${i} error: ${err instanceof Error ? err.message : err}`);
    }
  }
}

async function main() {
  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await readJob(job);
  };
  await Promise.all(Array.from({ length: 3 }, worker));
  console.log("\nverdicts per photo");
  for (const [name, counts] of [...tally].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`  ${name.padEnd(46)} ${JSON.stringify(counts)}`);
  }
}

main().catch((err) => {
  console.error("read-sample-photos failed:", err);
  process.exit(1);
});
