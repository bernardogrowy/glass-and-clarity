/**
 * Duas coisas do Google, só com o WebCrypto (o Worker não roda o Admin SDK do Firebase):
 * conferir o token de quem chama e pegar um token da conta de serviço para gravar no Firestore.
 */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
/** Diferença aceitável entre relógios, em segundos. */
const CLOCK_SKEW = 60;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toBase64Url(data: Uint8Array | string): string {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type PublicKey = JsonWebKey & { kid?: string };
let keys: PublicKey[] = [];
let keysExpireAt = 0;

async function publicKey(kid: string, fetch: Fetch, now: number): Promise<PublicKey | undefined> {
  const cached = keys.find((k) => k.kid === kid);
  if (cached && now < keysExpireAt) return cached;
  const response = await fetch(JWKS_URL);
  if (!response.ok) throw new Error(`Chaves do Firebase indisponíveis (${response.status})`);
  keys = ((await response.json()) as { keys: PublicKey[] }).keys;
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1]);
  keysExpireAt = now + (maxAge || 3600) * 1000;
  return keys.find((k) => k.kid === kid);
}

export type User = { uid: string; email: string | null };

/** Confere um ID token do Firebase Auth. Devolve `null` se não for válido para este projeto. */
export async function verifyIdToken(
  token: string,
  projectId: string,
  fetch: Fetch,
  now = Date.now(),
): Promise<User | null> {
  const [head, body, signature, extra] = token.split(".");
  if (!head || !body || !signature || extra !== undefined) return null;

  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  let signed: Uint8Array<ArrayBuffer>;
  try {
    header = JSON.parse(decoder.decode(fromBase64(head)));
    claims = JSON.parse(decoder.decode(fromBase64(body)));
    signed = fromBase64(signature);
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || !header.kid) return null;

  const seconds = now / 1000;
  const { aud, iss, sub, exp, iat, email } = claims;
  if (aud !== projectId || iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (typeof sub !== "string" || !sub) return null;
  if (typeof exp !== "number" || exp <= seconds) return null;
  if (typeof iat !== "number" || iat > seconds + CLOCK_SKEW) return null;

  const jwk = await publicKey(header.kid, fetch, now);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, RSA, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    RSA.name,
    key,
    signed,
    encoder.encode(`${head}.${body}`),
  );
  return valid ? { uid: sub, email: typeof email === "string" ? email : null } : null;
}

export type ServiceAccount = { client_email: string; private_key: string };

let accessToken: { owner: string; value: string; expiresAt: number } | null = null;

/** Token OAuth da conta de serviço, com acesso ao Firestore. Reaproveitado enquanto vale. */
export async function serviceAccessToken(
  account: ServiceAccount,
  fetch: Fetch,
  now = Date.now(),
): Promise<string> {
  if (accessToken?.owner === account.client_email && now < accessToken.expiresAt) {
    return accessToken.value;
  }
  const iat = Math.floor(now / 1000);
  const unsigned = [
    toBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" })),
    toBase64Url(
      JSON.stringify({
        iss: account.client_email,
        scope: "https://www.googleapis.com/auth/datastore",
        aud: TOKEN_URL,
        iat,
        exp: iat + 3600,
      }),
    ),
  ].join(".");
  const der = fromBase64(account.private_key.replace(/-----[^-]+-----|\s/g, ""));
  const key = await crypto.subtle.importKey("pkcs8", der, RSA, false, ["sign"]);
  const signature = await crypto.subtle.sign(RSA.name, key, encoder.encode(unsigned));
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${toBase64Url(new Uint8Array(signature))}`,
    }).toString(),
  });
  if (!response.ok) throw new Error(`Conta de serviço recusada (${response.status})`);
  const data = (await response.json()) as { access_token: string; expires_in: number };
  accessToken = {
    owner: account.client_email,
    value: data.access_token,
    expiresAt: now + (data.expires_in - 60) * 1000,
  };
  return data.access_token;
}
