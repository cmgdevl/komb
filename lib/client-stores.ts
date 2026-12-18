import { useSyncExternalStore } from "react";
import type { ClientLogRecord } from "@/lib/schemas";

const LOGS_STORAGE_KEY = "komb_recent_scans_v2";
const DEVICE_STORAGE_KEY = "komb_anon_device_id_v1";
const MAX_LOGS = 50;

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "ssr-device";
  try {
    const existing = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `ephemeral-${Date.now().toString(36)}`;
  }
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
}

const EMPTY_LOGS: ClientLogRecord[] = [];
const logListeners = new Set<() => void>();
let logsRaw: string | null = null;
let logsParsed: ClientLogRecord[] = EMPTY_LOGS;

function readLogs(): ClientLogRecord[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LOGS_STORAGE_KEY);
  } catch {
    return logsParsed;
  }
  if (raw === logsRaw) return logsParsed;
  logsRaw = raw;
  try {
    logsParsed = raw ? (JSON.parse(raw) as ClientLogRecord[]) : EMPTY_LOGS;
  } catch {
    logsParsed = EMPTY_LOGS;
  }
  return logsParsed;
}

function writeLogs(next: ClientLogRecord[]) {
  try {
    if (next.length === 0) {
      localStorage.removeItem(LOGS_STORAGE_KEY);
    } else {
      localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    logsRaw = null;
    logsParsed = next;
  }
  logListeners.forEach((l) => l());
}

function subscribeLogs(onChange: () => void) {
  logListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    logListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useScanLogs(): ClientLogRecord[] {
  return useSyncExternalStore(subscribeLogs, readLogs, () => EMPTY_LOGS);
}

export function addScanLog(record: ClientLogRecord) {
  writeLogs([record, ...readLogs()].slice(0, MAX_LOGS));
}

export function clearScanLogs() {
  writeLogs(EMPTY_LOGS);
}

export interface ActiveRadarFeedItem {
  key: string;
  lga: string;
  batch: string;
  product: string;
  unique_sightings_48h: number;
  threshold: number;
  cluster_active: boolean;
  wards: string[];
  last_seen_iso: string;
}

export interface RadarFeedResponse {
  backend: string;
  active_clusters: number;
  total_tracked_batches: number;
  items: ActiveRadarFeedItem[];
}

interface RadarFeedState {
  feed: RadarFeedResponse | null;
  loading: boolean;
}

const INITIAL_RADAR: RadarFeedState = { feed: null, loading: false };
const radarListeners = new Set<() => void>();
let radarState: RadarFeedState = INITIAL_RADAR;

function setRadarState(next: RadarFeedState) {
  radarState = next;
  radarListeners.forEach((l) => l());
}

export async function refreshRadarFeed(): Promise<void> {
  setRadarState({ ...radarState, loading: true });
  let feed = radarState.feed;
  try {
    const res = await fetch("/api/radar", { cache: "no-store" });
    if (res.ok) feed = (await res.json()) as RadarFeedResponse;
  } catch {
    // Offline: keep the last feed
  }
  setRadarState({ feed, loading: false });
}

function refreshOnReconnect() {
  void refreshRadarFeed();
}

function subscribeRadar(onChange: () => void) {
  radarListeners.add(onChange);
  if (radarListeners.size === 1) {
    window.addEventListener("online", refreshOnReconnect);
    void refreshRadarFeed();
  }
  return () => {
    radarListeners.delete(onChange);
    if (radarListeners.size === 0) {
      window.removeEventListener("online", refreshOnReconnect);
    }
  };
}

export function useRadarFeed(): RadarFeedState {
  return useSyncExternalStore(subscribeRadar, () => radarState, () => INITIAL_RADAR);
}
