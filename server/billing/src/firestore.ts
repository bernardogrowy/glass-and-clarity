import { serviceAccessToken, type Fetch, type ServiceAccount } from "./google";

/** Leitura e escrita de `subscriptions/{uid}` pela API REST do Firestore. */
export type Value = string | number | boolean | null;
export type Doc = Record<string, Value>;

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
};

function encode(value: Value): FirestoreValue {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
}

function decode(field: FirestoreValue): Value {
  if (field.integerValue !== undefined) return Number(field.integerValue);
  return field.stringValue ?? field.doubleValue ?? field.booleanValue ?? null;
}

export function subscriptionsDb(projectId: string, account: ServiceAccount, fetch: Fetch) {
  const url = (uid: string) =>
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/subscriptions/${encodeURIComponent(uid)}`;
  const authorization = async () => `Bearer ${await serviceAccessToken(account, fetch)}`;

  return {
    async get(uid: string): Promise<Doc | null> {
      const response = await fetch(url(uid), {
        headers: { authorization: await authorization() },
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Firestore: leitura falhou (${response.status})`);
      const data = (await response.json()) as { fields?: Record<string, FirestoreValue> };
      return Object.fromEntries(
        Object.entries(data.fields ?? {}).map(([name, field]) => [name, decode(field)]),
      );
    },
    /** Grava só os campos informados (cria o documento se não existir). */
    async merge(uid: string, doc: Doc): Promise<void> {
      const mask = Object.keys(doc)
        .map((name) => `updateMask.fieldPaths=${encodeURIComponent(name)}`)
        .join("&");
      const response = await fetch(`${url(uid)}?${mask}`, {
        method: "PATCH",
        headers: { authorization: await authorization(), "content-type": "application/json" },
        body: JSON.stringify({
          fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, encode(v)])),
        }),
      });
      if (!response.ok) throw new Error(`Firestore: escrita falhou (${response.status})`);
    },
  };
}

export type SubscriptionsDb = ReturnType<typeof subscriptionsDb>;
