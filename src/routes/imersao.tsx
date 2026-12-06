import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check, ChevronLeft, Flame, Minus, Plus } from "lucide-react";
import { ActivityWeek } from "@/components/ActivityWeek";
import { AppShell } from "@/components/AppShell";
import { ImmersionReminderCard } from "@/components/ImmersionReminderCard";
import { FormatBadge, SessionList } from "@/components/ImmersionSessions";
import {
  FORMATO_INFO,
  formatMinutes,
  placeholderFor,
  splitFormats,
  suggestFormats,
} from "@/lib/immersion";
import { useImmersionPlan, weeklyGoal } from "@/lib/immersion-plan";
import {
  MAX_MINUTES,
  MAX_TITLE_CHARS,
  MINUTES_STEP,
  MIN_MINUTES,
  clampMinutes,
  getRecentEntries,
  getWeekMinutes,
  registerImmersion,
  useImmersionStore,
  type ImmersionEntry,
} from "@/lib/immersion-store";
import {
  FORMATO_LABELS,
  FORMATO_LIST,
  saveFormatos,
  useOnboardingStore,
  type FormatoImersao,
} from "@/lib/onboarding-store";
import { getActiveDates, useStreakStore } from "@/lib/streak-store";

export const Route = createFileRoute("/imersao")({
  head: () => ({
    meta: [
      { title: "Registrar imersão — Hi" },
      {
        name: "description",
        content: "Registre o inglês que fez parte do seu dia e fortaleça sua base.",
      },
      { property: "og:title", content: "Registrar imersão — Hi" },
      {
        property: "og:description",
        content: "Registre o inglês que fez parte do seu dia e fortaleça sua base.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Imersao,
});

const WEEK_LABELS = ["S", "T", "Q", "Q", "S", "S", "D"];
const WEEK_NAMES = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

function Header() {
  return (
    <>
      <Link
        to="/"
        aria-label="Voltar"
        className="glass press grid h-11 w-11 place-items-center rounded-full"
      >
        <ChevronLeft className="h-5 w-5" />
      </Link>
      <h1 className="mt-4 font-display text-3xl leading-snug">Registrar imersão</h1>
    </>
  );
}

/** Para quem concluiu o questionário antes de a pergunta de formatos existir. */
function FormatsQuestion({ suggested }: { suggested: FormatoImersao[] }) {
  const [selected, setSelected] = useState<FormatoImersao[]>(suggested);
  return (
    <section className="surface mt-6 rounded-3xl p-6">
      <h2 className="font-display text-2xl leading-snug">
        O que você gosta de assistir, ouvir ou ler?
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Pode escolher mais de uma opção. É o que vai aparecer no seu registro diário.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        {FORMATO_LIST.map((f) => {
          const active = selected.includes(f);
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() =>
                setSelected((list) => (active ? list.filter((v) => v !== f) : [...list, f]))
              }
              className={`press rounded-full px-4 py-2 text-sm font-medium ${
                active ? "glass-dark" : "bg-muted text-foreground"
              }`}
            >
              {FORMATO_LABELS[f]}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={selected.length === 0}
        onClick={() => saveFormatos(selected)}
        className="glass-dark press mt-6 flex h-14 w-full items-center justify-center rounded-full font-medium disabled:opacity-50"
      >
        Salvar e continuar
      </button>
    </section>
  );
}

function RegisterForm({ onDone }: { onDone: (entry: ImmersionEntry) => void }) {
  const { answers } = useOnboardingStore();
  const immersion = useImmersionStore();
  const { main, others } = splitFormats(answers.formatos);

  const [showOthers, setShowOthers] = useState(false);
  const [chosen, setChosen] = useState<FormatoImersao | null>(null);
  const [titulo, setTitulo] = useState("");
  const { plan } = useImmersionPlan();
  const [minutos, setMinutos] = useState(() => clampMinutes(plan.minutes));

  const formato = chosen ?? main[0]!;
  const visible = showOthers ? [...main, ...others] : main;
  const now = new Date();
  const todayIndex = (now.getDay() + 6) % 7;
  // A semana já mostra o registro que está sendo preenchido.
  const week = getWeekMinutes(immersion, now).map((m, i) => (i === todayIndex ? m + minutos : m));
  const total = week.reduce((sum, m) => sum + m, 0);
  const goal = weeklyGoal(plan);
  const tallest = Math.max(...week, 1);
  const recent = getRecentEntries(immersion, 3);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const entry = registerImmersion({ formato, titulo, minutos });
        if (entry) onDone(entry);
      }}
    >
      <p id="formato-label" className="mt-4 text-sm font-medium text-muted-foreground">
        O que você consumiu?
      </p>
      <div role="group" aria-labelledby="formato-label" className="mt-3 flex flex-wrap gap-2">
        {visible.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === formato}
            onClick={() => {
              setChosen(f);
              setTitulo("");
            }}
            className={`press flex h-12 items-center gap-2 rounded-full pl-1.5 pr-4 text-sm font-medium ${
              f === formato ? "glass-dark" : "surface"
            }`}
          >
            <FormatBadge formato={f} size="h-9 w-9" />
            {FORMATO_INFO[f].label}
          </button>
        ))}
        {!showOthers && others.length > 0 && (
          <button
            type="button"
            onClick={() => setShowOthers(true)}
            className="glass press flex h-12 items-center gap-2 rounded-full px-4 text-sm font-medium text-muted-foreground"
          >
            <Plus className="h-4 w-4" />
            Outro formato
          </button>
        )}
      </div>

      <div className="surface mt-4 rounded-3xl px-5 py-3">
        <label htmlFor="imersao-titulo" className="block text-xs text-muted-foreground">
          {FORMATO_INFO[formato].question}
        </label>
        <input
          id="imersao-titulo"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={MAX_TITLE_CHARS}
          placeholder={placeholderFor(formato, answers.assuntos)}
          className="h-11 w-full bg-transparent font-display text-xl outline-none placeholder:text-base placeholder:text-muted-foreground"
        />
      </div>

      {/* Em telas estreitas os controles descem para a linha de baixo, sem apertar o texto. */}
      <div className="surface mt-3 flex flex-wrap items-center gap-x-2 gap-y-3 rounded-3xl py-4 pl-5 pr-4">
        <div className="min-w-28 flex-1">
          <p className="whitespace-nowrap font-semibold">Quanto tempo?</p>
          <p className="text-xs text-muted-foreground">Só o que foi em inglês</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            aria-label="Menos 5 minutos"
            disabled={minutos <= MIN_MINUTES}
            onClick={() => setMinutos((m) => clampMinutes(m - MINUTES_STEP))}
            className="press grid h-11 w-11 place-items-center rounded-full bg-muted disabled:opacity-40"
          >
            <Minus className="h-4 w-4" />
          </button>
          <p aria-live="polite" className="min-w-20 whitespace-nowrap text-center">
            <span className="font-display text-3xl">{minutos}</span>{" "}
            <span className="text-xs text-muted-foreground">min</span>
          </p>
          <button
            type="button"
            aria-label="Mais 5 minutos"
            disabled={minutos >= MAX_MINUTES}
            onClick={() => setMinutos((m) => clampMinutes(m + MINUTES_STEP))}
            className="glass-dark press grid h-11 w-11 place-items-center rounded-full disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <section className="surface mt-3 rounded-3xl p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg">Esta semana</h2>
          <span className="rounded-full bg-mint px-3 py-1 text-xs font-medium">
            {formatMinutes(total)} · meta {formatMinutes(goal)}
          </span>
        </div>
        <div className="mt-4 flex h-28 gap-2.5">
          {week.map((m, i) => (
            <div
              key={WEEK_NAMES[i]}
              role="img"
              aria-label={`${WEEK_NAMES[i]}: ${formatMinutes(m)}`}
              className={`flex flex-1 flex-col items-center justify-end gap-2 text-[11px] ${
                i === todayIndex ? "font-semibold" : "text-muted-foreground"
              }`}
            >
              <span
                className={`w-full rounded-full ${
                  m === 0 ? "bg-foreground/10" : i === todayIndex ? "bg-accent" : "bg-mint"
                }`}
                style={{ height: m === 0 ? 6 : Math.max(10, Math.round((m / tallest) * 84)) }}
              />
              {WEEK_LABELS[i]}
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">O total já inclui este registro.</p>
      </section>

      {recent.length > 0 && (
        <section>
          <div className="mt-4 flex items-center justify-between">
            <h2 className="text-sm font-medium text-muted-foreground">Sessões anteriores</h2>
            <Link to="/sessoes" className="flex h-11 items-center text-sm font-medium">
              Ver todas
            </Link>
          </div>
          <SessionList entries={recent} now={now} />
        </section>
      )}

      <button
        type="submit"
        disabled={!titulo.trim()}
        className="glass-dark press mt-6 flex h-14 w-full items-center justify-center rounded-full font-medium disabled:opacity-50"
      >
        Registrar imersão
      </button>
      {!titulo.trim() && (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Conte o que foi para registrar.
        </p>
      )}
    </form>
  );
}

function Done({ entry, onAnother }: { entry: ImmersionEntry; onAnother: () => void }) {
  const streak = useStreakStore();
  const immersion = useImmersionStore();
  const { plan } = useImmersionPlan();
  const total = getWeekMinutes(immersion, new Date()).reduce((sum, m) => sum + m, 0);
  const todayCount = immersion.entries.filter((e) => e.dia === entry.dia).length;
  // Oferece o lembrete a quem ainda não ligou; o card continua na tela depois de ligado.
  const [offerReminder] = useState(() => !immersion.reminder.enabled);

  return (
    <AppShell hideTabs>
      <div className="mt-10 text-center">
        <span className="mx-auto grid h-18 w-18 place-items-center rounded-full bg-mint">
          <Check className="h-8 w-8" strokeWidth={2.5} />
        </span>
        <h1 className="mt-5 text-balance font-display text-3xl leading-snug">
          Mais um passo na sua base
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {FORMATO_INFO[entry.formato].label} · {entry.titulo} · {formatMinutes(entry.minutos)}
        </p>
      </div>

      <div className="surface mt-8 rounded-3xl p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 font-display text-lg">
            <Flame className="h-5 w-5" />
            {streak.current} {streak.current === 1 ? "dia seguido" : "dias seguidos"}
          </p>
          <span className="rounded-full bg-mint px-3 py-1 text-xs font-medium">
            {formatMinutes(total)} de {formatMinutes(weeklyGoal(plan))}
          </span>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {todayCount >= plan.sessions
            ? "Plano de hoje cumprido."
            : `${todayCount} de ${plan.sessions} imersões hoje. Seu dia já está marcado.`}
        </p>
      </div>

      <section className="surface mt-3 rounded-3xl p-5">
        <span className="rounded-full bg-butter px-3 py-1 text-xs font-medium">
          Fortaleça sua base
        </span>
        <h2 className="mt-4 text-balance font-display text-2xl leading-snug">
          Aprendeu alguma palavra nova?
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Veja a tradução e salve nos seus flashcards.
        </p>
        <Link
          to="/palavra"
          search={{ sessao: entry.id }}
          className="glass-dark press mt-4 flex h-14 items-center justify-center gap-2 rounded-full font-medium"
        >
          <Plus className="h-4 w-4" />
          Adicionar palavra
        </Link>
      </section>

      <ActivityWeek practicedDates={getActiveDates(streak)} />

      {offerReminder && <ImmersionReminderCard />}

      <Link
        to="/"
        className="glass press mt-8 flex h-12 items-center justify-center rounded-full text-sm font-medium"
      >
        Voltar ao início
      </Link>
      <Link
        to="/sessoes"
        className="glass press mt-3 flex h-12 items-center justify-center rounded-full text-sm font-medium"
      >
        Ver minhas sessões
      </Link>
      <button
        type="button"
        onClick={onAnother}
        className="mt-2 flex h-11 w-full items-center justify-center text-sm text-muted-foreground underline"
      >
        Registrar outra
      </button>
    </AppShell>
  );
}

function Imersao() {
  const onboarding = useOnboardingStore();
  const [done, setDone] = useState<ImmersionEntry | null>(null);
  const needsFormats = onboarding.completed && onboarding.answers.formatos.length === 0;

  if (done) return <Done entry={done} onAnother={() => setDone(null)} />;

  return (
    <AppShell hideTabs>
      <Header />
      {needsFormats ? (
        <FormatsQuestion suggested={suggestFormats(onboarding.answers.assuntos)} />
      ) : (
        <RegisterForm onDone={setDone} />
      )}
    </AppShell>
  );
}
