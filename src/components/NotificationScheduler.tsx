import { useEffect } from "react";
import { useAccess } from "@/lib/access";
import { computeImmersionReminder } from "@/lib/immersion-reminder";
import { useImmersionStore } from "@/lib/immersion-store";
import { addInboxItem, getInbox } from "@/lib/notifications-store";
import { useOnboardingStore } from "@/lib/onboarding-store";
import {
  computeDueNotifications,
  deliver,
  registerNotificationWorker,
} from "@/lib/smart-notifications";
import { getStudyDates, useStreakStore } from "@/lib/streak-store";
import { emptyPlan, useStudyPlan } from "@/lib/study-plan-store";

const CHECK_EVERY_MS = 30_000;
/** Sem o Premium o contrato fica guardado, mas não gera avisos. */
const NO_PLAN = emptyPlan();

/**
 * Confere de tempos em tempos se há algo do contrato ou o lembrete diário de imersão para avisar e
 * põe na caixa de notificações (de onde saem o banner, o sino da Home e a tela "Notificações"). Se a aba estiver em segundo
 * plano e o navegador permitir, também manda a notificação do sistema.
 * Só roda com o app aberto (aba ou PWA); com o app fechado é preciso push do servidor.
 * Usa as datas com estudo só para saber se o bloco do dia já aconteceu, não para contar sequência.
 */
export function NotificationScheduler() {
  const signedPlan = useStudyPlan();
  const plan = useAccess().isFeatureLocked("mentor") ? NO_PLAN : signedPlan;
  const streak = useStreakStore();
  const immersion = useImmersionStore();
  const { answers } = useOnboardingStore();
  const enabled = (plan.signed && plan.notifications.enabled) || immersion.reminder.enabled;

  useEffect(() => {
    if (!enabled) return;
    void registerNotificationWorker();

    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      const inbox = getInbox();
      const known = new Set(inbox.items.map((i) => i.id));
      const now = new Date();
      const studied = getStudyDates(streak);
      const due = computeDueNotifications(plan, studied, now, known, inbox.snoozes);
      const daily = computeImmersionReminder(immersion, answers, now, known);
      if (daily) due.push(daily);
      for (const item of due) {
        const { push, url: _url, ...entry } = item;
        const added = addInboxItem(entry);
        // Com o app na tela o banner interno cuida do aviso; o do sistema é para quem não está olhando.
        if (added && push && document.visibilityState === "hidden") void deliver(item);
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, plan, streak, immersion, answers]);

  return null;
}
