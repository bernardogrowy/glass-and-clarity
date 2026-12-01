import NumberFlow from "@number-flow/react";
import confetti from "canvas-confetti";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Star } from "lucide-react";
import { useId, useRef } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

/** Tons pastéis do Hi (menta, céu, lilás e pêssego); o confete só aceita hexadecimal. */
const CONFETTI_COLORS = ["#b4f0d4", "#b5dcf7", "#d9cbf5", "#fbcfb0"];

export interface PricingPlan {
  name: string;
  /** Valor no modo mensal. */
  price: number;
  /** Valor no modo anual (o total cobrado no ano). */
  yearlyPrice: number;
  period: string;
  yearlyPeriod: string;
  /** Linha pequena abaixo do preço. */
  note: string;
  yearlyNote: string;
  features: string[];
  description: string;
  buttonText: string;
  onSelect: () => void;
  disabled?: boolean;
  isPopular: boolean;
}

interface PricingProps {
  plans: PricingPlan[];
  title: string;
  description: string;
  isMonthly: boolean;
  onMonthlyChange: (isMonthly: boolean) => void;
  /** Ex.: "economize 16%", ao lado de "Cobrança anual". */
  savingsLabel?: string;
  /** Selo do plano em destaque. */
  popularLabel?: string;
  currency?: string;
  locale?: string;
}

export function Pricing({
  plans,
  title,
  description,
  isMonthly,
  onMonthlyChange,
  savingsLabel,
  popularLabel = "Recomendado",
  currency = "BRL",
  locale = "pt-BR",
}: PricingProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const reducedMotion = useReducedMotion();
  const switchId = useId();
  const switchRef = useRef<HTMLButtonElement>(null);
  // O leque em 3D do desenho original só faz sentido com três planos.
  const fan = plans.length === 3;

  const handleToggle = (annual: boolean) => {
    onMonthlyChange(!annual);
    if (!annual || !switchRef.current) return;
    const rect = switchRef.current.getBoundingClientRect();
    void confetti({
      particleCount: 50,
      spread: 60,
      origin: {
        x: (rect.left + rect.width / 2) / window.innerWidth,
        y: (rect.top + rect.height / 2) / window.innerHeight,
      },
      colors: CONFETTI_COLORS,
      ticks: 200,
      gravity: 1.2,
      decay: 0.94,
      startVelocity: 30,
      shapes: ["circle"],
      disableForReducedMotion: true,
    });
  };

  return (
    <div className="w-full">
      <div className="space-y-2 text-center">
        <h1 className="text-balance font-display text-4xl leading-tight">{title}</h1>
        <p className="whitespace-pre-line text-muted-foreground">{description}</p>
      </div>

      <div className="mt-6 flex items-center justify-center gap-3">
        <Switch id={switchId} ref={switchRef} checked={!isMonthly} onCheckedChange={handleToggle} />
        <Label htmlFor={switchId} className="cursor-pointer py-3 text-sm font-semibold">
          Cobrança anual {savingsLabel && <span className="text-teal-800">({savingsLabel})</span>}
        </Label>
      </div>

      <div
        className={cn(
          "mt-6 grid grid-cols-1 items-start gap-5",
          fan ? "md:grid-cols-3" : "md:grid-cols-2",
        )}
      >
        {plans.map((plan, index) => {
          const price = isMonthly ? plan.price : plan.yearlyPrice;
          const side = fan && index !== 1;
          return (
            <motion.section
              key={plan.name}
              aria-label={`Plano ${plan.name}`}
              initial={reducedMotion ? false : { y: 50, opacity: 0 }}
              whileInView={{
                opacity: 1,
                y: isDesktop && plan.isPopular ? -12 : 0,
                x: isDesktop && side ? (index === 0 ? 30 : -30) : 0,
                scale: isDesktop && side ? 0.94 : 1,
              }}
              viewport={{ once: true }}
              transition={{
                type: "spring",
                stiffness: 100,
                damping: 30,
                delay: 0.1 + index * 0.1,
                opacity: { duration: 0.5 },
              }}
              className={cn(
                "surface relative flex flex-col rounded-3xl border-2 p-6 text-center",
                // No celular o plano em destaque vem primeiro.
                plan.isPopular
                  ? "order-first border-gold-strong md:order-none"
                  : "border-transparent",
                plan.isPopular ? "z-10" : "z-0",
              )}
            >
              {plan.isPopular && (
                <div className="absolute right-0 top-0 flex items-center gap-1 rounded-bl-2xl rounded-tr-[calc(var(--radius)+10px)] bg-gold px-3 py-1 text-foreground">
                  <Star aria-hidden="true" className="h-3.5 w-3.5 fill-current" />
                  <span className="text-xs font-semibold">{popularLabel}</span>
                </div>
              )}

              <h2 className="mt-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {plan.name}
              </h2>
              <div className="mt-4 flex flex-wrap items-baseline justify-center gap-x-2">
                <NumberFlow
                  value={price}
                  locales={locale}
                  format={{
                    style: "currency",
                    currency,
                    // Sem centavos quando o valor é redondo ("R$ 0").
                    minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
                  }}
                  transformTiming={{ duration: 500, easing: "ease-out" }}
                  willChange
                  className="font-display text-5xl tabular-nums"
                />
                {(isMonthly ? plan.period : plan.yearlyPeriod) && (
                  <span className="text-sm font-medium text-muted-foreground">
                    {isMonthly ? plan.period : plan.yearlyPeriod}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {isMonthly ? plan.note : plan.yearlyNote}
              </p>

              <ul className="mt-5 flex flex-col gap-2.5 text-left text-[15px]">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full",
                        plan.isPopular ? "bg-gold" : "bg-mint",
                      )}
                    >
                      <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {feature}
                  </li>
                ))}
              </ul>

              <hr className="my-5 w-full" />

              <button
                type="button"
                onClick={plan.onSelect}
                disabled={plan.disabled}
                className={cn(
                  "press flex h-14 w-full items-center justify-center rounded-full font-medium disabled:opacity-50",
                  plan.isPopular ? "glass-dark" : "glass border border-border",
                )}
              >
                {plan.buttonText}
              </button>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">{plan.description}</p>
            </motion.section>
          );
        })}
      </div>
    </div>
  );
}
