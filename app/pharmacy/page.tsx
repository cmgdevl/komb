import type { Metadata } from "next";
import seedData from "@/data/komb-seed-data.json";
import { PharmacyIntake } from "@/components/PharmacyIntake";

export const metadata: Metadata = {
  title: "Pharmacy Stock Intake",
  description:
    "Bulk-screen wholesale medicine deliveries and CSV manifests against NAFDAC public alerts, blacklisted companies, Greenbook records, and expiry rules.",
};

export default function PharmacyPage() {
  return <PharmacyIntake kwaraLgas={seedData.kwara_lgas} />;
}
