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

export const OFFICIAL_SAMPLE_PHOTOS: OfficialSamplePhoto[] = [
  {
    id: "photo_bppl_042",
    label: "BPPL Malaria (042/2026)",
    subtitle: "Fake NRN 02-3457 • Batch BP5203",
    source_badge: "Official NAFDAC Seizure Photo",
    front_url: "/demo-packs/alert-042-bppl.jpg",
  },
  {
    id: "photo_projeanil_023",
    label: "Projeanil 2-Side (023/2026)",
    subtitle: "Cloned 04-6433 • Front + Back",
    source_badge: "Official NAFDAC Seizure Photos",
    front_url: "/demo-packs/alert-023-projeanil-front.jpg",
    back_url: "/demo-packs/alert-023-projeanil-back.jpg",
  },
  {
    id: "photo_forzigar_036",
    label: "Forzigar 10mg (036/2026)",
    subtitle: "Mimics Forxiga • Batch ATE-262",
    source_badge: "Official NAFDAC Seizure Photo",
    front_url: "/demo-packs/alert-036-forzigar-pack.jpg",
  },
  {
    id: "photo_emzor_genuine",
    label: "Emzor Paracetamol 500mg",
    subtitle: "Real Greenbook NRN 04-0411",
    source_badge: "Official Emzor Pack Photo",
    front_url: "/demo-packs/genuine-emzor-paracetamol.jpg",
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
