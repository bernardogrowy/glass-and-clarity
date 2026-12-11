import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RotateCw, ExternalLink } from "lucide-react";

/**
 * Prévia de celular (só em desenvolvimento).
 *
 * Abra http://localhost:5173/celular numa janela ao lado do editor: o app roda dentro de uma
 * moldura de celular e atualiza sozinho (hot reload do Vite) a cada arquivo salvo.
 * Em produção esta rota não existe (404).
 */
export const Route = createFileRoute("/celular")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  head: () => ({ meta: [{ title: "Hi · Prévia no celular" }] }),
  component: CelularPreview,
});

const DEVICES = [
  { id: "iphone-se", label: "iPhone SE", width: 375, height: 667 },
  { id: "iphone-15", label: "iPhone 15", width: 393, height: 852 },
  { id: "iphone-15-pro-max", label: "iPhone 15 Pro Max", width: 430, height: 932 },
  { id: "android", label: "Android (Pixel 8)", width: 412, height: 915 },
  { id: "galaxy-a", label: "Galaxy A (pequeno)", width: 360, height: 780 },
] as const;

const QUICK_PATHS = [
  "/",
  "/onboarding",
  "/trilha",
  "/pratica",
  "/revisao",
  "/progresso",
  "/perfil",
  "/login",
];

/** Espessura da borda do aparelho, em px. */
const BEZEL = 12;
const STORAGE_KEY = "hi-celular-preview";

function CelularPreview() {
  const [deviceId, setDeviceId] = useState<string>(DEVICES[1].id);
  /** Página que o celular está mostrando agora. */
  const [path, setPath] = useState("/");
  /** URL carregada no iframe. Só muda quando você escolhe uma página (não a cada clique dentro). */
  const [src, setSrc] = useState("/");
  const [pathInput, setPathInput] = useState("/");
  const [reloadKey, setReloadKey] = useState(0);
  const [scale, setScale] = useState(1);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef(path);
  pathRef.current = path;

  const device = DEVICES.find((d) => d.id === deviceId) ?? DEVICES[1];
  const frameW = device.width + BEZEL * 2;
  const frameH = device.height + BEZEL * 2;

  // Lembra o último aparelho e página escolhidos.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
      if (typeof saved.deviceId === "string") setDeviceId(saved.deviceId);
      if (typeof saved.path === "string") {
        setPath(saved.path);
        setPathInput(saved.path);
        setSrc(saved.path);
      }
    } catch {
      /* ignora */
    }
  }, []);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ deviceId, path }));
  }, [deviceId, path]);

  // Encolhe o aparelho para caber na janela, sem nunca aumentar além do tamanho real.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const { width, height } = stage.getBoundingClientRect();
      setScale(Math.min(1, (width - 16) / frameW, (height - 16) / frameH));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [frameW, frameH]);

  // Acompanha a página aberta dentro do celular (navegação interna não dispara "load").
  useEffect(() => {
    const id = setInterval(() => {
      try {
        const loc = iframeRef.current?.contentWindow?.location;
        if (!loc) return;
        const current = loc.pathname + loc.search;
        if (current === pathRef.current) return;
        pathRef.current = current;
        setPath(current);
        setPathInput(current);
      } catch {
        /* outra origem: ignora */
      }
    }, 500);
    return () => clearInterval(id);
  }, []);

  const goTo = (target: string) => {
    const normalized = target.startsWith("/") ? target : `/${target}`;
    setPath(normalized);
    setPathInput(normalized);
    setSrc(normalized);
    const win = iframeRef.current?.contentWindow;
    if (win) win.location.href = normalized;
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    goTo(pathInput.trim() || "/");
  };

  return (
    <div className="flex h-screen flex-col bg-neutral-900 text-neutral-100">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2 text-sm">
        <span className="font-semibold">📱 Prévia</span>
        <select
          value={deviceId}
          onChange={(e) => setDeviceId(e.target.value)}
          className="rounded-md bg-neutral-800 px-2 py-1"
          aria-label="Aparelho"
        >
          {DEVICES.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label} · {d.width}×{d.height}
            </option>
          ))}
        </select>
        <form onSubmit={onSubmit} className="flex min-w-40 flex-1 items-center gap-1">
          <input
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            className="w-full rounded-md bg-neutral-800 px-2 py-1 font-mono text-xs"
            aria-label="Página"
            spellCheck={false}
          />
        </form>
        <button
          type="button"
          onClick={() => {
            setSrc(path);
            setReloadKey((k) => k + 1);
          }}
          className="rounded-md p-1.5 hover:bg-white/10"
          title="Recarregar"
        >
          <RotateCw className="h-4 w-4" />
        </button>
        <a
          href={path}
          target="_blank"
          rel="noreferrer"
          className="rounded-md p-1.5 hover:bg-white/10"
          title="Abrir esta página numa aba"
        >
          <ExternalLink className="h-4 w-4" />
        </a>
        <div className="flex w-full flex-wrap gap-1">
          {QUICK_PATHS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => goTo(p)}
              className={`rounded-full px-2 py-0.5 font-mono text-xs ${
                path === p ? "bg-white text-neutral-900" : "bg-neutral-800 hover:bg-neutral-700"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </header>

      <div ref={stageRef} className="relative flex-1 overflow-hidden">
        <div
          className="absolute left-1/2 top-1/2"
          style={{
            width: frameW,
            height: frameH,
            transform: `translate(-50%, -50%) scale(${scale})`,
          }}
        >
          <div
            className="h-full w-full rounded-[48px] bg-black shadow-2xl ring-1 ring-white/20"
            style={{ padding: BEZEL }}
          >
            <div className="relative h-full w-full overflow-hidden rounded-[36px] bg-white">
              <iframe
                key={reloadKey}
                ref={iframeRef}
                src={src}
                title="Prévia do app no celular"
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      </div>

      <footer className="px-3 py-1 text-center text-[11px] text-neutral-500">
        {device.width}×{device.height} · {Math.round(scale * 100)}% · atualiza sozinho ao salvar
      </footer>
    </div>
  );
}
