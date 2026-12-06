import { useSyncExternalStore } from "react";
import type { CloudBinding } from "./cloud-sync";

export type StreakState = {
  current: number;
  longest: number;
  lastActiveDate: string | null; // yyyy-mm-dd, local time
  activeDates: string[]; // every calendar day (yyyy-mm-dd) with at least one valid activity
  /** Dias em que a única atividade foi registrar imersão: contam na sequência, não como estudo. */
  immersionOnlyDates: string[];
};

const STORAGE_KEY = "hi.streak.v1";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TRACKED_DAYS = 730; // ~2 years of history is plenty for the calendar view

function emptyState(): StreakState {
  return {
    current: 0,
    longest: 0,
    lastActiveDate: null,
    activeDates: [],
    immersionOnlyDates: [],
  };
}

/** Chave `yyyy-mm-dd` no horário local. */
export function dayKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalize(parsed: Partial<StreakState> | null | undefined): StreakState {
  return {
    current: parsed?.current ?? 0,
    longest: parsed?.longest ?? 0,
    lastActiveDate: parsed?.lastActiveDate ?? null,
    activeDates: parsed?.activeDates ?? [],
    immersionOnlyDates: parsed?.immersionOnlyDates ?? [],
  };
}

function loadState(): StreakState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    return normalize(JSON.parse(raw) as Partial<StreakState>);
  } catch {
    return emptyState();
  }
}

function persist(next: StreakState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // private mode / storage full — state still works in-memory for this session
  }
}

const SERVER_SNAPSHOT: StreakState = emptyState();

let state: StreakState | null = null;
const listeners = new Set<() => void>();

function ensureState(): StreakState {
  if (state === null) state = loadState();
  return state;
}

function setState(next: StreakState) {
  state = next;
  persist(next);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): StreakState {
  return ensureState();
}

function getServerSnapshot(): StreakState {
  return SERVER_SNAPSHOT;
}

/**
 * Registers that a valid activity happened right now. Call this from any
 * screen that completes one of the activities that count toward the streak
 * (finishing a mission, a vocabulary review, a goal step, …). Bumping the
 * streak and showing the celebration only happens once per calendar day —
 * extra calls on the same day are silent. Immersion logs pass `immersion: true`:
 * they keep the streak but don't count as study (see `getStudyDates`).
 */
export function registerActivity({ immersion = false } = {}): {
  streak: number;
  isFirstToday: boolean;
} {
  const s = ensureState();
  const today = dayKey(new Date());
  if (s.lastActiveDate === today) {
    // Estudou depois de registrar imersão: o dia passa a valer como estudo.
    if (!immersion && s.immersionOnlyDates.includes(today)) {
      setState({ ...s, immersionOnlyDates: s.immersionOnlyDates.filter((d) => d !== today) });
    }
    return { streak: s.current, isFirstToday: false };
  }
  const yesterday = dayKey(new Date(Date.now() - DAY_MS));
  const nextCurrent = s.lastActiveDate === yesterday ? s.current + 1 : 1;
  const next: StreakState = {
    current: nextCurrent,
    longest: Math.max(s.longest, nextCurrent),
    lastActiveDate: today,
    activeDates: [...s.activeDates, today].slice(-MAX_TRACKED_DAYS),
    immersionOnlyDates: immersion
      ? [...s.immersionOnlyDates, today].slice(-MAX_TRACKED_DAYS)
      : s.immersionOnlyDates,
  };
  setState(next);
  return { streak: nextCurrent, isFirstToday: true };
}

/**
 * Dias com estudo, usados pelo contrato de estudo (lembretes, blocos perdidos, aderência).
 * Um dia só com imersão registrada fica de fora.
 */
export function getStudyDates(state: StreakState): string[] {
  const immersionOnly = new Set(state.immersionOnlyDates);
  return state.activeDates.filter((d) => !immersionOnly.has(d));
}

/** Dias com atividade válida como `Date` (meia-noite local). */
export function getActiveDates(state: StreakState): Date[] {
  return state.activeDates.map((key) => {
    const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  });
}

export function isDateActive(state: StreakState, date: Date): boolean {
  return state.activeDates.includes(dayKey(date));
}

export function getStreakTier(current: number): string {
  if (current >= 30) return "Imparável";
  if (current >= 7) return "Consistente";
  if (current >= 3) return "Pegando ritmo";
  return "Começando";
}

export function getStreakInsight(state: StreakState): string {
  if (state.current === 0)
    return "Toda sequência começa com um dia — pratique hoje pra começar a sua.";
  if (state.longest > state.current) {
    const diff = state.longest - state.current;
    return `Faltam ${diff} dia${diff === 1 ? "" : "s"} pra bater seu recorde de ${state.longest} dias seguidos.`;
  }
  if (state.current > 1) return "Essa é a sua sequência mais longa até agora!";
  return "Volte amanhã pra manter sua sequência viva.";
}

/** Ligação com o Firestore (users/{uid}/data/streak). Ver cloud-sync.ts. */
export const streakCloudBinding: CloudBinding<StreakState> = {
  field: "streak",
  empty: emptyState,
  get: ensureState,
  replace: (remote) => setState(normalize(remote)),
  subscribe,
};

export function useStreakStore() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
