import { useSyncExternalStore } from "react";
import type { CloudBinding } from "./cloud-sync";
import { saveWordToDeck } from "./flashcards-store";
import { weekDayKeys } from "./immersion";
import type { FormatoImersao } from "./onboarding-store";
import { dayKey, registerActivity } from "./streak-store";

export type ImmersionEntry = {
  id: string;
  formato: FormatoImersao;
  titulo: string;
  minutos: number;
  /** yyyy-mm-dd, horário local. */
  dia: string;
  createdAt: number;
  /** Palavras que a pessoa salvou nos flashcards a partir desta sessão. */
  palavras?: string[];
};

export type ImmersionReminder = {
  enabled: boolean;
  /** HH:mm, horário local. */
  time: string;
  /** Quando foi ligado (ou o horário mudou): horários anteriores a isso não avisam. */
  since: number;
};

export type ImmersionTarget = {
  /** Imersões por dia. */
  sessions: number;
  /** Minutos de cada uma. */
  minutes: number;
};

export type ImmersionPlanState = {
  /** Plano ajustado pela pessoa; `null` segue a sugestão (ver immersion-plan.ts). */
  custom: ImmersionTarget | null;
  /** Última vez que ela mexeu no plano ou respondeu a uma oferta de ajuste. */
  reviewedAt: number;
};

export type ImmersionState = {
  entries: ImmersionEntry[];
  reminder: ImmersionReminder;
  plan: ImmersionPlanState;
};

export const MIN_MINUTES = 5;
export const MAX_MINUTES = 180;
export const MINUTES_STEP = 5;
export const MAX_TITLE_CHARS = 80;
/** Mantém o documento bem abaixo do limite de 1 MB do Firestore. */
const MAX_ENTRIES = 1500;

const STORAGE_KEY = "hi.immersion.v1";

function createId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const DEFAULT_REMINDER: ImmersionReminder = { enabled: false, time: "19:30", since: 0 };

const DEFAULT_PLAN: ImmersionPlanState = { custom: null, reviewedAt: 0 };

function emptyState(): ImmersionState {
  return { entries: [], reminder: DEFAULT_REMINDER, plan: DEFAULT_PLAN };
}

function normalize(parsed: Partial<ImmersionState> | null | undefined): ImmersionState {
  return {
    entries: parsed?.entries ?? [],
    reminder: { ...DEFAULT_REMINDER, ...parsed?.reminder },
    plan: { ...DEFAULT_PLAN, ...parsed?.plan },
  };
}

function loadState(): ImmersionState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    return normalize(JSON.parse(raw) as Partial<ImmersionState>);
  } catch {
    return emptyState();
  }
}

function persist(next: ImmersionState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // private mode / storage full — state still works in-memory for this session
  }
}

const SERVER_SNAPSHOT: ImmersionState = emptyState();

let state: ImmersionState | null = null;
const listeners = new Set<() => void>();

function ensureState(): ImmersionState {
  if (state === null) state = loadState();
  return state;
}

function setState(next: ImmersionState) {
  state = next;
  persist(next);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): ImmersionState {
  return ensureState();
}

function getServerSnapshot(): ImmersionState {
  return SERVER_SNAPSHOT;
}

export function clampMinutes(minutes: number): number {
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(minutes)));
}

/**
 * Salva uma sessão de imersão e marca o dia na sequência (sem cumprir blocos do contrato de
 * estudo). Sem dizer o que consumiu não há registro: devolve `null`.
 */
export function registerImmersion(
  data: { formato: FormatoImersao; titulo: string; minutos: number },
  now: number = Date.now(),
): ImmersionEntry | null {
  const titulo = data.titulo.trim().slice(0, MAX_TITLE_CHARS);
  if (!titulo) return null;
  const entry: ImmersionEntry = {
    id: createId(),
    formato: data.formato,
    titulo,
    minutos: clampMinutes(data.minutos),
    dia: dayKey(new Date(now)),
    createdAt: now,
  };
  const s = ensureState();
  setState({ ...s, entries: [...s.entries, entry].slice(-MAX_ENTRIES) });
  registerActivity({ immersion: true });
  return entry;
}

/**
 * Salva uma palavra nos flashcards (sem duplicar no baralho) e, se ela veio de uma sessão, anota
 * na sessão. Os cards em si ficam no store de flashcards.
 */
export function saveImmersionWord(data: {
  deckName: string;
  front: string;
  back: string;
  example?: string | undefined;
  entryId?: string | undefined;
}): { added: boolean } {
  const front = data.front.trim();
  const back = data.back.trim();
  if (!front || !back) return { added: false };
  const example = data.example?.trim();
  const result = saveWordToDeck(data.deckName, {
    front,
    back,
    ...(example ? { example } : {}),
  });
  if (result.added && data.entryId) {
    const s = ensureState();
    setState({
      ...s,
      entries: s.entries.map((e) =>
        e.id === data.entryId ? { ...e, palavras: [...(e.palavras ?? []), front] } : e,
      ),
    });
  }
  return result;
}

/** Liga, desliga ou muda o horário do lembrete diário. Horário vazio ou inválido é ignorado. */
export function updateImmersionReminder(
  change: { enabled?: boolean; time?: string },
  now: number = Date.now(),
) {
  const s = ensureState();
  const valid = change.time !== undefined && /^([01]\d|2[0-3]):[0-5]\d$/.test(change.time);
  const time = valid ? change.time! : s.reminder.time;
  const enabled = change.enabled ?? s.reminder.enabled;
  const restarted = (enabled && !s.reminder.enabled) || time !== s.reminder.time;
  setState({
    ...s,
    reminder: { enabled, time, since: restarted ? now : s.reminder.since },
  });
}

/** Ajusta o plano (`null` volta à sugestão). A próxima revisão automática conta a partir daqui. */
export function setImmersionTarget(custom: ImmersionTarget | null, now: number = Date.now()) {
  setState({ ...ensureState(), plan: { custom, reviewedAt: now } });
}

/** "Manter assim": guarda o plano atual e só volta a sugerir depois de mais duas semanas. */
export function keepImmersionPlan(now: number = Date.now()) {
  const s = ensureState();
  setState({ ...s, plan: { ...s.plan, reviewedAt: now } });
}

/** Minutos por dia, de segunda a domingo, na semana de `reference`. */
export function getWeekMinutes(s: ImmersionState, reference: Date): number[] {
  return weekDayKeys(reference).map((key) =>
    s.entries.reduce((sum, e) => (e.dia === key ? sum + e.minutos : sum), 0),
  );
}

/** As sessões mais recentes primeiro. */
export function getRecentEntries(s: ImmersionState, limit: number): ImmersionEntry[] {
  return s.entries.slice(-limit).reverse();
}

/** Só as sessões dos últimos `days` dias (hoje incluído). Não apaga nada. */
export function getHistorySince(s: ImmersionState, now: Date, days: number): ImmersionState {
  const first = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1));
  return { ...s, entries: s.entries.filter((e) => e.dia >= first) };
}

/** Ligação com o Firestore (users/{uid}/data/immersion). Ver cloud-sync.ts. */
export const immersionCloudBinding: CloudBinding<ImmersionState> = {
  field: "immersion",
  empty: emptyState,
  get: ensureState,
  replace: (remote) => setState(normalize(remote)),
  subscribe,
};

export function useImmersionStore() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
