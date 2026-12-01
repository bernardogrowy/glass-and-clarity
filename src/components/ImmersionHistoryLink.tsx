import { Link } from "@tanstack/react-router";
import { ArrowRight, History } from "lucide-react";
import { useImmersionStore } from "@/lib/immersion-store";

/** Atalho da Home para o histórico; aparece depois do primeiro registro. */
export function ImmersionHistoryLink() {
  const { entries } = useImmersionStore();
  if (entries.length === 0) return null;
  return (
    <Link to="/sessoes" className="surface press mt-8 flex items-center gap-4 rounded-3xl p-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-lilac">
        <History className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">Sessões anteriores</span>
        <span className="block text-xs text-muted-foreground">
          Volte ao que você já viu e fortaleça sua base
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
