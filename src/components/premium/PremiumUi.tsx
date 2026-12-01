import { Link } from "@tanstack/react-router";
import { Crown } from "lucide-react";
import { premiumButtonClass } from "@/components/premium/button-class";
import { cn } from "@/lib/utils";

export function PremiumBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-gold px-3 py-1 font-sans text-xs font-medium text-foreground",
        className,
      )}
    >
      <Crown aria-hidden="true" className="h-3 w-3" />
      Premium
    </span>
  );
}

/** O cartão que oferece o Premium sem bloquear o resto da tela. */
export function PremiumUpsellCard({
  title,
  body,
  className,
}: {
  title: string;
  body: string;
  className?: string;
}) {
  return (
    <section aria-label="Hi Premium" className={cn("surface rounded-3xl p-5", className)}>
      <PremiumBadge />
      <h2 className="mt-3 font-display text-xl leading-snug">{title}</h2>
      <p className="mt-1 text-sm leading-snug text-muted-foreground">{body}</p>
      <Link to="/premium" className={cn(premiumButtonClass, "mt-4")}>
        Ver planos
      </Link>
    </section>
  );
}
