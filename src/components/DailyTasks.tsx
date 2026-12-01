import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Headphones, MessageCircle } from "lucide-react";
import { PremiumBadge } from "@/components/premium/PremiumUi";
import { useDailyTasks } from "@/lib/daily-tasks";
import { checkQuestion, formatMinutes } from "@/lib/immersion";
import { useOnboardingStore } from "@/lib/onboarding-store";
import { useProfileStore } from "@/lib/profile-store";

const itemClass = "surface press flex items-center gap-4 rounded-3xl p-4";

function TaskContent({
  icon: Icon,
  tone,
  title,
  body,
  done,
  premium = false,
}: {
  icon: typeof Check;
  tone: string;
  title: string;
  body: string;
  done: boolean;
  premium?: boolean;
}) {
  return (
    <>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${tone}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg leading-snug">{title}</span>
        <span className="block text-sm leading-snug text-muted-foreground">{body}</span>
      </span>
      {premium ? (
        <PremiumBadge />
      ) : done ? (
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-mint px-3 py-1 text-xs font-medium">
          <Check className="h-3 w-3" strokeWidth={3} />
          Feito
        </span>
      ) : (
        <span className="glass-dark grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ArrowRight className="h-4 w-4" />
        </span>
      )}
    </>
  );
}

/** As atividades do dia, na central de notificações: um toque leva direto a cada uma. */
export function DailyTasks() {
  const {
    missionDone,
    missionLocked,
    immersionDone,
    immersionCount,
    immersionTarget,
    immersionMinutes,
  } = useDailyTasks();
  const { answers } = useOnboardingStore();
  const { level } = useProfileStore();
  const minutes = formatMinutes(immersionMinutes);
  const registered = `${minutes} de inglês registrados hoje.`;
  const openText = immersionCount > 0 ? registered : checkQuestion(answers.formatos);
  // Com mais de uma imersão no plano, mostra o andamento do dia.
  const progress = `${immersionCount} de ${immersionTarget} hoje`;
  const immersionBody = immersionDone
    ? registered
    : immersionTarget > 1
      ? `${progress} · ${immersionCount > 0 ? `${minutes} registrados` : openText}`
      : openText;

  return (
    <section className="mt-7">
      <h2 className="text-sm font-medium text-muted-foreground">Para hoje</h2>
      <div className="mt-3 space-y-3">
        <Link to="/pratica" className={itemClass}>
          <TaskContent
            icon={MessageCircle}
            tone="bg-butter"
            title="Missão do dia"
            body={
              missionDone
                ? "Você já conversou com o Hi hoje."
                : `Uma conversa com o Hi · nível ${level}`
            }
            done={missionDone}
            premium={missionLocked}
          />
        </Link>
        <Link to="/imersao" className={itemClass}>
          <TaskContent
            icon={Headphones}
            tone="bg-mint"
            title="Imersão do dia"
            body={immersionBody}
            done={immersionDone}
          />
        </Link>
      </div>
    </section>
  );
}
