import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, ChevronLeft, Layers } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ImmersionPlanCard } from "@/components/ImmersionPlanCard";
import { SessionList } from "@/components/ImmersionSessions";
import { PremiumUpsellCard } from "@/components/premium/PremiumUi";
import { useAccess } from "@/lib/access";
import { getDeckCards, useFlashcardsStore } from "@/lib/flashcards-store";
import { IMMERSION_DECK, formatMinutes, weekDayKeys } from "@/lib/immersion";
import { getHistorySince, getRecentEntries, useImmersionStore } from "@/lib/immersion-store";
import { FEATURE_INFO, FREE_HISTORY_DAYS } from "@/lib/premium-config";
import { useStreakStore } from "@/lib/streak-store";

export const Route = createFileRoute("/sessoes")({
  head: () => ({
    meta: [
      { title: "Sessões anteriores — Hi" },
      { name: "description", content: "Tudo o que você registrou em inglês." },
      { property: "og:title", content: "Sessões anteriores — Hi" },
      { property: "og:description", content: "Tudo o que você registrou em inglês." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Sessoes,
});

const PAGE_SIZE = 30;

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div>
      <p className="font-display text-2xl">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Sessoes() {
  const immersion = useImmersionStore();
  const streak = useStreakStore();
  const flashcards = useFlashcardsStore();
  const [limit, setLimit] = useState(PAGE_SIZE);

  const now = new Date();
  // No grátis aparecem os últimos dias; o resto continua guardado.
  const full = !useAccess().isFeatureLocked("imersao");
  const history = full ? immersion : getHistorySince(immersion, now, FREE_HISTORY_DAYS);
  const hidden = immersion.entries.length - history.entries.length;
  const thisWeek = new Set(weekDayKeys(now));
  const weekEntries = immersion.entries.filter((e) => thisWeek.has(e.dia));
  const weekMinutes = weekEntries.reduce((sum, e) => sum + e.minutos, 0);
  const weekWords = weekEntries.reduce((sum, e) => sum + (e.palavras?.length ?? 0), 0);
  const total = immersion.entries.length;
  const deck = flashcards.decks.find((d) => d.name === IMMERSION_DECK);
  const deckCards = deck ? getDeckCards(flashcards, deck.id).length : 0;

  return (
    <AppShell hideTabs>
      <Link
        to="/"
        aria-label="Voltar"
        className="glass press grid h-11 w-11 place-items-center rounded-full"
      >
        <ChevronLeft className="h-5 w-5" />
      </Link>
      <h1 className="mt-4 font-display text-3xl leading-snug">Sessões anteriores</h1>

      <section className="surface mt-4 rounded-3xl p-5">
        <h2 className="inline-block rounded-full bg-mint px-3 py-1 text-xs font-medium">
          Sua base nesta semana
        </h2>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Stat value={formatMinutes(weekMinutes)} label="de imersão" />
          <Stat
            value={streak.current}
            label={streak.current === 1 ? "dia seguido" : "dias seguidos"}
          />
          <Stat value={weekWords} label={weekWords === 1 ? "palavra salva" : "palavras salvas"} />
        </div>
      </section>

      <ImmersionPlanCard />

      {deck && deckCards > 0 && (
        <Link
          to="/flashcards/$deckId"
          params={{ deckId: deck.id }}
          className="surface press mt-3 flex items-center gap-4 rounded-3xl p-4"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-peach">
            <Layers className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold leading-snug">{IMMERSION_DECK}</span>
            <span className="block text-xs text-muted-foreground">
              {deckCards} {deckCards === 1 ? "card" : "cards"} para revisar quando quiser
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      )}

      {total === 0 ? (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          Nada registrado ainda. O que você ouvir, assistir ou ler em inglês aparece aqui.
        </p>
      ) : (
        <section>
          <h2 className="mt-6 text-sm font-medium text-muted-foreground">O que você registrou</h2>
          <SessionList entries={getRecentEntries(history, limit)} now={now} canAddWord />
          {history.entries.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE_SIZE)}
              className="glass press mt-3 flex h-12 w-full items-center justify-center rounded-full text-sm font-medium"
            >
              Mostrar mais
            </button>
          )}
        </section>
      )}

      {!full && (
        <PremiumUpsellCard
          className="mt-6"
          title={FEATURE_INFO.imersao.title}
          body={
            hidden > 0
              ? `${hidden === 1 ? "1 sessão mais antiga está guardada" : `${hidden} sessões mais antigas estão guardadas`}. No grátis aparecem os últimos ${FREE_HISTORY_DAYS} dias.`
              : FEATURE_INFO.imersao.description
          }
        />
      )}

      <Link
        to="/imersao"
        className="glass-dark press mt-8 flex h-14 items-center justify-center gap-2 rounded-full font-medium"
      >
        Registrar imersão <ArrowRight className="h-4 w-4" />
      </Link>
    </AppShell>
  );
}
