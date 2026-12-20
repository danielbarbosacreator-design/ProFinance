import { describe, expect, it } from "vitest";
import { finalKey, normalize, parseCSV, parseSpoken, parseDate, parseOFX, parseSignedAmount, parseTextList, placeItem, tableToItems } from "./parse";

const today = "2026-12-20";

describe("parseSignedAmount", () => {
  it("formatos comuns", () => {
    expect(parseSignedAmount("6500")).toBe(650000);
    expect(parseSignedAmount("R$ 1.234,56")).toBe(123456);
    expect(parseSignedAmount("-50.00")).toBe(-5000);
    expect(parseSignedAmount("(12,30)")).toBe(-1230);
    expect(parseSignedAmount("5 mil")).toBe(500000);
    expect(parseSignedAmount("238,03")).toBe(23803);
    expect(parseSignedAmount("abc")).toBeNull();
    expect(parseSignedAmount("0")).toBeNull();
  });
});

describe("parseDate", () => {
  it("datas brasileiras, ISO, OFX e dia/mês sem ano", () => {
    expect(parseDate("05/12/2026", today)).toBe("2026-12-05");
    expect(parseDate("5/1/27", today)).toBe("2027-01-05");
    expect(parseDate("2026-12-05", today)).toBe("2026-12-05");
    expect(parseDate("20261205120000[-3:BRT]", today)).toBe("2026-12-05");
    expect(parseDate("05/01", today)).toBe("2027-01-05");
    expect(parseDate("31/02/2026", today)).toBeNull();
  });
});

describe("parseTextList (print das Notas)", () => {
  it("lista de entradas com título", () => {
    const items = parseTextList("Entradas dez\nMarketeria 6500\nPro Creator 5000\nPaulo 3150\nAuto Excelência 700", today);
    expect(items.map((i) => [i.description, i.amountCents, i.direction])).toEqual([
      ["Marketeria", 650000, "receivable"],
      ["Pro Creator", 500000, "receivable"],
      ["Paulo", 315000, "receivable"],
      ["Auto Excelência", 70000, "receivable"],
    ]);
  });
  it("contas com dia, parcela e sem valor", () => {
    const items = parseTextList("Contas:\nLuz 238,03 dia 10\nCarro 1.250,00 3/12\nCondomínio\n11:42", today);
    expect(items[0]).toMatchObject({ description: "Luz", amountCents: 23803, day: 10, direction: "payable" });
    expect(items[1]).toMatchObject({ description: "Carro", amountCents: 125000, installment: { n: 3, of: 12 } });
    expect(items[2]).toMatchObject({ description: "Condomínio", amountCents: null, off: "sem_valor" });
    expect(items).toHaveLength(3);
    expect(items[1].notes).toBe("Carro 1.250,00 3/12");
  });
  it("ignora a data e os botões do topo do print", () => {
    const items = parseTextList("‹ Notas\n20 de dezembro de 2026 às 11:42\nEntradas dez\nPaulo 3150\nConcluído", today);
    expect(items.map((i) => i.description)).toEqual(["Paulo"]);
  });
  it("sinal na frente muda o tipo e data completa vira vencimento", () => {
    const items = parseTextList("+ Freela 800\n- Mercado R$ 230,50 05/12/2026", today);
    expect(items[0]).toMatchObject({ direction: "receivable", amountCents: 80000 });
    expect(items[1]).toMatchObject({ direction: "payable", amountCents: 23050, date: "2026-12-05" });
  });
});

describe("parseCSV", () => {
  it("ponto e vírgula, aspas e BOM", () => {
    expect(parseCSV('\uFEFFData;Descrição;Valor\n05/12/2026;"Mercado; centro";-230,50\n')).toEqual([
      ["Data", "Descrição", "Valor"],
      ["05/12/2026", "Mercado; centro", "-230,50"],
    ]);
  });
});

describe("tableToItems", () => {
  it("planilha de contas sem sinal: tudo a pagar, sem inventar data", () => {
    const { items } = tableToItems(
      [
        ["Conta", "Valor", "Vencimento", "Obs"],
        ["Aluguel", 1200, "", "reajusta em março"],
        ["Internet", "99,90", "10", ""],
        ["Total", 1299.9, "", ""],
      ],
      { statement: false, today },
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ description: "Aluguel", amountCents: 120000, direction: "payable", date: null, notes: "reajusta em março" });
    expect(items[1]).toMatchObject({ day: 10, amountCents: 9990 });
  });
  it("coluna tipo decide entrada ou saída", () => {
    const { items } = tableToItems(
      [
        ["Descrição", "Valor", "Tipo"],
        ["Pro Creator", "5000", "Entrada"],
        ["Luz", "238,03", "Saída"],
      ],
      { statement: false, today },
    );
    expect(items.map((i) => i.direction)).toEqual(["receivable", "payable"]);
  });
  it("extrato CSV do banco (Nubank conta): sinal decide, identificador evita duplicar, pago na data", () => {
    const rows = parseCSV("Data,Valor,Identificador,Descrição\n18/12/2026,-59.99,abc-1,Compra Shopee\n19/12/2026,870.00,abc-2,Transferência recebida\n10/12/2026,-699.63,abc-3,Pagamento de fatura");
    const { items } = tableToItems(rows, { statement: true, today, source: "nubank" });
    expect(items[0]).toMatchObject({ direction: "payable", amountCents: 5999, paidOn: "2026-12-18", key: "csv:nubank:abc-1" });
    expect(items[1]).toMatchObject({ direction: "receivable", amountCents: 87000 });
    expect(items[2].off).toBe("interno");
  });
  it("fatura de cartão em CSV: compra positiva é saída", () => {
    const rows = parseCSV("date,title,amount\n2026-12-18,Shopee,59.99\n2026-12-18,Pagamento recebido,-699.63");
    const { items } = tableToItems(rows, { statement: true, today });
    expect(items[0]).toMatchObject({ direction: "payable", amountCents: 5999 });
    expect(items[1]).toMatchObject({ direction: "receivable", off: "interno" });
  });
  it("colunas de entrada e saída separadas", () => {
    const { items } = tableToItems(
      [
        ["Data", "Histórico", "Crédito", "Débito"],
        ["01/12/2026", "Pix recebido", "500,00", ""],
        ["02/12/2026", "Boleto", "", "120,00"],
      ],
      { statement: true, today },
    );
    expect(items.map((i) => [i.direction, i.amountCents])).toEqual([
      ["receivable", 50000],
      ["payable", 12000],
    ]);
  });
  it("sem cabeçalho reconhecível avisa", () => {
    expect(tableToItems([["a", "b"], ["c", "d"]], { statement: false, today }).error).toMatch(/colunas/);
  });
});

describe("parseOFX", () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>0260<ACCTID>12345-6</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261218000000[-3:BRT]<TRNAMT>-59.99<FITID>f1<MEMO>Compra no débito - Shopee</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261219<TRNAMT>870.00<FITID>f2<MEMO>Transferência recebida</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210<TRNAMT>-50.00<FITID>f3<MEMO>Aplicação RDB</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  it("lê lançamentos com FITID e marca movimento interno", () => {
    const { items } = parseOFX(ofx, today);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ key: "ofx:12345-6:f1", direction: "payable", amountCents: 5999, paidOn: "2026-12-18" });
    expect(items[1]).toMatchObject({ direction: "receivable", amountCents: 87000 });
    expect(items[2].off).toBe("interno");
  });
});

describe("placeItem e finalKey", () => {
  it("sem data usa o mês escolhido; dia vira vencimento; chave leva o mês", () => {
    const [luz] = parseTextList("Luz 238,03 dia 31", today);
    expect(placeItem(luz, "2027-02-01")).toEqual({ referenceMonth: "2027-02-01", dueDate: "2027-02-28" });
    expect(finalKey(luz, "2027-02-01")).toBe(`${luz.key}:2027-02`);
  });
  it("normalize tira acento e símbolos", () => {
    expect(normalize("Auto  Excelência!")).toBe("auto excelencia");
  });
});

describe("parseSpoken (Falar)", () => {
  it("frases do dia a dia", () => {
    const items = parseSpoken("Inclua uma nova conta de luz de 238 reais dia 10. Recebi 5 mil do Pro Creator. Internet 99,90", today);
    expect(items.map((i) => [i.description, i.amountCents, i.direction, i.day])).toEqual([
      ["Luz", 23800, "payable", 10],
      ["Pro Creator", 500000, "receivable", null],
      ["Internet", 9990, "payable", null],
    ]);
  });
  it("vírgula separa frases, mas não o decimal", () => {
    const items = parseSpoken("despesa mercado 230,50, gasolina 150 reais", today);
    expect(items.map((i) => [i.description, i.amountCents])).toEqual([
      ["Mercado", 23050],
      ["Gasolina", 15000],
    ]);
  });
  it("'paguei' não cria conta paga sozinho: vem desmarcado", () => {
    const [i] = parseSpoken("Paguei a conta de água de 80 reais", today);
    expect(i).toMatchObject({ description: "Água", amountCents: 8000, off: "pago" });
  });
  it("parcela falada", () => {
    const [i] = parseSpoken("Adicione notebook 450 reais parcela 4 de 10", today);
    expect(i).toMatchObject({ description: "Notebook", amountCents: 45000, installment: { n: 4, of: 10 } });
  });
});
