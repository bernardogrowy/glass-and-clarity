import { Link } from "@tanstack/react-router";
import { BookOpen, Music, Plus, Podcast, SquarePlay, Tv, type LucideIcon } from "lucide-react";
import { FORMATO_INFO, formatMinutes, relativeDay } from "@/lib/immersion";
import type { ImmersionEntry } from "@/lib/immersion-store";
import type { FormatoImersao } from "@/lib/onboarding-store";

const FORMAT_STYLE: Record<FormatoImersao, { icon: LucideIcon; tone: string }> = {
  serie: { icon: Tv, tone: "bg-lilac" },
  podcast: { icon: Podcast, tone: "bg-peach" },
  video: { icon: SquarePlay, tone: "bg-sky" },
  musica: { icon: Music, tone: "bg-mint" },
  leitura: { icon: BookOpen, tone: "bg-butter" },
};

export function FormatBadge({
  formato,
  size = "h-10 w-10",
}: {
  formato: FormatoImersao;
  size?: string;
}) {
  const { icon: Icon, tone } = FORMAT_STYLE[formato];
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full text-foreground ${size} ${tone}`}
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

function savedWordsText(count: number) {
  if (count === 0) return "";
  return ` · ${count} ${count === 1 ? "palavra salva" : "palavras salvas"}`;
}

/** Lista de sessões de imersão: o que foi, quando e por quanto tempo (sem nota nem pontos). */
export function SessionList({
  entries,
  now,
  canAddWord = false,
}: {
  entries: ImmersionEntry[];
  now: Date;
  /** Mostra em cada sessão o atalho para salvar uma palavra dela. */
  canAddWord?: boolean;
}) {
  return (
    <ul className="mt-3 space-y-2">
      {entries.map((e) => (
        <li key={e.id} className="surface flex items-center gap-3 rounded-3xl p-3.5">
          <FormatBadge formato={e.formato} />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 break-words text-sm font-semibold leading-snug">
              {FORMATO_INFO[e.formato].label} · {e.titulo}
            </p>
            <p className="text-xs text-muted-foreground">
              {relativeDay(e.dia, now)} · {formatMinutes(e.minutos)}
              {savedWordsText(e.palavras?.length ?? 0)}
            </p>
          </div>
          {canAddWord && (
            <Link
              to="/palavra"
              search={{ sessao: e.id }}
              aria-label={`Adicionar palavra de ${e.titulo}`}
              className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted"
            >
              <Plus className="h-4 w-4" />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
