import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { PremiumLockedScreen } from "@/components/premium/PremiumLock";
import { useHydrated } from "@/hooks/use-hydrated";
import { useAccess } from "@/lib/access";
import { FEATURE_INFO, PREMIUM_ROUTES } from "@/lib/premium-config";

/**
 * Troca as telas listadas em `PREMIUM_ROUTES` pela tela de bloqueio para quem não assina.
 * Lições e unidades da trilha são conferidas onde são abertas (`useLessonLock`, trilha).
 */
export function PremiumRouteGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({
    select: (s) => s.resolvedLocation?.pathname ?? s.location.pathname,
  });
  const access = useAccess();
  const hydrated = useHydrated();
  const feature = PREMIUM_ROUTES[pathname.replace(/(.)\/$/, "$1")];

  if (!feature || !access.isFeatureLocked(feature)) return <>{children}</>;
  // Antes de hidratar ainda não se sabe o plano: não pisca o bloqueio nem mostra a tela.
  if (!hydrated) return null;
  return <PremiumLockedScreen {...FEATURE_INFO[feature]} />;
}
