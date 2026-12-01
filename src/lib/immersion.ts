import {
  ASSUNTO_LABELS,
  FORMATO_LIST,
  type Assunto,
  type FormatoImersao,
} from "./onboarding-store";
import { dayKey } from "./streak-store";

/**
 * Textos e contas do registro diário de imersão. O que aparece na tela sai das respostas do
 * questionário inicial: os formatos que a pessoa gosta e os assuntos de interesse.
 */
export const FORMATO_INFO: Record<
  FormatoImersao,
  { label: string; noun: string; question: string; placeholder: string }
> = {
  serie: {
    label: "Série ou filme",
    noun: "série",
    question: "Qual série ou filme você assistiu?",
    placeholder: "Nome da série ou do filme",
  },
  podcast: {
    label: "Podcast",
    noun: "podcast",
    question: "Qual podcast você ouviu?",
    placeholder: "Nome do podcast ou do episódio",
  },
  video: {
    label: "Vídeo",
    noun: "vídeo",
    question: "Qual vídeo você assistiu?",
    placeholder: "Nome do vídeo ou do canal",
  },
  musica: {
    label: "Música",
    noun: "música",
    question: "Qual música ou artista você ouviu?",
    placeholder: "Música, artista ou playlist",
  },
  leitura: {
    label: "Leitura",
    noun: "leitura",
    question: "O que você leu?",
    placeholder: "Livro, artigo ou quadrinho",
  },
};

/** Baralho onde entram, por padrão, as palavras vindas da imersão. */
export const IMMERSION_DECK = "Da minha imersão";

/** Formatos cujo exemplo pode citar um assunto de interesse ("um podcast sobre esportes"). */
const TOPIC_PLACEHOLDER: Partial<Record<FormatoImersao, string>> = {
  podcast: "um podcast",
  video: "um vídeo",
  leitura: "um artigo",
};

/** Assuntos que não completam bem a frase "sobre ...". */
const VAGUE_TOPICS: readonly Assunto[] = ["musica", "filmes", "outro"];

export function placeholderFor(formato: FormatoImersao, assuntos: readonly Assunto[]): string {
  const lead = TOPIC_PLACEHOLDER[formato];
  const topic = assuntos.find((a) => !VAGUE_TOPICS.includes(a));
  if (!lead || !topic) return FORMATO_INFO[formato].placeholder;
  return `Ex.: ${lead} sobre ${ASSUNTO_LABELS[topic].toLowerCase()}`;
}

/** Separa o que a pessoa gosta (aparece de cara) do resto (atrás de "Outro formato"). */
export function splitFormats(preferred: readonly FormatoImersao[]): {
  main: FormatoImersao[];
  others: FormatoImersao[];
} {
  const main = FORMATO_LIST.filter((f) => preferred.includes(f));
  if (main.length === 0) return { main: [...FORMATO_LIST], others: [] };
  return { main, others: FORMATO_LIST.filter((f) => !preferred.includes(f)) };
}

/** Sugestão para quem ainda não respondeu a pergunta de formatos. */
export function suggestFormats(assuntos: readonly Assunto[]): FormatoImersao[] {
  const out: FormatoImersao[] = [];
  if (assuntos.includes("filmes")) out.push("serie");
  if (assuntos.includes("musica")) out.push("musica");
  return out;
}

/** Pergunta do card da Home. Com muitos formatos, a lista ficaria longa: usa a pergunta geral. */
export function checkQuestion(preferred: readonly FormatoImersao[]): string {
  const nouns = FORMATO_LIST.filter((f) => preferred.includes(f)).map((f) => FORMATO_INFO[f].noun);
  if (nouns.length === 0 || nouns.length > 3) return "O que você consumiu em inglês hoje?";
  const last = nouns.pop()!;
  const list = nouns.length > 0 ? `${nouns.join(", ")} ou ${last}` : last;
  return `Teve ${list} em inglês hoje?`;
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}h${rest > 0 ? String(rest).padStart(2, "0") : ""}`;
}

/** Os 7 dias (segunda a domingo) da semana de `reference`. */
export function weekDayKeys(reference: Date): string[] {
  const day = reference.getDay();
  const monday = new Date(reference);
  monday.setDate(reference.getDate() + (day === 0 ? -6 : 1 - day));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return dayKey(d);
  });
}

/** "hoje", "ontem", o dia da semana (até 6 dias atrás) ou a data. */
export function relativeDay(dia: string, reference: Date): string {
  const [y = 0, m = 1, d = 1] = dia.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000);
  if (diff === 0) return "hoje";
  if (diff === 1) return "ontem";
  if (diff > 1 && diff < 7) return date.toLocaleDateString("pt-BR", { weekday: "long" });
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
