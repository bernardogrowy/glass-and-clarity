import { useMemo } from "react";
import { FREE_UNITS_PER_LEVEL, isPaywallEnabled, type PremiumFeature } from "./premium-config";
import { isPremium, useSubscription, type SubscriptionState } from "./subscription-store";
import { getActivity, getCourseOfUnit, getSectionOf, getUnitOf, type Unit } from "./trail";

/**
 * A única checagem de "esta pessoa pode usar isto?". As regras estão em `premium-config.ts`.
 *
 * É uma trava de interface: o conteúdo vai junto no app. O que custa dinheiro por uso (IA) só fica
 * protegido de verdade se um servidor também conferir a assinatura.
 */
export type Access = {
  /** Tudo liberado: assinatura ativa, ou bloqueio desligado. */
  full: boolean;
  isFeatureLocked: (feature: PremiumFeature) => boolean;
  isUnitLocked: (unit: Unit) => boolean;
  /** Lições fora da trilha (id desconhecido, como a lição avulsa) nunca são bloqueadas. */
  isLessonLocked: (lessonId: string) => boolean;
};

export function isUnitFree(unit: Unit): boolean {
  if (getCourseOfUnit(unit)) return false;
  const position = getSectionOf(unit).units.findIndex((u) => u.id === unit.id);
  return position < FREE_UNITS_PER_LEVEL;
}

export function getAccess(state: SubscriptionState): Access {
  const full = !isPaywallEnabled() || isPremium(state);
  const isUnitLocked = (unit: Unit) => !full && !isUnitFree(unit);
  return {
    full,
    isFeatureLocked: () => !full,
    isUnitLocked,
    isLessonLocked: (lessonId) => {
      const activity = getActivity(lessonId);
      return !!activity && isUnitLocked(getUnitOf(activity));
    },
  };
}

export function useAccess(): Access {
  const state = useSubscription();
  return useMemo(() => getAccess(state), [state]);
}
