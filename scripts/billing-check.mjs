// Confere a configuração de teste do pagamento (server/billing/.dev.vars) sem mostrar segredos.
//
//   npm run billing:check
//   npm run billing:check -- colar                                    (pega a chave do Stripe copiada)
//   npm run billing:check -- chave                                    (pergunta a chave do Stripe)
//   npm run billing:check -- "C:/caminho/da/chave-do-firebase.json"   (guarda a chave no .dev.vars)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const varsFile = path.join(root, "server", "billing", ".dev.vars");
const project = JSON.parse(fs.readFileSync(path.join(root, ".firebaserc"), "utf8")).projects
  .default;

if (!fs.existsSync(varsFile)) {
  fs.copyFileSync(`${varsFile}.example`, varsFile);
  console.log("Criei server/billing/.dev.vars a partir do exemplo.");
}

/** Troca (ou acrescenta) uma linha `NOME=valor` no .dev.vars. */
function save(name, line) {
  const text = fs.readFileSync(varsFile, "utf8");
  const current = new RegExp(`^${name}=.*$`, "m");
  fs.writeFileSync(
    varsFile,
    current.test(text) ? text.replace(current, () => line) : `${text.trimEnd()}\n${line}\n`,
  );
}

/** Pergunta no terminal sem mostrar o que foi colado. */
function askHidden(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
    // Depois de escrever a pergunta, nada do que for digitado aparece.
    rl._writeToOutput = () => {};
  });
}

/** O texto copiado no Windows: dispensa colar no terminal. */
function readClipboard() {
  return execFileSync("powershell", ["-NoProfile", "-Command", "Get-Clipboard"], {
    encoding: "utf8",
  }).trim();
}

const keyFile = process.argv[2];
if (keyFile === "chave" || keyFile === "colar") {
  const key =
    keyFile === "colar"
      ? readClipboard()
      : await askHidden("Cole a chave secreta de teste e aperte Enter (ela não aparece): ");
  if (!/^(sk|rk)_test_[A-Za-z0-9]{20,}$/.test(key)) {
    console.error(
      "Isso não parece uma chave de teste completa (começa com sk_test_). Nada foi salvo.",
    );
    process.exit(1);
  }
  save("STRIPE_SECRET_KEY", `STRIPE_SECRET_KEY=${key}`);
  console.log("Chave do Stripe guardada no .dev.vars.\n");
} else if (keyFile) {
  const key = JSON.parse(fs.readFileSync(keyFile, "utf8"));
  if (!key.client_email || !key.private_key) {
    console.error("Esse arquivo não é uma chave de conta de serviço.");
    process.exit(1);
  }
  save("FIREBASE_SERVICE_ACCOUNT", `FIREBASE_SERVICE_ACCOUNT='${JSON.stringify(key)}'`);
  console.log("Chave do Firebase guardada no .dev.vars. Pode apagar o arquivo baixado.\n");
}

const vars = Object.fromEntries(
  fs
    .readFileSync(varsFile, "utf8")
    .split(/\r?\n/)
    .map((line) => /^([A-Z_]+)=(.*)$/.exec(line.trim()))
    .filter(Boolean)
    .map(([, name, value]) => [name, value.trim().replace(/^(['"])(.*)\1$/, "$2")]),
);

let pending = 0;
const ok = (text) => console.log(`  ok     ${text}`);
const todo = (text) => {
  pending += 1;
  console.log(`  FALTA  ${text}`);
};

const secret = vars.STRIPE_SECRET_KEY ?? "";
const testKey = /^(sk|rk)_test_/.test(secret);
if (testKey) ok("chave secreta do Stripe (teste)");
else if (secret) todo("STRIPE_SECRET_KEY precisa ser a chave de TESTE (sk_test_...)");
else todo("STRIPE_SECRET_KEY");

async function stripe(resource) {
  const response = await fetch(`https://api.stripe.com/v1/${resource}`, {
    headers: { authorization: `Bearer ${secret}` },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? `resposta ${response.status}`);
  return data;
}

for (const [name, interval, label] of [
  ["STRIPE_PRICE_MONTH", "month", "mensal"],
  ["STRIPE_PRICE_YEAR", "year", "anual"],
]) {
  const id = vars[name] ?? "";
  if (!id.startsWith("price_")) {
    todo(`${name}: ID do preço ${label} (começa com "price_", não "prod_")`);
  } else if (testKey) {
    try {
      const price = await stripe(`prices/${encodeURIComponent(id)}`);
      const amount = new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: price.currency.toUpperCase(),
      }).format(price.unit_amount / 100);
      const recurring = price.recurring;
      if (recurring?.interval !== interval || recurring.interval_count !== 1) {
        todo(`${name}: esse preço não é recorrente ${label}`);
      } else if (price.currency !== "brl") {
        todo(`${name}: o preço está em ${price.currency.toUpperCase()}, não em reais`);
      } else if (!price.active) todo(`${name}: o preço está arquivado`);
      else ok(`preço ${label}: ${amount}`);
    } catch (error) {
      todo(`${name}: ${error.message}`);
    }
  }
}

if (testKey) {
  try {
    const portal = await stripe("billing_portal/configurations?active=true&limit=1");
    if (portal.data.length > 0) ok("portal do cliente salvo");
    else todo("portal do cliente: abra a página no painel e salve");
  } catch (error) {
    todo(`portal do cliente: ${error.message}`);
  }
}

try {
  const account = JSON.parse(vars.FIREBASE_SERVICE_ACCOUNT ?? "");
  if (account.project_id === project) ok(`chave do Firebase (${project})`);
  else todo(`a chave do Firebase é de outro projeto (esperado: ${project})`);
} catch {
  todo("FIREBASE_SERVICE_ACCOUNT (use: npm run billing:check -- caminho-do-arquivo.json)");
}

if ((vars.STRIPE_WEBHOOK_SECRET ?? "").startsWith("whsec_")) ok("segredo do webhook");
else todo("STRIPE_WEBHOOK_SECRET (aparece no `stripe listen`)");

console.log(pending === 0 ? "\nTudo pronto para testar." : `\nItens pendentes: ${pending}`);
