# Pagamento do Hi (Stripe)

Um Cloudflare Worker (plano grátis, sem cartão) entre o app e o Stripe. O app é só arquivos
estáticos; a chave secreta do Stripe fica aqui.

```
app  ──POST /checkout──▶  Worker  ──▶  Stripe Checkout
app  ──POST /portal────▶  Worker  ──▶  Portal do cliente
Stripe ──POST /webhook─▶  Worker  ──▶  Firestore subscriptions/{uid}  ──▶  app (tempo real)
```

Comece no **modo de teste** do Stripe. Os comandos abaixo rodam na raiz do projeto.

`npm run billing:check` mostra o que ainda falta na configuração de teste, sem exibir segredos.
Com o caminho da chave do Firebase (`npm run billing:check -- "C:/.../chave.json"`), ele também a
guarda no `.dev.vars`.

## 1. No painel do Stripe

1. Crie o produto **Hi Premium** com dois preços recorrentes em BRL: um **mensal** e um **anual**.
   Copie os dois IDs (`price_...`).
2. Em _Configurações → Billing → Portal do cliente_, ative o portal e permita **atualizar a forma
   de pagamento**, **cancelar** e **trocar entre os dois preços**. Salve.
3. Copie a chave secreta (`sk_test_...`) em _Desenvolvedores → Chaves de API_.

## 2. No Firebase

1. _Configurações do projeto → Contas de serviço → Gerar nova chave privada_. É um JSON.
   **Nunca** coloque esse arquivo no repositório.
2. Publique as regras (a pessoa só lê a própria assinatura):
   `npx firebase deploy --only firestore:rules`

## 3. Testar no computador

1. Copie `server/billing/.dev.vars.example` para `server/billing/.dev.vars` e preencha.
2. `npm run billing:dev` (sobe em `http://localhost:8787`).
3. Em outro terminal, com o [Stripe CLI](https://docs.stripe.com/stripe-cli):
   `stripe listen --all-snapshot --forward-to localhost:8787/webhook`
   (a CLI exige dizer quais avisos repassar).
   Ele mostra o `whsec_...`: coloque em `STRIPE_WEBHOOK_SECRET` e reinicie o passo 2.
4. No `.env.local` do app: `VITE_BILLING_URL=http://localhost:8787` (no celular, troque
   `localhost` pelo IP do computador). Reinicie o app.
5. No app: Perfil → _Simular plano_ → **Real**. Assine com o cartão `4242 4242 4242 4242`,
   validade futura e qualquer CVC.

Este teste grava no Firestore **de verdade** (`subscriptions/{uid}` da conta usada).

## 4. Publicar

1. Em `wrangler.toml`, preencha `STRIPE_PRICE_MONTH` e `STRIPE_PRICE_YEAR`, e confira `APP_URL`.
2. `npx wrangler@4 login`
3. Segredos (cada comando pede o valor):

   ```sh
   npx wrangler@4 secret put STRIPE_SECRET_KEY --config server/billing/wrangler.toml
   npx wrangler@4 secret put STRIPE_WEBHOOK_SECRET --config server/billing/wrangler.toml
   npx wrangler@4 secret put FIREBASE_SERVICE_ACCOUNT --config server/billing/wrangler.toml
   ```

4. `npm run billing:deploy` e copie o endereço (`https://hi-billing.<sua-conta>.workers.dev`).
5. No Stripe, crie um endpoint de webhook apontando para `<endereço>/webhook` com os eventos
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `invoice.paid`, `invoice.payment_failed`,
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `customer.subscription.paused` e
   `customer.subscription.resumed`. O `whsec_...` desse endpoint é o valor de
   `STRIPE_WEBHOOK_SECRET` em produção (passo 3).
6. No app, confira se os preços em `PRICING` (`src/lib/premium-config.ts`) são iguais aos do Stripe
   e publique com `VITE_BILLING_URL=<endereço>` e `VITE_PAYWALL=on`.

## Ao passar do teste para o real

Chave, preços e segredo do webhook mudam: refaça os passos 1 e 4 no modo real. Apague no Firestore
os documentos de `subscriptions` criados nos testes, senão eles continuam liberando o Premium.

## Dar um período de graça (promoção "semestre grátis")

Crie no Stripe um cupom de 100% por 6 meses, com um código promocional: a tela de pagamento já
aceita o código. Faça um teste antes de prometer, para confirmar se o Stripe pede cartão.

## Como o acesso é decidido

- Libera: `trialing`, `active`, `past_due` (o Stripe ainda está tentando cobrar), até 3 dias depois
  do fim do período.
- Teste grátis: só no plano anual e só na primeira assinatura da conta. Com
  `TRIAL_REQUIRES_CARD = "false"` não pede cartão; sem cartão no fim, a assinatura é cancelada.
  Ative em _Billing → E-mails_ o aviso de fim de teste.
- O bloqueio do app é de interface. A IA (Praticar) ainda não é conferida no servidor.
