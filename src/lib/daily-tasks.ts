import { useAccess } from "./access";
import { useChatStore } from "./chat-store";
import { useImmersionPlan } from "./immersion-plan";
import { useImmersionStore } from "./immersion-store";
import { dayKey } from "./streak-store";

/**
 * O que já foi feito hoje: a missão (uma conversa concluída) e as imersões, que fecham quando
 * chegam à quantidade do plano.
 */
export function useDailyTasks(now: Date = new Date()) {
  const chat = useChatStore();
  const immersion = useImmersionStore();
  const { plan } = useImmersionPlan(now);
  const missionLocked = useAccess().isFeatureLocked("pratica");
  const today = dayKey(now);
  const missionDone = chat.conversations.some((c) => dayKey(new Date(c.endedAt)) === today);
  const todays = immersion.entries.filter((e) => e.dia === today);
  const immersionMinutes = todays.reduce((sum, e) => sum + e.minutos, 0);
  const immersionCount = todays.length;
  const immersionTarget = plan.sessions;
  const immersionDone = immersionCount >= immersionTarget;
  // Missão Premium não conta como pendência para quem não pode fazê-la.
  const pending = (missionDone || missionLocked ? 0 : 1) + (immersionDone ? 0 : 1);
  return {
    missionDone,
    missionLocked,
    immersionDone,
    immersionCount,
    immersionTarget,
    immersionMinutes,
    pending,
  };
}
