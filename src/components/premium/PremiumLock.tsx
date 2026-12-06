import { Link } from "@tanstack/react-router";
import { Crown } from "lucide-react";
import { premiumButtonClass } from "@/components/premium/button-class";
import { BottomSheet } from "@/components/trail/BottomSheet";

const dismissClass =
  "press mt-2 flex min-h-11 w-full items-center justify-center text-sm font-medium text-muted-foreground";

/** O miolo do aviso de conteúdo Premium, igual na folha da trilha e nas telas bloqueadas. */
function LockContent({ title, description }: { title: string; description: string }) {
  return (
    <div className="text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gold">
        <Crown aria-hidden="true" className="h-7 w-7" />
      </span>
      <p className="mt-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        Conteúdo Premium
      </p>
      <h2 className="mt-1 text-balance font-display text-3xl leading-tight">{title}</h2>
      <p className="mb-6 mt-2 text-muted-foreground">{description}</p>
      <Link to="/premium" className={premiumButtonClass}>
        Ver planos
      </Link>
    </div>
  );
}

/** Folha que sobe quando alguém toca em algo Premium. */
export function PremiumSheet({
  open,
  onOpenChange,
  title,
  description,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
}) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <div className="px-6 pb-6 pt-5">
        <LockContent title={title} description={description} />
        <button type="button" onClick={() => onOpenChange(false)} className={dismissClass}>
          Agora não
        </button>
      </div>
    </BottomSheet>
  );
}

/** Tela mostrada no lugar de uma rota Premium. */
export function PremiumLockedScreen({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-8">
      <div className="surface rounded-3xl p-6">
        <LockContent title={title} description={description} />
        <Link to="/" className={dismissClass}>
          Agora não
        </Link>
      </div>
    </main>
  );
}
