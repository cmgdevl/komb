import { useSyncExternalStore } from "react";
import { readJsonSafely } from "@/lib/scan-errors";
import type { ClientLogRecord, ScanResponse } from "@/lib/schemas";
import { applyTheme, readThemeChoice, THEME_STORAGE_KEY, type ThemeChoice } from "@/lib/theme";

const LOGS_STORAGE_KEY = "komb_recent_scans_v2";
const SNAPSHOTS_STORAGE_KEY = "komb_scan_snapshots_v1";
const DEVICE_STORAGE_KEY = "komb_anon_device_id_v1";
const MAX_LOGS = 50;
const MAX_SNAPSHOTS = 25;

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

export function saveScanSnapshot(scan: ScanResponse) {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
    const list: ScanResponse[] = raw ? (JSON.parse(raw) as ScanResponse[]) : [];
    const next = [scan, ...list.filter((s) => s.scan_id !== scan.scan_id)].slice(0, MAX_SNAPSHOTS);
    localStorage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

export function getScanSnapshot(scanId: string): ScanResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw) as ScanResponse[];
    return list.find((s) => s.scan_id === scanId) ?? null;
  } catch {
    return null;
  }
}

export function clearScanLogs() {
  writeLogs(EMPTY_LOGS);
  try {
    localStorage.removeItem(SNAPSHOTS_STORAGE_KEY);
  } catch {
    return;
  }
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
  timestamp?: string;
  active_clusters: number;
  total_tracked_batches: number;
  items: ActiveRadarFeedItem[];
}

interface RadarFeedState {
  feed: RadarFeedResponse | null;
  loading: boolean;
  error: boolean;
  updatedAt: number | null;
}

const INITIAL_RADAR: RadarFeedState = { feed: null, loading: false, error: false, updatedAt: null };
const radarListeners = new Set<() => void>();
let radarState: RadarFeedState = INITIAL_RADAR;

function setRadarState(next: RadarFeedState) {
  radarState = next;
  radarListeners.forEach((l) => l());
}

export async function refreshRadarFeed(): Promise<void> {
  setRadarState({ ...radarState, loading: true });
  try {
    const res = await fetch("/api/radar", { cache: "no-store" });
    const data = res.ok ? ((await readJsonSafely(res)) as RadarFeedResponse | undefined) : undefined;
    if (data && Array.isArray(data.items)) {
      const stamp = data.timestamp ? Date.parse(data.timestamp) : NaN;
      setRadarState({ feed: data, loading: false, error: false, updatedAt: Number.isFinite(stamp) ? stamp : Date.now() });
    } else {
      setRadarState({ ...radarState, loading: false, error: true });
    }
  } catch {
    setRadarState({ ...radarState, loading: false, error: true });
  }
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

export interface AgentQueueItem {
  alert_id: string;
  title: string;
  source_url: string;
  status: "pending" | "approved" | "rejected" | "not_medicine";
  model: string;
  record: {
    alert_id: string;
    date_issued: string;
    severity: string;
    product_name: string;
    active_ingredient: string;
    fabricated_reg_numbers: string[];
    cloned_reg_numbers: string[];
    affected_batches: string[];
    stated_manufacturer: string;
    mimicked_brands: string[];
    red_flags: string[];
    source_url: string;
  };
  audit_notes: string[];
  found_at: string;
  reviewed_at: string | null;
}

export interface AgentStatusResponse {
  available: boolean;
  auth_configured?: boolean;
  checks?: { total_checks: number; real_checks: number; top_lga: { lga: string; checks: number } | null };
  reports_summary?: { total: number; open: number };
  pending: number;
  approved: number;
  rejected: number;
  not_medicine: number;
  last_run: { ran_at: string; listed: number; new_found: number; queued?: string[]; errors?: string[] } | null;
  runs?: Array<{ id: number; ran_at: string; listed: number; new_found: number; queued: string[]; errors: string[] }>;
  items: AgentQueueItem[];
}

interface AgentFeedState {
  loaded: boolean;
  loading: boolean;
  agent: AgentStatusResponse | null;
}

const INITIAL_AGENT: AgentFeedState = { loaded: false, loading: false, agent: null };
const agentListeners = new Set<() => void>();
let agentState: AgentFeedState = INITIAL_AGENT;

function setAgentState(next: AgentFeedState) {
  agentState = next;
  agentListeners.forEach((l) => l());
}

export async function refreshAgentActivity(): Promise<void> {
  setAgentState({ ...agentState, loading: true });
  try {
    const res = await fetch("/api/agent/alerts", { cache: "no-store" });
    const data = res.ok ? ((await readJsonSafely(res)) as AgentStatusResponse | undefined) : undefined;
    setAgentState({
      loaded: true,
      loading: false,
      agent: data?.available ? data : null,
    });
  } catch {
    setAgentState({ ...agentState, loaded: true, loading: false });
  }
}

function subscribeAgent(onChange: () => void) {
  agentListeners.add(onChange);
  if (agentListeners.size === 1 && !agentState.loaded && !agentState.loading) {
    void refreshAgentActivity();
  }
  return () => {
    agentListeners.delete(onChange);
  };
}

export function useAgentActivity(): AgentFeedState {
  return useSyncExternalStore(subscribeAgent, () => agentState, () => INITIAL_AGENT);
}

let clockNow = Date.now();

function subscribeClock(onChange: () => void) {
  clockNow = Date.now();
  onChange();
  const id = window.setInterval(() => {
    clockNow = Date.now();
    onChange();
  }, 1000);
  return () => window.clearInterval(id);
}

function subscribeNothing() {
  return () => {};
}

export function syncClock() {
  clockNow = Date.now();
}

export function useClock(active: boolean): number {
  return useSyncExternalStore(active ? subscribeClock : subscribeNothing, () => clockNow, () => 0);
}

const themeListeners = new Set<() => void>();

function subscribeTheme(onChange: () => void) {
  themeListeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribeTheme, readThemeChoice, () => "system");
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    return;
  }
  applyTheme(choice);
  for (const listener of themeListeners) listener();
}
