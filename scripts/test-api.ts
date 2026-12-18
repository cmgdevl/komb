const BASE_URL = process.env.KOMB_BASE_URL || "http://localhost:3000";

async function check(label: string, fn: () => Promise<void>) {
  await fn();
  console.log(`PASS: ${label}`);
}

async function main() {
  await check("GET /api/health", async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status !== "ok") throw new Error("status != ok");
    if (!data.radar_backend) throw new Error("missing radar_backend");
    if (data.counts.greenbook_records < 20) {
      throw new Error("Expected >= 20 real Greenbook records");
    }
    if (data.counts.demo_fixtures < 5) {
      throw new Error("Expected 5 verified fixtures");
    }
  });

  for (const imgPath of [
    "/demo-packs/alert-042-bppl.jpg",
    "/demo-packs/alert-023-projeanil-front.jpg",
    "/demo-packs/alert-023-projeanil-back.jpg",
    "/demo-packs/alert-036-forzigar-pack.jpg",
    "/demo-packs/genuine-emzor-paracetamol.jpg",
  ]) {
    await check(`GET ${imgPath}`, async () => {
      const res = await fetch(`${BASE_URL}${imgPath}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("image/jpeg")) throw new Error(`Unexpected content-type: ${ct}`);
    });
  }

  for (const [id, expected] of [
    ["alert_042", "STOP_DO_NOT_TAKE"],
    ["cloned_04_6433", "STOP_DO_NOT_TAKE"],
    ["genuine_feroglobin", "NO_ALERT_VERIFY_MAS"],
    ["clean_lonart_mas", "NO_ALERT_VERIFY_MAS"],
  ] as const) {
    await check(`POST /api/scan fixture=${id}`, async () => {
      const res = await fetch(`${BASE_URL}/api/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "fixture",
          fixture_id: id,
          lga: "Ilorin South",
          device_id: `smoke-${id}`,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.verification?.verdict !== expected) {
        throw new Error(`Expected ${expected}, got ${data.verification?.verdict}`);
      }
    });
  }

  await check("POST /api/scan radar deduplication, 3-device cluster, & GET /api/radar", async () => {
    const uniqueBatch = `SMK-${Date.now().toString(36).toUpperCase()}`;
    const send = async (deviceId: string, ward: string) => {
      const res = await fetch(`${BASE_URL}/api/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual",
          lga: "Ilorin South",
          ward,
          device_id: deviceId,
          manual_pack: {
            product_name: "Unlabeled Amoxicillin 500mg",
            active_ingredient: "Amoxicillin",
            batch_no: uniqueBatch,
            has_physical_factory_address: false,
          },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    };

    const r1 = await send("smoke-dev-1", "Tanke");
    if (r1.verification.radar.unique_sightings_48h !== 1) {
      throw new Error("Expected 1 sighting after first device");
    }

    const r1Dup = await send("smoke-dev-1", "Tanke");
    if (
      r1Dup.verification.radar.unique_sightings_48h !== 1 ||
      !r1Dup.verification.radar.duplicate_suppressed
    ) {
      throw new Error("Expected duplicate scan from same device to be deduplicated");
    }

    await send("smoke-dev-2", "Fate Road");
    const r3 = await send("smoke-dev-3", "Challenge");
    if (
      r3.verification.radar.unique_sightings_48h !== 3 ||
      !r3.verification.radar.cluster_active
    ) {
      throw new Error("Expected 3rd unique device to activate LGA outbreak cluster");
    }

    const radarRes = await fetch(`${BASE_URL}/api/radar`);
    if (!radarRes.ok) throw new Error(`GET /api/radar HTTP ${radarRes.status}`);
    const radarData = await radarRes.json();
    const found = (radarData.items as Array<{ batch: string; cluster_active: boolean }>).find(
      (i) => i.batch === uniqueBatch && i.cluster_active
    );
    if (!found) throw new Error("Expected active cluster to appear in GET /api/radar");
  });

  await check("POST /api/scan invalid mode -> 400", async () => {
    const res = await fetch(`${BASE_URL}/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "bogus" }),
    });
    if (res.status !== 400) throw new Error(`Expected 400, got ${res.status}`);
  });

  await check("POST /api/scan oversized payload -> 413", async () => {
    const huge = "A".repeat(3.6 * 1024 * 1024);
    const res = await fetch(`${BASE_URL}/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "image",
        images: [{ base64: huge, mime_type: "image/jpeg" }],
        lga: "Ilorin South",
      }),
    });
    if (res.status !== 413) throw new Error(`Expected 413, got ${res.status}`);
  });

  console.log("ALL API & ASSET SMOKE TESTS PASSED.");
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
