import assert from "node:assert/strict";
import {
  describeScanFailure,
  formatWait,
  parseRetryAfter,
  photoFileError,
  readJsonSafely,
  samplePhotoError,
  type ScanUiError,
} from "../lib/scan-errors";

const DEV_WORDS = /gemini|api[ _-]?key|\.env|vision api|schema|json|payload|status \d|http/i;

function assertPlain(e: ScanUiError) {
  assert.ok(!DEV_WORDS.test(e.title), `developer wording in title: ${e.title}`);
  assert.ok(!DEV_WORDS.test(e.body), `developer wording in body: ${e.body}`);
  assert.ok(e.canRetry || e.canRetake || e.canUseManual || e.kind === "bad_request",
    `${e.kind} offers no way forward`);
}

async function run() {
  let passed = 0;
  const all: ScanUiError[] = [];
  const check = (e: ScanUiError) => {
    all.push(e);
    return e;
  };

  // Missing server key: friendly, no retry that can only fail, manual offered.
  const key = check(describeScanFailure({ mode: "image", status: 502, errorCode: "MISSING_API_KEY" }));
  assert.equal(key.kind, "photo_reading_down");
  assert.equal(key.canRetry, false);
  assert.equal(key.canUseManual, true);
  passed++;

  // Local rate limit with Retry-After.
  const rl = check(describeScanFailure({ mode: "image", status: 429, errorCode: "VISION_RATE_LIMITED", retryAfterSeconds: 42 }));
  assert.equal(rl.kind, "rate_limited");
  assert.equal(rl.retryAfterSeconds, 42);
  passed++;

  // Upstream rate limit without a header still gets a wait.
  const rl2 = check(describeScanFailure({ mode: "image", status: 429, errorCode: "RATE_LIMITED" }));
  assert.equal(rl2.retryAfterSeconds, 60);
  passed++;

  // 422s offer a retake.
  const nm = check(describeScanFailure({ mode: "image", status: 422, errorCode: "NOT_MEDICINE_PACK" }));
  const ur = check(describeScanFailure({ mode: "image", status: 422, errorCode: "IMAGE_UNREADABLE" }));
  assert.equal(nm.kind, "not_medicine_pack");
  assert.equal(ur.kind, "photo_unreadable");
  assert.ok(nm.canRetake && ur.canRetake);
  passed++;

  // Network failure and our own timeout are told apart.
  const off = check(describeScanFailure({ mode: "image", networkFailure: true }));
  const slow = check(describeScanFailure({ mode: "image", timedOut: true }));
  assert.equal(off.kind, "offline");
  assert.equal(slow.kind, "timeout");
  assert.ok(off.canRetry && slow.canRetry && off.canUseManual);
  passed++;

  // An HTML 500 page with no error code is a server problem, not "offline".
  const srv = check(describeScanFailure({ mode: "image", status: 500 }));
  assert.equal(srv.kind, "server");
  passed++;

  // Manual and fixture checks never offer "type the details instead": they already are that.
  for (const mode of ["manual", "fixture"] as const) {
    for (const f of [{ status: 500 }, { networkFailure: true }, { timedOut: true }, { status: 400, errorCode: "INVALID_REQUEST" }]) {
      const e = check(describeScanFailure({ mode, ...f }));
      assert.equal(e.canUseManual, false, `${mode} ${JSON.stringify(f)}`);
    }
  }
  passed++;

  check(describeScanFailure({ mode: "image", status: 413, errorCode: "IMAGE_TOO_LARGE" }));
  check(describeScanFailure({ mode: "image", status: 504, errorCode: "TIMEOUT" }));
  check(describeScanFailure({ mode: "image", status: 502, errorCode: "INVALID_OUTPUT" }));
  check(photoFileError());
  check(samplePhotoError());

  // No message a person sees mentions keys, env files, JSON or HTTP.
  all.forEach(assertPlain);
  passed++;

  // Retry-After: seconds and HTTP dates.
  assert.equal(parseRetryAfter("42"), 42);
  assert.equal(parseRetryAfter(new Date(10_000 + 30_000).toUTCString(), 10_000), 30);
  assert.equal(parseRetryAfter(null), undefined);
  assert.equal(parseRetryAfter("soon"), undefined);
  passed++;

  assert.equal(formatWait(1), "1 second");
  assert.equal(formatWait(42), "42 seconds");
  assert.equal(formatWait(120), "2 minutes");
  assert.equal(formatWait(95), "1 min 35 s");
  passed++;

  // Bodies that aren't JSON don't throw.
  assert.equal(await readJsonSafely(new Response("<html>Internal Server Error</html>", { status: 500 })), undefined);
  assert.equal(await readJsonSafely(new Response("", { status: 502 })), undefined);
  assert.deepEqual(await readJsonSafely(new Response('{"error_code":"X"}')), { error_code: "X" });
  passed++;

  console.log(`ALL ${passed}/${passed} ERROR-STATE TESTS PASSED.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
