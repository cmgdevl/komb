import { z } from "zod";
import seedData from "@/data/komb-seed-data.json";
import { db, hasDatabase } from "@/lib/db";

export const SUBSCRIPTION_CHANNELS = ["email", "whatsapp", "webhook"] as const;
export type SubscriptionChannel = (typeof SUBSCRIPTION_CHANNELS)[number];

export const CreateSubscriptionSchema = z
  .object({
    lga: z.string().refine((v) => v === "ALL" || seedData.kwara_lgas.includes(v), {
      message: "Choose a Kwara LGA or ALL.",
    }),
    channel: z.enum(SUBSCRIPTION_CHANNELS),
    destination: z.string().trim().min(5).max(200),
  })
  .superRefine((val, ctx) => {
    if (val.channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.destination)) {
      ctx.addIssue({ code: "custom", path: ["destination"], message: "Enter a valid email address." });
    }
    if (val.channel === "whatsapp" && !/^\+?[0-9\s-]{8,20}$/.test(val.destination)) {
      ctx.addIssue({ code: "custom", path: ["destination"], message: "Enter a valid Nigerian phone number (e.g. +2348012345678)." });
    }
    if (val.channel === "webhook" && !/^https:\/\/.+/i.test(val.destination)) {
      ctx.addIssue({ code: "custom", path: ["destination"], message: "Webhook URL must start with https://." });
    }
  });

export type CreateSubscriptionInput = z.infer<typeof CreateSubscriptionSchema>;

export interface SubscriptionRow {
  id: number;
  lga: string;
  channel: SubscriptionChannel;
  destination: string;
  active: boolean;
  created_at: string;
}

export async function upsertLgaSubscription(
  input: CreateSubscriptionInput
): Promise<{ id: number; lga: string; channel: SubscriptionChannel; active: boolean; persisted: boolean }> {
  if (!hasDatabase()) {
    return { id: 0, lga: input.lga, channel: input.channel, active: true, persisted: false };
  }
  const pool = await db();
  const res = await pool.query<{ id: string }>(
    `INSERT INTO lga_subscriptions (lga, channel, destination, active)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (lga, channel, destination) DO UPDATE
       SET active = true
     RETURNING id`,
    [input.lga, input.channel, input.destination.trim()]
  );
  return {
    id: Number(res.rows[0]?.id ?? 0),
    lga: input.lga,
    channel: input.channel,
    active: true,
    persisted: true,
  };
}

export async function deactivateLgaSubscription(input: CreateSubscriptionInput): Promise<boolean> {
  if (!hasDatabase()) return false;
  const pool = await db();
  const res = await pool.query(
    `UPDATE lga_subscriptions SET active = false
      WHERE lga = $1 AND channel = $2 AND destination = $3 AND active = true`,
    [input.lga, input.channel, input.destination.trim()]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function countActiveSubscriptions(): Promise<number> {
  if (!hasDatabase()) return 0;
  try {
    const pool = await db();
    const res = await pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM lga_subscriptions WHERE active = true"
    );
    return res.rows[0]?.count ?? 0;
  } catch {
    return 0;
  }
}

export async function listSubscriptions(limit = 100): Promise<SubscriptionRow[]> {
  if (!hasDatabase()) return [];
  const pool = await db();
  const res = await pool.query<Omit<SubscriptionRow, "id" | "created_at"> & { id: string; created_at: Date }>(
    `SELECT id, lga, channel, destination, active, created_at
       FROM lga_subscriptions
      WHERE active = true
      ORDER BY created_at DESC
      LIMIT $1`,
    [Math.min(200, Math.max(1, limit))]
  );
  return res.rows.map((r) => ({
    ...r,
    id: Number(r.id),
    created_at: new Date(r.created_at).toISOString(),
  }));
}
