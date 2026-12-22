import seedData from "@/data/komb-seed-data.json";

export const KOMB_SEED = seedData;

export function getCatalogSummary() {
  return {
    dataset_version: seedData.dataset_version,
    data_notice: seedData.data_notice,
    counts: {
      nafdac_alerts: seedData.nafdac_alerts.length,
      blacklisted_manufacturers: seedData.blacklisted_manufacturers.length,
      greenbook_records: seedData.greenbook_registry.length,
      mas_vendors: seedData.mas_vendors.length,
    },
    kwara_lgas: seedData.kwara_lgas,
    mas_vendors: seedData.mas_vendors,
    nafdac_contacts: seedData.nafdac_contacts,
  };
}

export type CatalogSummary = ReturnType<typeof getCatalogSummary>;
