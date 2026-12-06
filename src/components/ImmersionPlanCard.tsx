import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useAccess } from "@/lib/access";
import { formatMinutes } from "@/lib/immersion";
import {
  MAX_SESSIONS,
  MAX_SESSION_MINUTES,
  MIN_SESSION_MINUTES,
  PLAN_DAYS_PER_WEEK,
  describeTarget,
  useImmersionPlan,
  weeklyGoal,
} from "@/lib/immersion-plan";
import { keepImmersionPlan, setImmersionTarget } from "@/lib/immersion-store";

function Stepper({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const button = "grid h-11 w-11 place-items-center rounded-full press disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <span className="flex-1 text-sm font-medium">{label}</span>
      <button
        type="button"
        aria-label={`Diminuir ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - step))}
        className={`bg-muted ${button}`}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span aria-live="polite" className="min-w-10 text-center font-display text-2xl">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Aumentar ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
        className={`glass-dark ${button}`}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** O plano de imersão: o porquê, o ajuste manual e a oferta de aumentar ou diminuir. */
export function ImmersionPlanCard() {
  const { plan, offer } = useImmersionPlan();
  const [editing, setEditing] = useState(false);
  const target = { sessions: plan.sessions, minutes: plan.minutes };
  const locked = useAccess().isFeatureLocked("imersao");

  if (locked) return null;

  return (
    <section className="surface mt-6 rounded-3xl p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="rounded-full bg-butter px-3 py-1 text-xs font-medium">
          Seu plano de imersão
        </h2>
        <button
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing((open) => !open)}
          className="press min-h-11 text-sm font-medium"
        >
          {editing ? "Pronto" : "Ajustar"}
        </button>
      </div>
      <p className="font-display text-xl leading-snug">{describeTarget(target)}</p>
      <p className="mt-1 text-sm font-medium">
        Meta da semana: {formatMinutes(weeklyGoal(target))}, em {PLAN_DAYS_PER_WEEK} dias
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{plan.reason}</p>

      {editing && (
        <div className="mt-4 space-y-3">
          <Stepper
            label="Imersões por dia"
            value={plan.sessions}
            min={1}
            max={MAX_SESSIONS}
            step={1}
            onChange={(sessions) => setImmersionTarget({ ...target, sessions })}
          />
          <Stepper
            label="Minutos cada"
            value={plan.minutes}
            min={MIN_SESSION_MINUTES}
            max={MAX_SESSION_MINUTES}
            step={MIN_SESSION_MINUTES}
            onChange={(minutes) => setImmersionTarget({ ...target, minutes })}
          />
          {plan.custom && (
            <button
              type="button"
              onClick={() => setImmersionTarget(null)}
              className="flex h-11 w-full items-center justify-center text-sm text-muted-foreground underline"
            >
              Voltar à sugestão do Hi
            </button>
          )}
        </div>
      )}

      {offer && !editing && (
        <div className="mt-4 rounded-2xl bg-muted p-4">
          <p className="text-sm">
            {offer.direction === "aumentar"
              ? "Você cumpriu a meta nas últimas 2 semanas. Quer aumentar para "
              : "As últimas 2 semanas foram corridas. Quer um plano mais leve, de "}
            {describeTarget(offer.next)}?
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setImmersionTarget(offer.next)}
              className="glass-dark press h-11 flex-1 rounded-full text-sm font-medium"
            >
              {offer.direction === "aumentar" ? "Aumentar" : "Diminuir"}
            </button>
            <button
              type="button"
              onClick={() => keepImmersionPlan()}
              className="glass press h-11 flex-1 rounded-full text-sm font-medium"
            >
              Manter assim
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
