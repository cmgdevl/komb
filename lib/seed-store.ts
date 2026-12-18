import seedData from "@/data/komb-seed-data.json";
import type { VisionExtractedPack } from "@/lib/schemas";

export interface DemoFixture {
  id: string;
  label: string;
  subtitle: string;
  default_lga: string;
  pack: VisionExtractedPack;
}

export const KOMB_SEED = seedData;

export function getFixtureById(id: string): DemoFixture | undefined {
  return (seedData.demo_fixtures as DemoFixture[]).find((f) => f.id === id);
}

export function getCatalogSummary() {
  return {
    dataset_version: seedData.dataset_version,
    data_notice: seedData.data_notice,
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
    fixtures: seedData.demo_fixtures.map((f) => ({
      id: f.id,
      label: f.label,
      subtitle: f.subtitle,
      default_lga: f.default_lga,
    })),
  };
}
