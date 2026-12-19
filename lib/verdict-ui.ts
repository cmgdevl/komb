import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ImagePlus,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { LayerStatus, VerdictLevel } from "@/lib/schemas";

// Shared by the app and the landing page, so each answer looks and reads the same everywhere.

export function verdictPalette(verdict: VerdictLevel) {
  switch (verdict) {
    case "STOP_DO_NOT_TAKE":
      return {
        card: "border-stop-line bg-stop-tint",
        badge: "bg-stop-fill text-on-fill",
        soft: "bg-stop-tint text-stop",
        heading: "text-stop",
        label: "Stop: do not take",
        Icon: ShieldAlert,
      };
    case "CAUTION_CHECK_FURTHER":
      return {
        card: "border-caution-line bg-caution-tint",
        badge: "bg-caution-fill text-on-fill",
        soft: "bg-caution-tint text-caution",
        heading: "text-caution",
        label: "Pause: check closely",
        Icon: AlertTriangle,
      };
    case "INCOMPLETE_PHOTO":
      return {
        card: "border-line-strong bg-card",
        badge: "bg-info-fill text-on-fill",
        soft: "bg-raised text-info",
        heading: "text-info",
        label: "Need back or side photo",
        Icon: ImagePlus,
      };
    default:
      return {
        card: "border-safe-line bg-safe-tint",
        badge: "bg-safe-fill text-on-fill",
        soft: "bg-safe-tint text-safe",
        heading: "text-safe",
        label: "No warning on file",
        Icon: ShieldCheck,
      };
  }
}

export function layerStatusStyle(status: LayerStatus) {
  if (status === "FAIL") {
    return { dot: "bg-stop", text: "text-stop", label: "Flagged", Icon: XCircle };
  }
  if (status === "WARN") {
    return { dot: "bg-caution", text: "text-caution", label: "Needs check", Icon: AlertTriangle };
  }
  if (status === "PASS") {
    return { dot: "bg-safe", text: "text-safe", label: "Clear", Icon: CheckCircle2 };
  }
  return { dot: "bg-ink-3", text: "text-ink-2", label: "Note", Icon: Clock };
}

export const VERDICT_GUIDE: Array<{ verdict: VerdictLevel; text: string }> = [
  {
    verdict: "STOP_DO_NOT_TAKE",
    text: "The pack matches a safety alert, a blacklisted company, a stolen or made-up number, or it is past expiry. Set it aside and send the report.",
  },
  {
    verdict: "CAUTION_CHECK_FURTHER",
    text: "Something needs a closer look: an unsure read, a lookalike name, a maker that differs from the record, or a cluster in your LGA.",
  },
  {
    verdict: "INCOMPLETE_PHOTO",
    text: "The registration number was not in view. Add a photo of the back or side, or type the number.",
  },
  {
    verdict: "NO_ALERT_VERIFY_MAS",
    text: "None of the records Komb checked matched. That does not prove the medicine is genuine: confirm with the scratch code if the pack has one.",
  },
];
