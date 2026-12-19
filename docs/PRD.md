# ProFinance: documento de produto (v0.1)

> Status: v0.2 (central financeira). Nome "ProFinance" é provisório.
> Legenda: **[Fato]** veio de fonte externa · **[Hipótese]** precisa ser validada · **[Decisão]** já tomada.

## 1. Problema

Casais organizam dinheiro de formas muito diferentes: tudo separado, parcialmente junto ou totalmente unificado. Muitos acabam voltando para a planilha por não encontrar um app que respeite o jeito deles. **[Fato: relato no TabNews, ver Referências]**

A dor não é "controlar gastos" (isso já existe). A dor é **combinar** o dinheiro a dois: quem paga o quê, quanto cada um deve, o que é de cada um e o que é do casal.

## 2. Para quem

- **Primário [Hipótese]:** casais que moram juntos (ou vão morar), com duas rendas, que hoje dividem contas no improviso (Pix de um para o outro, planilha, "depois a gente vê").
- **Secundário [Hipótese]:** noivos planejando casamento e casa (metas conjuntas).

## 3. Proposta de valor

"O dinheiro do casal, combinado do jeito de vocês."

1. **Acordo de divisão:** meio a meio ou proporcional à renda (percentual combinado já existe no banco, falta a tela).
2. **Quem deve quanto:** saldo sempre visível e acerto com um toque.
3. **Privacidade:** gasto privado (ex.: presente) e renda individual não aparecem para o parceiro.
4. **Brasil de verdade:** cartão, fatura e parcelado (próxima fase).

## 4. Concorrência e preço de referência

- **Noh:** conta compartilhada com cartão para o casal; ~200 mil downloads; R$ 14/mês por casal após 30 dias grátis. **[Fato]**
- **Mobills:** controle financeiro geral com recursos para casais; R$ 19,90/mês. **[Fato]**
- Apps genéricos (Organizze, Minhas Finanças, Money Lover etc.) tratam casal como "conta compartilhada", sem regra de divisão.

**[Hipótese]** Faixa de preço viável: R$ 14–20/mês por casal. **[Decisão]** Assinatura mensal por casal, não licença vitalícia (o custo é recorrente por usuário: IA e, no futuro, Open Finance).

## 5. Escopo do MVP

### Entregue nesta base (v0.1)
- Login por e-mail sem senha (código de 6 dígitos ou link)
- Criar o casal + convite por link (7 dias, uso único, no máximo 2 pessoas)
- Lançar gasto/receita: valor, descrição, categoria, data, quem pagou
- Divisão por gasto: meio a meio, proporcional à renda, não dividir
- Gasto privado (só quem lançou vê, não entra na divisão)
- Saldo do casal ("fulano te deve R$ X") + registrar acerto
- Painel do mês: gastos do casal, minha parte, minhas receitas
- Ajustes: nome, renda (privada), divisão padrão
- App instalável no celular (PWA)

### Banco já preparado (falta tela)
- Contas e cartões (com fechamento/vencimento), fatura e parcelas
- Divisão por percentual combinado (ex.: 60/40)
- Metas do casal com aportes
- Orçamento por categoria/mês
- Categorias próprias do casal

### Fora do MVP
- Open Finance (custo alto, ver seção 8)
- App nativo nas lojas
- Mais de 2 pessoas (família)

## 5.1 Central financeira (v0.2)

Pedido do primeiro cliente (o próprio fundador): usar o ProFinance como central de controle financeiro pessoal, familiar e dos negócios.

- **Ambientes:** Pessoal e familiar (padrão), negócios (ex.: Pro Creator) e outras atividades. Visão por ambiente e consolidada.
- **Contas a pagar e a receber:** valor opcional ("a informar"), vencimento opcional ("sem data"), situação (pendente, pago, renegociar, cancelada), parcela X/Y, observação original preservada, pagamentos parciais, recorrência mensal, calendário e filtros (período, ambiente, categoria, situação).
- **Negócio:** faturamento bruto, anúncios, taxas, custos operacionais, receita recorrente, lucro líquido diário e mensal, retiradas pessoais, saldo da empresa.
- **Metas de lucro diário:** período, mínimo e ideal; acompanhamento dia a dia.
- **Projeção:** quanto lucrar por dia para quitar as pendências, simulação de R$ 300/500/560/1.000 por dia, entradas e despesas futuras (parcelas futuras como estimativa, sem gravar).
- **Importação:** função `admin_import` (só com chave de serviço), idempotente por `source_key`, não sobrescreve o que a pessoa alterou, devolve os totais para validação.

### Regras de cálculo (sem inventar nada)
| Indicador | Cálculo |
|---|---|
| Saldo disponível | Só existe se a pessoa informar o saldo em conta numa data; depois soma recebimentos e subtrai pagamentos registrados a partir dessa data. Sem saldo informado, mostra "—". |
| Receitas recebidas | Recebimentos registrados + faturamento do negócio no mês. Receita prevista nunca conta como recebida. |
| Receitas previstas | Contas a receber em aberto do mês (inclui as geradas pelas recorrências). |
| Despesas pagas | Contas pagas (valor cheio, mesmo sem data de pagamento) + pagamentos parciais + custos do negócio. |
| Contas a pagar / vencidas | Valor restante das contas em aberto; contas "a informar" são contadas à parte, nunca somadas. |
| Lucro líquido | Faturamento − anúncios − taxas − custos. Retirada não é custo: sai do negócio e entra no pessoal. |
| Lucro necessário por dia | (Pendências com valor − saldo, se ligado − previstas, se ligado − lucro já feito no período) ÷ dias restantes da meta. |

## 6. Regras de negócio

| Regra | Como funciona |
|---|---|
| Dinheiro | Sempre em centavos (inteiro). Nunca float. |
| Divisão igual | Cada um paga a metade; o centavo que sobra fica com quem pagou. |
| Divisão proporcional | Peso = renda mensal de cada um. Se alguém não informou renda, vira meio a meio. |
| Percentual combinado | Soma das fatias tem que dar 100%; senão vira meio a meio. |
| Gasto privado | Só quem pagou pode lançar; não é dividido; invisível para o parceiro. |
| Receita | Nunca é dividida. |
| Saldo | Considera só gastos compartilhados + acertos. Positivo = tem a receber. |
| Edição | Descrição, categoria e notas podem ser editadas. Valor e divisão não: exclui e lança de novo (evita divisão errada). |
| Renda | Só o próprio dono lê e edita. O parceiro vê apenas a proporção resultante. |
| Casal | Máximo 2 pessoas; cada pessoa em um casal só. |

A divisão é calculada **no banco** (`create_transaction`), não no app: é a fonte da verdade e não pode ser adulterada pelo navegador.

## 7. Privacidade, LGPD e separação

- Isolamento por casal garantido por RLS no Postgres (testado em `supabase/tests/rls_test.sql`).
- Dados financeiros são dados pessoais: precisa de Política de Privacidade e Termos antes do lançamento público.
- **Decisão pendente:** o que acontece quando o casal se separa. Proposta: cada um sai com os lançamentos privados e uma cópia do histórico compartilhado; o casal é arquivado; exclusão definitiva sob pedido. Precisa de definição jurídica antes de implementar.
- Exclusão de conta: implementar fluxo de "apagar meus dados" antes do lançamento.

## 8. Open Finance

**[Fato]** Um desenvolvedor de app de finanças relatou custos de cerca de R$ 2,5 mil/mês (Pluggy), R$ 6 mil/mês (Belvo) e R$ 1,5 mil de entrada (Tecnospeed). A página de preços da Pluggy não publica valores.

**[Decisão]** Fora do MVP. Substituir por: lançamento manual rápido → importação de extrato OFX/CSV → IA para categorizar. Reavaliar Open Finance quando a receita cobrir o custo.

## 9. Métricas de validação [Hipóteses a medir]

- Ativação: % de quem cria o casal e tem o parceiro aceito em até 7 dias
- Uso: lançamentos por casal por semana
- Retenção: casais ativos na semana 4
- Disposição a pagar: conversão do teste gratuito para assinatura

## 10. Roadmap

| Fase | Entrega |
|---|---|
| 0. Validação | Landing com lista de espera + teste pequeno de Meta Ads para medir interesse |
| 1. MVP (esta base) | Ver seção 5 |
| 2. Retenção | Cartões e fatura, parcelado, recorrências, lembrete de vencimento, importar extrato, IA categorizando, resumo mensal do casal, metas |
| 3. Monetização | Assinatura por casal (Asaas ou Stripe), teste grátis |
| 4. Escala | Open Finance, app nativo (Expo), plano família |

## Referências

- Relato de casal sobre apps e modelos de organização: https://www.tabnews.com.br/jeffcarlosbd/3fa59a8b-b39a-4e96-83de-e76e14c7d123
- Noh (conta compartilhada para casais): https://www.spacemoney.com.br/?p=310192
- Mobills e apps para casais: https://www.mobills.com.br/?p=95284
- Custo de Open Finance relatado por desenvolvedor: https://tabnews.com.br/GuilhermeVieira/resolvi-o-problema-do-open-finance-caro-que-postei-aqui-achei-uma-alternativa-e-ja-esta-em-producao
- Preços Pluggy (sob consulta): https://www.xpay.sh/saas-pricing/pluggy-ai/
