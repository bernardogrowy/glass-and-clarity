import { ACTIVITIES, SKILLS, type SkillId } from "@/lib/trail";
import type { TrailState } from "@/lib/trail-store";

// "Entrada" fica de fora: é a etapa de apresentação, não mede o que a pessoa sabe.
const MEASURED: SkillId[] = ["recordar", "aplicar", "falar", "checkpoint"];

/** Média do melhor acerto nas atividades concluídas de cada etapa da trilha. */
function getSkillStats(trail: TrailState, skill: SkillId) {
  const done = ACTIVITIES.filter((a) => a.skill === skill).flatMap(
    (a) => trail.completed[a.id] ?? [],
  );
  const average =
    done.length === 0
      ? null
      : Math.round(done.reduce((sum, r) => sum + r.accuracy, 0) / done.length);
  return { count: done.length, average };
}

export function SkillPerformance({ trail }: { trail: TrailState }) {
  return (
    <section className="surface mt-8 rounded-3xl p-5">
      <h2 className="font-display text-2xl">Seu desempenho</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Média do seu melhor acerto nas atividades da trilha.
      </p>
      <ul className="mt-4 space-y-4">
        {MEASURED.map((skill) => {
          const { label, tone, icon: Icon } = SKILLS[skill];
          const { count, average } = getSkillStats(trail, skill);
          return (
            <li key={skill} className="flex items-center gap-3">
              <span className={`${tone} grid h-10 w-10 shrink-0 place-items-center rounded-2xl`}>
                <Icon className="h-4 w-4 text-foreground/70" />
              </span>
              <div className="flex-1">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{label}</span>
                  <span className="font-semibold">{average === null ? "—" : `${average}%`}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${average ?? 0}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {count === 0
                    ? "Ainda sem atividades"
                    : `${count} atividade${count === 1 ? "" : "s"}`}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
