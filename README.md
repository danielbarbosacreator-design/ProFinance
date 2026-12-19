# ProFinance

App de finanças para casais: lançar gastos, dividir do jeito do casal (meio a meio ou proporcional à renda), saber quem deve quanto e manter gastos privados em privado.

Produto e regras de negócio: [`docs/PRD.md`](docs/PRD.md).

## Stack

- **Next.js 16** (App Router, Cache Components, Server Actions) + TypeScript + Tailwind CSS 4
- **Supabase**: Auth (e-mail sem senha), Postgres com RLS
- **PWA**: instalável no celular (`src/app/manifest.ts`)
- Testes: Vitest (lógica) + Postgres real (`scripts/test-db.sh`) para RLS e regras do banco

> Next.js 16 mudou várias APIs (ex.: `middleware.ts` agora é `src/proxy.ts`). Antes de mexer, leia `AGENTS.md` e a documentação em `node_modules/next/dist/docs/`.

## Rodando localmente

1. **Crie um projeto no Supabase** (separado de qualquer outro produto).
2. **Aplique a migração** `supabase/migrations/20261219000000_init.sql`
   - pelo SQL Editor do painel, ou
   - com a CLI: `supabase link --project-ref SEU_REF && supabase db push`
3. **Auth > URL Configuration**
   - Site URL: `http://localhost:3000` (em produção, o domínio real)
   - Redirect URLs: `http://localhost:3000/**` e `https://SEU-DOMINIO/**`
4. **Auth > Email Templates > Magic Link**: inclua o código para quem usa o app instalado no celular:
   ```html
   <h2>Seu código de acesso</h2>
   <p style="font-size:28px;letter-spacing:6px"><strong>{{ .Token }}</strong></p>
   <p>Ou <a href="{{ .ConfirmationURL }}">toque aqui para entrar</a>.</p>
   ```
5. **Variáveis de ambiente**
   ```bash
   cp .env.example .env.local   # preencha URL e publishable key
   ```
6. **Suba o app**
   ```bash
   npm install
   npm run dev
   ```

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm run lint` | ESLint |
| `npm run typecheck` | Gera tipos de rota e roda `tsc` |
| `npm test` | Testes unitários (dinheiro, datas) |
| `npm run test:db` | Sobe um Postgres temporário, aplica a migração e testa RLS + regras (precisa de Postgres 15+ instalado) |

## Estrutura

```
src/
  proxy.ts                 renova a sessão e protege rotas (checagem otimista)
  lib/
    supabase/              cliente do servidor e variáveis
    data.ts                camada de acesso a dados (DAL), sempre no servidor
    money.ts               centavos <-> "R$ 1.234,56"
    dates.ts               datas no fuso de São Paulo
  app/
    page.tsx               landing
    entrar/                login por código/link
    auth/confirm/          destino do link do e-mail
    inicio/                criar casal + convite
    convite/[token]/       aceitar convite
    painel/                saldo, resumo do mês, lançar, lista
    ajustes/               nome, renda (privada), divisão padrão
supabase/
  migrations/              schema, RLS e funções (fonte da verdade da divisão)
  tests/                   stub do Supabase + testes de banco
docs/PRD.md                documento de produto
```

## Decisões importantes

- **Dinheiro em centavos** (`bigint`), nunca float.
- **A divisão é calculada no banco** (`create_transaction`). O app não grava divisões direto: a permissão é bloqueada.
- **Valor não é editável**: para corrigir, exclui e lança de novo (até existir `update_transaction`).
- **Renda é privada** (`member_incomes`, visível só para o dono).
- **Segurança é o RLS**, não o `proxy.ts`. Toda tabela tem RLS e o isolamento entre casais está coberto por teste.
- **Sem Open Finance no MVP** (custo). Ver PRD.

## Antes de ir para produção

- [ ] Política de Privacidade e Termos de Uso (LGPD)
- [ ] Fluxo de exclusão de conta e regra de separação do casal (ver PRD, seção 7)
- [ ] SMTP próprio no Supabase (o padrão tem limite baixo de e-mails por hora)
- [ ] Gerar tipos do banco: `supabase gen types typescript --linked > src/lib/database.types.ts`
- [ ] Deploy (Vercel ou similar) com as variáveis de ambiente
