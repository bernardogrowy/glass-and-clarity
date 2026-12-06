import { useEffect, useLayoutEffect, useState } from "react";

/** Mesma tinta e cor do mascote do login e do ícone do app. */
const INK = "#1B2140";
const MASCOT = "#4FD1C5";
/**
 * Quando o app foi usado pela última vez (em qualquer aba). A abertura só aparece quando a pessoa
 * chega ao app depois de um tempo fora; nova aba ou recarga com o app em uso não repetem.
 */
const LAST_SEEN_KEY = "hi.splash.lastSeen";
/** Tempo fora do app que conta como "entrar de novo". */
const AWAY_MS = 30 * 60 * 1000;
/** Duração total (ms) da abertura até a cortina terminar de subir; espelha os tempos em styles.css. */
const DURATION = 2300;
const REDUCED_DURATION = 900;

type Phase = "playing" | "leaving" | "done";

/**
 * A abertura já vem no HTML do servidor (cobre o carregamento). Este script roda no <head>,
 * antes da primeira pintura, e a esconde para quem estava usando o app há pouco.
 */
export const SPLASH_HEAD_SCRIPT = `try{var t=+localStorage.getItem(${JSON.stringify(LAST_SEEN_KEY)})||0;if(Date.now()-t<=${AWAY_MS})document.documentElement.classList.add("hi-no-splash")}catch(e){}`;

function readLastSeen(): number {
  try {
    return Number(window.localStorage.getItem(LAST_SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
  } catch {
    // Sem armazenamento (modo privado antigo): a abertura aparece a cada carregamento.
  }
}

function useMarkAppInUse() {
  useEffect(() => {
    // Enquanto o app está aberto e visível, renova a marca para que outras abas não animem.
    const tick = () => {
      if (document.visibilityState === "visible") markSeen();
    };
    const interval = window.setInterval(tick, 60 * 1000);
    document.addEventListener("visibilitychange", markSeen);
    window.addEventListener("pagehide", markSeen);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", markSeen);
      window.removeEventListener("pagehide", markSeen);
    };
  }, []);
}

/**
 * Abertura do app: o mascote do Hi surge, ganha o rosto traço a traço, a estrela brilha e a
 * tela sobe revelando o app. Um toque pula. Com "reduzir movimento" vira um fade curto.
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<Phase>("playing");
  useMarkAppInUse();

  // Antes da pintura: quem já estava usando o app não vê nem um quadro da abertura.
  useLayoutEffect(() => {
    const away = Date.now() - readLastSeen() > AWAY_MS;
    markSeen();
    if (!away) {
      setPhase("done");
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setPhase("done"), reduced ? REDUCED_DURATION : DURATION);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (phase !== "leaving") return;
    const timer = window.setTimeout(() => setPhase("done"), 450);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === "done") return null;

  return (
    <div
      role="presentation"
      aria-hidden="true"
      onClick={() => setPhase("leaving")}
      className={`hi-splash ${phase === "leaving" ? "hi-splash-skip" : ""}`}
    >
      <div className="hi-splash-content flex flex-col items-center gap-6">
        <div className="relative">
          <span className="hi-splash-ring absolute inset-0 rounded-full" />
          <svg
            viewBox="0 0 100 100"
            width={132}
            height={132}
            className="hi-splash-mascot relative overflow-visible drop-shadow-[0_20px_30px_oklch(0.3_0.05_220/0.22)]"
          >
            <circle cx="50" cy="52" r="46" fill={MASCOT} />
            <g fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round">
              <path className="hi-splash-stroke hi-s1" pathLength={1} d="M30 46 Q34 41 38 46" />
              <path className="hi-splash-stroke hi-s2" pathLength={1} d="M60 48 Q64 43 68 48" />
              <path
                className="hi-splash-stroke hi-s3"
                pathLength={1}
                d="M46 40 C42 40 40 44 41 48 C42 53 42 57 46 60"
              />
              <path className="hi-splash-stroke hi-s4" pathLength={1} d="M42 62 Q54 74 66 60" />
            </g>
            <path
              className="hi-splash-star"
              d="M78 14 L80 20 L86 22 L80 24 L78 30 L76 24 L70 22 L76 20 Z"
              fill={INK}
            />
          </svg>
        </div>
        <div className="hi-splash-text text-center">
          <p className="font-display text-5xl leading-none">Hi.</p>
          <p className="mt-3 font-display text-xl text-muted-foreground">
            Inglês, um passo por <em>vez</em>
          </p>
        </div>
      </div>
    </div>
  );
}
