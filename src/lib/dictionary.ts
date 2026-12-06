/**
 * Dicionário inglês → português do app (WikDict, em public/dictionary/). Sem IA: cada busca baixa
 * só o arquivo da letra inicial, e o que é digitado não sai do aparelho.
 */
import { OVERRIDES } from "./dictionary-overrides";
import { baseForms } from "./word-forms";

export const MAX_WORD_CHARS = 60;
export const MAX_SENTENCE_CHARS = 200;

export type DictionaryEntry = { word: string; translations: string[] };
type Shard = Record<string, string[]>;

const shards = new Map<string, Promise<Shard>>();

function loadShard(letter: string): Promise<Shard> {
  let shard = shards.get(letter);
  if (!shard) {
    shard = fetch(`${import.meta.env.BASE_URL}dictionary/${letter}.json`).then((response) => {
      if (!response.ok) throw new Error(`Dicionário indisponível (${response.status})`);
      return response.json() as Promise<Shard>;
    });
    // Falhou (sem conexão): a próxima busca tenta de novo.
    shard.catch(() => shards.delete(letter));
    shards.set(letter, shard);
  }
  return shard;
}

/** Minúsculas, apóstrofo simples, um espaço entre palavras e sem pontuação nas pontas. */
export function normalizeTerm(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

async function find(word: string): Promise<DictionaryEntry | null> {
  // `hasOwn` porque "constructor" também é uma palavra em inglês.
  if (Object.hasOwn(OVERRIDES, word)) return { word, translations: OVERRIDES[word]! };
  const shard = await loadShard(/^[a-z]/.test(word) ? word[0]! : "_");
  return Object.hasOwn(shard, word) ? { word, translations: shard[word]! } : null;
}

/**
 * A palavra como foi escrita e, se houver, a forma base dela. Lista vazia quando não encontra;
 * lança erro se o dicionário não puder ser carregado.
 */
export async function lookupWord(text: string): Promise<DictionaryEntry[]> {
  let term = normalizeTerm(text);
  if (!term) return [];
  let exact = await find(term);
  // "to give up" é procurado como "give up".
  if (!exact && term.startsWith("to ")) {
    term = term.slice(3);
    exact = await find(term);
  }
  const entries = exact ? [exact] : [];
  for (const candidate of baseForms(term, exact !== null)) {
    const base = await find(candidate);
    if (base) return [...entries, base];
  }
  return entries;
}
