import seedData from "@/data/komb-seed-data.json";
import type { VisionExtractedPack } from "@/lib/schemas";

export interface DemoFixture {
  id: string;
  label: string;
  subtitle: string;
  default_lga: string;
  pack: VisionExtractedPack;
}

export interface OfficialSamplePhoto {
  id: string;
  label: string;
  subtitle: string;
  source_badge: string;
  front_url: string;
  back_url?: string;
}

// Fictional packs rendered by scripts/render-sample-packs.ts, printing only
// sample-dataset details. No photo of a real product ships in the demo.
export const OFFICIAL_SAMPLE_PHOTOS: OfficialSamplePhoto[] = [
  {
    id: "photo_sa01_rendamal",
    label: "Rendamal (sample alert SA-01)",
    subtitle: "Fake number 02-9175 · Batch RD5203",
    source_badge: "Rendered sample pack",
    front_url: "/demo-packs/sample-sa01-rendamal.jpg",
  },
  {
    id: "photo_sa02_proquinel",
    label: "Proquinel front + back (SA-02)",
    subtitle: "Stolen number C7-3316 · 2 photos",
    source_badge: "Rendered sample pack",
    front_url: "/demo-packs/sample-sa02-proquinel-front.jpg",
    back_url: "/demo-packs/sample-sa02-proquinel-back.jpg",
  },
  {
    id: "photo_sa04_glucorax",
    label: "Glucorax (sample alert SA-04)",
    subtitle: "Lookalike of Glucora · Batch GTE-262",
    source_badge: "Rendered sample pack",
    front_url: "/demo-packs/sample-sa04-glucorax.jpg",
  },
  {
    id: "photo_kovipara_genuine",
    label: "Kovipara 500mg (genuine sample)",
    subtitle: "Sample registry C7-2041 · MAS panel",
    source_badge: "Rendered sample pack",
    front_url: "/demo-packs/sample-genuine-kovipara.jpg",
  },
];

export const KOMB_SEED = seedData;

export function getFixtureById(id: string): DemoFixture | undefined {
  return (seedData.demo_fixtures as DemoFixture[]).find((f) => f.id === id);
}

export function getCatalogSummary() {
  return {
    dataset_version: seedData.dataset_version,
    data_notice: seedData.data_notice,
    sample_data: seedData.sample_data,
    source_labels: seedData.source_labels,
    counts: {
      nafdac_alerts: seedData.nafdac_alerts.length,
      blacklisted_manufacturers: seedData.blacklisted_manufacturers.length,
      greenbook_records: seedData.greenbook_registry.length,
      mas_vendors: seedData.mas_vendors.length,
      demo_fixtures: seedData.demo_fixtures.length,
    },
    kwara_lgas: seedData.kwara_lgas,
    mas_vendors: seedData.mas_vendors,
    nafdac_contacts: seedData.nafdac_contacts,
    sample_photos: OFFICIAL_SAMPLE_PHOTOS,
    fixtures: seedData.demo_fixtures.map((f) => ({
      id: f.id,
      label: f.label,
      subtitle: f.subtitle,
      default_lga: f.default_lga,
    })),
  };
}
