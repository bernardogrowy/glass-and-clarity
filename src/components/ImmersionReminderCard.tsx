import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { updateImmersionReminder, useImmersionStore } from "@/lib/immersion-store";
import {
  getNotificationSupport,
  getPermission,
  requestNotificationPermission,
} from "@/lib/smart-notifications";

type Channel = "device" | "app";

/** Se, além do aviso dentro do app, a notificação do aparelho pode aparecer. */
function currentChannel(): Channel {
  return getNotificationSupport() === "ok" && getPermission() === "granted" ? "device" : "app";
}

/** Liga o lembrete diário de imersão e escolhe o horário. */
export function ImmersionReminderCard() {
  const { reminder } = useImmersionStore();
  // O navegador só é consultado no cliente; evita divergência na hidratação.
  const [channel, setChannel] = useState<Channel>("app");
  useEffect(() => setChannel(currentChannel()), []);

  const toggle = async (enabled: boolean) => {
    updateImmersionReminder({ enabled });
    if (!enabled) return;
    // A permissão só pode ser pedida a partir de um toque da pessoa.
    await requestNotificationPermission();
    setChannel(currentChannel());
  };

  return (
    <section className="surface mt-6 rounded-3xl p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg leading-snug">Lembrete da imersão</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Só nos dias em que você ainda não registrou.
          </p>
        </div>
        <Switch
          checked={reminder.enabled}
          onCheckedChange={(on) => void toggle(on)}
          aria-label="Ativar lembrete diário de imersão"
        />
      </div>
      {reminder.enabled && (
        <>
          <label className="mt-4 flex items-center justify-between gap-4 text-sm font-medium">
            Horário
            <input
              type="time"
              value={reminder.time}
              onChange={(e) => updateImmersionReminder({ time: e.target.value })}
              className="h-11 rounded-2xl bg-muted px-4 outline-none"
            />
          </label>
          <p className="mt-3 text-xs text-muted-foreground">
            {channel === "device"
              ? "Com o Hi aberto em segundo plano, o aviso chega como notificação do aparelho. Com o app fechado, não chega."
              : "O aviso aparece dentro do Hi, com o app aberto. Com o app fechado, não chega."}
          </p>
        </>
      )}
    </section>
  );
}
