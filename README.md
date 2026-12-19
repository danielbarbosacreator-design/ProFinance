# ProFinance

Central financeira do casal e dos negócios: contas a pagar e a receber, ambientes (pessoal, empresas, outras atividades), lucro diário dos negócios, metas e projeção. Também divide gastos do casal (meio a meio ou proporcional à renda) e mantém gastos privados em privado.

Produto e regras de negócio: [`docs/PRD.md`](docs/PRD.md).

## Stack

- **Next.js 16** (App Router, Cache Components, Server Actions) + TypeScript + Tailwind CSS 4
- **Supabase**: Auth (e-mail sem senha), Postgres com RLS
- **PWA**: instalável no celular (`src/app/manifest.ts`)
- Testes: Vitest (lógica) + Postgres real (`scripts/test-db.sh`) para RLS e regras do banco

> Next.js 16 mudou várias APIs (ex.: `middleware.ts` agora é `src/proxy.ts`). Antes de mexer, leia `AGENTS.md` e a documentação em `node_modules/next/dist/docs/`.

## Rodando localmente

1. **Crie um projeto no Supabase** (separado de qualquer outro produto).
2. **Aplique as migrações** de `supabase/migrations/` em ordem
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

## Importar dados reais

Os dados reais **nunca** entram no repositório (a pasta `private/` é ignorada pelo git).

1. A pessoa entra no app uma vez (cria a conta).
2. Monte um JSON no formato de `supabase/tests/contas_test.sql` (bloco `imp`): `source_prefix`, `environments`, `recurring`, `bills`, `goals` e `expected`.
3. Valide localmente, sem tocar em banco real (roda duas vezes e confere os totais):
   ```bash
   IMPORT_FILE=private/importacao.json IMPORT_EMAIL=pessoa@email.com npm run test:db
   ```
4. No SQL Editor do Supabase (como `postgres`):
   ```sql
   select public.admin_import('pessoa@email.com', '<json>'::jsonb);
   ```
   O retorno traz os totais importados. Rodar de novo não duplica e não sobrescreve o que foi alterado no app.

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
    finance/               cálculos dos indicadores (puros e testados) e leitura do banco
    dates.ts               datas no fuso de São Paulo
  app/
    page.tsx               landing
    entrar/                login por código/link
    auth/confirm/          destino do link do e-mail
    inicio/                criar casal + convite
    convite/[token]/       aceitar convite
    (app)/painel/          painel financeiro (indicadores, gráfico, meta, vencidas)
    (app)/contas/          contas a pagar/receber, filtros, calendário, pagamento parcial
    (app)/negocio/         financeiro dos negócios (Pro Creator etc.)
    (app)/projecao/        lucro necessário por dia e simulações
    (app)/casal/           gastos divididos do casal e quem deve quanto
    (app)/ajustes/         perfil, ambientes, saldo atual, metas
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
