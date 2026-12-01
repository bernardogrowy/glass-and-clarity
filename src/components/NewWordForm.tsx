import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { BookOpen, Check, ChevronLeft, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  MAX_SENTENCE_CHARS,
  MAX_WORD_CHARS,
  lookupWord,
  normalizeTerm,
  type DictionaryEntry,
} from "@/lib/dictionary";
import { useFlashcardsStore } from "@/lib/flashcards-store";
import { FORMATO_INFO, IMMERSION_DECK } from "@/lib/immersion";
import { saveImmersionWord, useImmersionStore } from "@/lib/immersion-store";
import { canSpeak, speak } from "@/lib/speech";

type Saved = { word: string; deckName: string; added: boolean };

function Done({ saved, onAnother }: { saved: Saved; onAnother: () => void }) {
  const deck = useFlashcardsStore().decks.find((d) => d.name === saved.deckName);
  return (
    <AppShell hideTabs>
      <div className="mt-16 text-center">
        <span className="mx-auto grid h-18 w-18 place-items-center rounded-full bg-mint">
          <Check className="h-8 w-8" strokeWidth={2.5} />
        </span>
        <h1 className="mt-5 font-display text-3xl leading-snug">
          {saved.added ? `“${saved.word}” salva` : `“${saved.word}” já estava salva`}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">Baralho {saved.deckName}</p>
      </div>
      {deck && (
        <Link
          to="/flashcards/$deckId"
          params={{ deckId: deck.id }}
          className="glass-dark press mt-10 flex h-14 items-center justify-center rounded-full font-medium"
        >
          Ver no baralho
        </Link>
      )}
      <button
        type="button"
        onClick={onAnother}
        className="glass press mt-3 flex h-12 w-full items-center justify-center rounded-full text-sm font-medium"
      >
        Adicionar outra palavra
      </button>
      <Link
        to="/"
        className="mt-2 flex h-11 items-center justify-center text-sm text-muted-foreground underline"
      >
        Voltar ao início
      </Link>
    </AppShell>
  );
}

/** Opções que o dicionário achou: a pessoa toca na que quer salvar. */
function DictionaryOptions({
  entries,
  term,
  selected,
  onSelect,
}: {
  entries: DictionaryEntry[];
  term: string;
  selected: string;
  onSelect: (translation: string) => void;
}) {
  return (
    <section aria-label="No dicionário" className="surface mt-1 space-y-4 rounded-3xl p-5">
      <p className="text-sm font-medium">Toque na tradução que quer salvar</p>
      {entries.map((entry) => (
        <div key={entry.word}>
          <h2 className="text-xs text-muted-foreground">
            {entry.word !== term && "Forma base: "}
            <strong className="font-semibold text-foreground">{entry.word}</strong>
          </h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {entry.translations.map((translation) => (
              <button
                key={translation}
                type="button"
                aria-pressed={translation === selected}
                onClick={() => onSelect(translation)}
                className={`press min-h-11 rounded-full px-4 py-2 text-sm font-medium ${
                  translation === selected ? "glass-dark" : "bg-muted"
                }`}
              >
                {translation}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/** A licença do dicionário (CC BY-SA) exige o crédito visível. */
function DictionaryCredit() {
  const link = "underline";
  return (
    <p className="mt-4 text-center text-xs text-muted-foreground">
      Dicionário:{" "}
      <a href="https://www.wikdict.com/" target="_blank" rel="noreferrer" className={link}>
        WikDict
      </a>
      , com dados do{" "}
      <a href="https://www.wiktionary.org/" target="_blank" rel="noreferrer" className={link}>
        Wiktionary
      </a>{" "}
      (
      <a
        href="https://creativecommons.org/licenses/by-sa/4.0/"
        target="_blank"
        rel="noreferrer"
        className={link}
      >
        CC BY-SA 4.0
      </a>
      ), com ajustes do Hi.
    </p>
  );
}

function WordFields({
  sessionId,
  onSaved,
}: {
  sessionId: string | undefined;
  onSaved: (saved: Saved) => void;
}) {
  const entry = useImmersionStore().entries.find((e) => e.id === sessionId);
  const { decks } = useFlashcardsStore();

  const [word, setWord] = useState("");
  const [translation, setTranslation] = useState("");
  const [sentence, setSentence] = useState("");
  const [deckName, setDeckName] = useState(IMMERSION_DECK);
  const [result, setResult] = useState<{ term: string; entries: DictionaryEntry[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");

  const term = word.trim();
  // O resultado só vale para a palavra que foi buscada: mudou a palavra, ele some.
  const current = result && result.term === normalizeTerm(term) ? result : null;
  const deckNames = [
    IMMERSION_DECK,
    ...decks.map((d) => d.name).filter((n) => n !== IMMERSION_DECK),
  ];
  const canSave = term.length > 0 && translation.trim().length > 0;

  const search = async () => {
    if (!term || loading) return;
    setLoading(true);
    setNotice("");
    try {
      const entries = await lookupWord(term);
      setResult({ term: normalizeTerm(term), entries });
      if (entries.length === 0) {
        setNotice("Não achei no dicionário. Confira a escrita ou escreva a tradução.");
      }
    } catch (error) {
      console.error("[dictionary]", error);
      setNotice("Não consegui abrir o dicionário. Confira a conexão ou escreva a tradução.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSave) return;
        const { added } = saveImmersionWord({
          deckName,
          front: term,
          back: translation,
          example: sentence.trim() || undefined,
          entryId: entry?.id,
        });
        onSaved({ word: term, deckName, added });
      }}
    >
      {entry && (
        <p className="mt-1 text-sm text-muted-foreground">
          {FORMATO_INFO[entry.formato].label} · {entry.titulo}
        </p>
      )}

      <div className="surface mt-4 rounded-3xl px-5 py-3">
        <label htmlFor="palavra" className="block text-xs text-muted-foreground">
          Palavra ou expressão em inglês
        </label>
        <div className="flex items-center gap-2">
          <input
            id="palavra"
            value={word}
            onChange={(e) => {
              setWord(e.target.value);
              setNotice("");
              // A tradução escolhida pertence à palavra antiga.
              if (result) {
                setResult(null);
                setTranslation("");
              }
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || translation.trim()) return;
              e.preventDefault();
              void search();
            }}
            maxLength={MAX_WORD_CHARS}
            autoCapitalize="none"
            enterKeyHint="search"
            placeholder="O que você ouviu ou leu"
            className="h-11 min-w-0 flex-1 bg-transparent font-display text-2xl outline-none placeholder:text-base placeholder:text-muted-foreground"
          />
          {term && canSpeak() && (
            <button
              type="button"
              aria-label="Ouvir a palavra"
              onClick={() => speak(term)}
              className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted"
            >
              <Volume2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        disabled={!term || loading}
        onClick={() => void search()}
        className="glass press mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-medium disabled:opacity-50"
      >
        <BookOpen className="h-4 w-4" />
        {loading ? "Procurando..." : "Traduzir"}
      </button>
      <p aria-live="polite" className="mt-2 text-center text-xs text-muted-foreground">
        {notice}
      </p>

      {current && current.entries.length > 0 && (
        <DictionaryOptions
          entries={current.entries}
          term={current.term}
          selected={translation}
          onSelect={setTranslation}
        />
      )}

      <div className="surface mt-3 rounded-3xl px-5 py-3">
        <label htmlFor="traducao" className="block text-xs text-muted-foreground">
          Tradução (você pode editar)
        </label>
        <input
          id="traducao"
          value={translation}
          onChange={(e) => setTranslation(e.target.value)}
          maxLength={MAX_SENTENCE_CHARS}
          placeholder="Em português"
          className="h-11 w-full bg-transparent text-lg font-semibold outline-none placeholder:text-base placeholder:font-normal placeholder:text-muted-foreground"
        />
      </div>

      <div className="surface mt-3 rounded-3xl px-5 py-3">
        <label htmlFor="frase" className="block text-xs text-muted-foreground">
          Frase em que apareceu (opcional)
        </label>
        <input
          id="frase"
          value={sentence}
          onChange={(e) => setSentence(e.target.value)}
          maxLength={MAX_SENTENCE_CHARS}
          placeholder="Fica no card como exemplo"
          className="h-11 w-full bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </div>

      <p id="baralho-label" className="mt-5 text-sm font-medium text-muted-foreground">
        Salvar no baralho
      </p>
      <div role="group" aria-labelledby="baralho-label" className="mt-3 flex flex-wrap gap-2">
        {deckNames.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === deckName}
            onClick={() => setDeckName(name)}
            className={`press min-h-11 rounded-full px-4 text-sm font-medium ${
              name === deckName ? "glass-dark" : "glass text-muted-foreground"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <button
        type="submit"
        disabled={!canSave}
        className="glass-dark press mt-6 flex h-14 w-full items-center justify-center rounded-full font-medium disabled:opacity-50"
      >
        Salvar nos flashcards
      </button>
      <DictionaryCredit />
    </form>
  );
}

/** Palavra nova vinda da imersão: tradução (do dicionário ou escrita), áudio e flashcard. */
export function NewWordForm({ sessionId }: { sessionId?: string | undefined }) {
  const [saved, setSaved] = useState<Saved | null>(null);

  if (saved) return <Done saved={saved} onAnother={() => setSaved(null)} />;

  return (
    <AppShell hideTabs>
      <Link
        to="/sessoes"
        aria-label="Voltar"
        className="glass press grid h-11 w-11 place-items-center rounded-full"
      >
        <ChevronLeft className="h-5 w-5" />
      </Link>
      <h1 className="mt-4 font-display text-3xl leading-snug">Palavra nova</h1>
      <WordFields sessionId={sessionId} onSaved={setSaved} />
    </AppShell>
  );
}
