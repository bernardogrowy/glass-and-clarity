import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { GoalWizard } from "@/components/GoalWizard";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGoalTasks } from "@/lib/goal-tasks";
import { deleteGoal, type Goal } from "@/lib/progress-store";
import { dayKey, useStreakStore } from "@/lib/streak-store";

const DAY_LETTERS = ["S", "T", "Q", "Q", "S", "S", "D"];

/** Os 7 dias (segunda a domingo) da semana de `now`. */
function weekKeys(now: Date) {
  const mondayOffset = (now.getDay() + 6) % 7;
  return DAY_LETTERS.map((_, i) =>
    dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset + i)),
  );
}

function formatDeadline(prazo: string) {
  // "2026-12-31" sozinho seria lido como UTC e mostraria o dia anterior no Brasil.
  const date = new Date(`${prazo.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("pt-BR");
}

function GoalCard({
  goal,
  activeDates,
  onEdit,
  onDelete,
}: {
  goal: Goal;
  activeDates: string[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const now = new Date();
  const today = dayKey(now);
  const week = weekKeys(now);
  const practiced = week.filter((k) => activeDates.includes(k)).length;
  const target = goal.frequenciaPorSemana;
  const deadline = formatDeadline(goal.prazo);

  return (
    <li className="surface rounded-3xl p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium">{goal.objetivo}</p>
          {deadline && <p className="mt-1 text-xs text-muted-foreground">Até {deadline}</p>}
        </div>
        {/* modal={false}: o menu não trava a página ao abrir o assistente ou a confirmação. */}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            aria-label={`Opções da meta: ${goal.objetivo}`}
            className="glass press -mr-1 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full"
          >
            <MoreHorizontal className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="surface min-w-40 rounded-2xl p-1.5">
            <DropdownMenuItem onSelect={onEdit} className="gap-3 rounded-xl px-3 py-2.5">
              <Pencil className="h-4 w-4" /> Editar
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={onDelete}
              className="gap-3 rounded-xl px-3 py-2.5 text-destructive focus:text-destructive"
            >
              <Trash2 className="h-4 w-4" /> Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className="mt-4 text-sm font-semibold">
        {practiced} de {target} dia{target === 1 ? "" : "s"} nesta semana
      </p>
      <ol className="mt-3 flex justify-between">
        {week.map((key, i) => {
          const done = activeDates.includes(key);
          return (
            <li
              key={key}
              aria-label={`${key}${done ? ": praticado" : ""}`}
              className={`grid h-9 w-9 place-items-center rounded-full text-xs font-medium ${
                done ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"
              } ${key === today ? "ring-2 ring-ring ring-offset-2" : ""}`}
            >
              {done ? <Check className="h-4 w-4" strokeWidth={3} /> : DAY_LETTERS[i]}
            </li>
          );
        })}
      </ol>
      {practiced >= target && (
        <p className="mt-3 text-xs text-muted-foreground">
          Meta da semana cumprida. O que vier agora é extra.
        </p>
      )}
    </li>
  );
}

function TodayChecklist({ goals }: { goals: Goal[] }) {
  const tasks = useGoalTasks(goals);
  const done = tasks.filter((t) => t.done).length;

  return (
    <div className="surface mt-4 rounded-3xl p-5">
      <div className="flex items-baseline justify-between">
        <h3 className="font-display text-xl">Hoje</h3>
        <span className="text-xs text-muted-foreground">
          {done} de {tasks.length}
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {tasks.map((task) => (
          <li key={task.id}>
            <Link to={task.to} className="press flex items-center gap-3 rounded-2xl bg-muted p-3">
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                  task.done ? "bg-accent text-accent-foreground" : "border-2 bg-card"
                }`}
              >
                {task.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
              <span className={`flex-1 text-sm ${task.done ? "text-muted-foreground" : ""}`}>
                {task.label}
                {task.done && <span className="sr-only"> (feito)</span>}
              </span>
              {!task.done && <ArrowRight className="h-4 w-4 shrink-0" />}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">Marca sozinho quando você pratica.</p>
    </div>
  );
}

export function GoalsSection({ goals, onCreateGoal }: { goals: Goal[]; onCreateGoal: () => void }) {
  const { activeDates } = useStreakStore();
  const [editing, setEditing] = useState<Goal | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);

  return (
    <section className="mt-10">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">Minhas metas</h2>
        <button
          onClick={onCreateGoal}
          aria-label="Nova meta"
          className="glass press grid h-10 w-10 place-items-center rounded-full"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {goals.length === 0 ? (
        <div className="surface mt-4 rounded-3xl p-6 text-center text-sm text-muted-foreground">
          Você ainda não criou nenhuma meta. Toque no "+" pra começar.
        </div>
      ) : (
        <>
          <TodayChecklist goals={goals} />
          <ul className="mt-3 space-y-3">
            {goals.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                activeDates={activeDates}
                onEdit={() => setEditing(goal)}
                onDelete={() => setDeleting(goal)}
              />
            ))}
          </ul>
        </>
      )}

      {editing && (
        <GoalWizard
          key={editing.id}
          goal={editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent className="surface w-[calc(100%-2rem)] max-w-sm rounded-3xl border-none">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Excluir meta?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              "{deleting?.objetivo}" será apagada. Sua sequência e o que você já praticou continuam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="glass press h-12 rounded-2xl">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleting) return;
                deleteGoal(deleting.id);
                toast.success("Meta excluída");
              }}
              className="press h-12 rounded-2xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
