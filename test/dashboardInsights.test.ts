import { describe, expect, it } from "vitest";
// @ts-expect-error módulo do navegador, sem tipos
import * as insights from "../assets/dashboard/insights.js";
// @ts-expect-error módulo do navegador, sem tipos
import * as links from "../assets/dashboard/links.js";

const { NO_BUDGET, agendaGap, budgetLevel, cashOf, filterTransactions, findAlerts, findUpcoming, fixedCosts, freeToInvest, monthCycle, monthPace, overBudget, parseMoney, positionsCsv, reserveMonths, runningTotal, splitContribution, toCsv, todayRoom, topPlaces, unbudgeted } = insights;
const money = (value: number) => `R$ ${value}`;
const spending = (name: string, amountToSpent: number, amountSpent: number) => ({ name, kind: "SPENDING", amountToSpent, amountSpent });

describe("ritmo do mês", () => {
  it("usa o ciclo da AUVP e cai para o mês do calendário sem ele", () => {
    const months = [{ reference_month: "2026-12", start_date: "2026-11-25T00:00:00Z", end_date: "2026-12-24" }];
    expect(monthCycle({ months }, "2026-12")).toEqual({ start: "2026-11-25", end: "2026-12-24" });
    expect(monthCycle(undefined, "2028-02")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });

  it("soma os gastos dia a dia, com zero nos dias que a AUVP não manda", () => {
    const cycle = { start: "2026-11-30", end: "2026-12-29" };
    const days = [{ date: "2026-12-02T03:00:00Z", total: 5 }, { date: "2026-11-30", total: 1 }, { date: "2026-12-30", total: 99 }];
    expect(runningTotal(days, cycle, "2026-12-03").map((item: { total: number }) => item.total)).toEqual([1, 1, 6, 6]);
    expect(runningTotal(days, cycle)).toHaveLength(30);
    expect(runningTotal(days, cycle, "2026-11-01")).toEqual([]);
  });

  it("divide o que resta pelos dias que faltam, contando hoje e sem as metas de poupança", () => {
    const budgets = [spending("Conforto", 1000, 700), { ...spending("Metas", 500, 0), kind: "SAVINGS" }];
    const cycle = { start: "2026-12-01", end: "2026-12-30" };
    expect(monthPace(budgets, cycle, "2026-12-21")).toMatchObject({ limit: 1000, left: 300, daysLeft: 10, perDay: 30, elapsedShare: 0.7, projected: 1000 });
    expect(monthPace(budgets, cycle, "2026-12-03").projected).toBeUndefined();
    expect(monthPace(budgets, cycle, "2026-12-31")).toBeUndefined();
    expect(monthPace([spending("Conforto", 100, 150)], cycle, "2026-12-21").perDay).toBe(0);
  });

  it("não repete na projeção o aluguel que já caiu e soma o que falta cair", () => {
    const recurrences = { recurrences: [
      { type: "DEBIT", amount: 400, occurrence: { state: "POSTED" } }, { type: "DEBIT", amount: 50, occurrence: { state: "FORECAST" } },
      { type: "CREDIT", amount: 999, occurrence: { state: "POSTED" } }, { type: "DEBIT", amount: 7, occurrence: { state: "OUT_OF_RANGE" } },
    ] };
    expect(fixedCosts(recurrences)).toEqual({ posted: 400, pending: 50 });
    expect(fixedCosts(undefined)).toEqual({ posted: 0, pending: 0 });
    const pace = monthPace([spending("Fixos", 1000, 600)], { start: "2026-12-01", end: "2026-12-30" }, "2026-12-10", { fixed: fixedCosts(recurrences) });
    expect(pace.projected).toBe(600 + 400 + 50);
  });

  it("diz quanto ainda cabe hoje, descontando o que já saiu no dia", () => {
    const pace = { left: 300, daysLeft: 4 };
    expect(todayRoom(pace, 100)).toEqual({ room: 0, spentToday: 100, next: 3, perNextDay: 100 });
    expect(todayRoom(pace, 0)).toMatchObject({ room: 75, perNextDay: 75 });
    expect(todayRoom(pace, 500)).toMatchObject({ room: -300, perNextDay: 100 });
    expect(todayRoom({ left: 50, daysLeft: 1 }, 10)).toMatchObject({ room: 50, next: 0, perNextDay: 0 });
    expect(todayRoom(undefined, 10)).toBeUndefined();
  });

  it("junta as compras do mesmo lugar para explicar o estouro", () => {
    expect(topPlaces([{ description: "iFood", amount: -10 }, { description: "IFOOD ", amount: -5 }, { description: "Uber", amount: -12 }], 1)).toEqual([{ name: "iFood", total: 15, count: 2 }]);
  });

  it("calcula quantos meses a reserva cobre só com meses fechados", () => {
    const cashflow = { months: [{ reference_month: "2026-10", expense: 100 }, { reference_month: "2026-11", expense: 300 }, { reference_month: "2026-12", expense: 5 }] };
    const accounts = { accounts: [{ balance: 400 }, { balance: 99, currency: "USD" }] };
    const investments = { positions: [{ name: "Tesouro Selic 2029", balance: 200 }, { name: "CDB", balance: 900 }] };
    expect(reserveMonths({ accounts, cashflow, investments }, "2026-12")).toEqual({ average: 200, count: 2, cash: 400, selic: 200, cards: undefined, net: 600, months: 3, toSix: 600 });
    // Desconta os cartões como o Patrimônio; sem eles sobrando nada, não vira reserva.
    expect(reserveMonths({ accounts, cashflow, investments, networth: { liabilities: { creditCards: 500 } } }, "2026-12")).toMatchObject({ net: 100, months: 0.5, toSix: 1100 });
    expect(reserveMonths({ accounts, cashflow, networth: { liabilities: { creditCards: 500 } } }, "2026-12")).toMatchObject({ net: -100 });
    expect(reserveMonths({ accounts, cashflow: { months: [] } }, "2026-12")).toBeUndefined();
  });

  it("desconta o gasto sem orçamento e nunca libera mais que a sobra da renda", () => {
    const budgets = [spending("Conforto", 1000, 700)];
    const cycle = { start: "2026-12-01", end: "2026-12-30" };
    const pace = (expenses: number, remaining: number) => monthPace(budgets, cycle, "2026-12-21", { expenses, remaining });
    expect(unbudgeted(budgets, 800)).toBe(100);
    expect(unbudgeted(budgets, 650)).toBe(0);
    expect(pace(800, 5000)).toMatchObject({ outside: 100, left: 200, perDay: 20, byIncome: false });
    expect(pace(800, 50)).toMatchObject({ left: 50, perDay: 5, byIncome: true });
    expect(pace(800, -50).perDay).toBe(0);
  });
});

describe("avisos", () => {
  const today = "2026-12-28";
  const titles = (input: object) => findAlerts(input, today, money).map((alert: { title: string }) => alert.title);

  it("põe o mais grave primeiro", () => {
    const found = findAlerts({
      budget: { budgets: [spending("Prazeres", 100, 130), spending("Conforto", 100, 95)], uncategorizedCount: 1 },
      pace: { elapsedShare: 0.8 },
    }, today, money);
    expect(found.map((alert: { level: string }) => alert.level)).toEqual(["critical", "warning", "info"]);
    expect(found[0]).toMatchObject({ detail: "R$ 30 acima do limite", go: { filter: { budget: "Prazeres" } } });
    expect(found[2]).toMatchObject({ title: "1 transação sem orçamento", go: { filter: { budget: NO_BUDGET } } });
  });

  it("sobe o gasto sem orçamento para alerta acima de 5% do mês", () => {
    const budget = { budgets: [spending("Conforto", 1000, 90)], uncategorizedCount: 2 };
    expect(findAlerts({ budget, expenses: 100 }, today, money)[0]).toMatchObject({ level: "warning", title: "R$ 10 sem orçamento", detail: "2 transações para classificar na AUVP" });
    expect(findAlerts({ budget, expenses: 92 }, today, money)[0]).toMatchObject({ level: "info" });
  });

  it("não avisa de orçamento dentro do ritmo nem de mês encerrado", () => {
    const budget = { budgets: [spending("Conforto", 100, 85)] };
    expect(titles({ budget, pace: { elapsedShare: 0.9 } })).toEqual([]);
    expect(titles({ budget })).toEqual([]);
  });

  it("usa a mesma regra na barra: 3 pontos de folga e nunca para poupança", () => {
    const pace = { elapsedShare: 0.9 };
    expect(budgetLevel(spending("Fixos", 1000, 903), pace)).toBe("");
    expect(budgetLevel(spending("Fixos", 1000, 940), pace)).toBe("warning");
    expect(budgetLevel(spending("Fixos", 1000, 1001), undefined)).toBe("critical");
    expect(budgetLevel({ ...spending("Metas", 100, 200), kind: "SAVINGS" }, pace)).toBe("");
  });

  it("avisa de fatura próxima ou vencida, e ignora paga, antiga e distante", () => {
    const bill = (dueDate: string, status = "CLOSED", paid = 0) => ({ dueDate, status, total: 50, paid });
    const bills = [bill("2026-12-28"), bill("2027-01-02", "PAID"), bill("2027-01-02", "CLOSED", 50), bill("2026-11-10"), bill("2027-02-01"), bill("2026-12-01", "OVERDUE")];
    expect(titles({ accounts: { cards: [{ name: "Azul", bills }] } })).toEqual(["Fatura vencida: Azul", "Fatura de Azul vence hoje"]);
  });

  it("põe em primeiro a fatura que o saldo não cobre, descontando as anteriores", () => {
    const card = (name: string, dueDate: string, amount: number, paid = 0) => ({ name, bills: [{ dueDate, status: "CLOSED", total: amount, paid }] });
    const found = findAlerts({
      budget: { budgets: [spending("Prazeres", 100, 130)] },
      accounts: { accounts: [{ name: "Banco", balance: 100 }, { name: "Dólar", balance: 900, currency: "USD" }], cards: [card("Verde", "2027-01-03", 60), card("Azul", "2026-12-30", 80, 10)] },
    }, today, money);
    expect(found.map((alert: { title: string }) => alert.title)).toEqual(["Faltam R$ 30 para a fatura de Verde", "Prazeres passou do orçamento", "Fatura de Azul vence em 2 dias"]);
    expect(found[0].detail).toBe("Vence em 6 dias: R$ 60. Pagando a anterior, restam R$ 30 em contas.");
    expect(found[2].detail).toBe("R$ 70. O saldo em contas cobre.");
  });

  it("junta três estouros ou mais em um aviso só", () => {
    const budgets = [spending("A", 100, 130), spending("B", 100, 110), spending("C", 100, 120), spending("D", 100, 99)];
    const found = findAlerts({ budget: { budgets }, pace: { elapsedShare: 0.5 } }, today, money);
    expect(found[0]).toMatchObject({ level: "critical", title: "3 orçamentos passaram do limite", detail: "A, C e B: R$ 60 no total", go: { card: "budget" } });
    expect(found.slice(1).map((alert: { title: string }) => alert.title)).toEqual(["D está perto do limite"]);
  });

  it("não afirma nada sobre o saldo sem a lista de contas", () => {
    expect(cashOf(undefined)).toBeUndefined();
    expect(cashOf({ cards: [] })).toBeUndefined();
    expect(agendaGap([{ date: "2027-01-01", sign: -1, amount: 5 }], undefined)).toBeUndefined();
  });

  it("acha o pior dia da conta sem contar vencimento de investimento", () => {
    const item = (date: string, sign: number, amount: number, note = "recorrência") => ({ date, sign, amount, note });
    const items = [item("2027-01-01", -1, 80), item("2027-01-05", 1, 200), item("2027-01-05", -1, 90), item("2027-01-20", 1, 999, "vencimento"), item("2027-01-25", -1, 100)];
    expect(agendaGap(items, 100)).toEqual({ date: undefined, missing: 0 });
    expect(agendaGap(items, 50)).toEqual({ date: "2027-01-01", missing: 30 });
    expect(agendaGap(items, 10)).toEqual({ date: "2027-01-01", missing: 70 });
  });

  it("ordena os estouros pelo excesso e ignora metas", () => {
    expect(overBudget([spending("A", 100, 110), spending("B", 100, 150), spending("C", 100, 90), { ...spending("Metas", 1, 9), kind: "SAVINGS" }]).map((item: { name: string }) => item.name)).toEqual(["B", "A"]);
    expect(overBudget(undefined)).toEqual([]);
  });

  it("avisa de conta parada", () => {
    expect(titles({ accounts: { accounts: [{ name: "Banco", lastSyncedAt: "2026-12-20" }, { name: "Manual" }, { name: "Em dia", lastSyncedAt: today }] } }))
      .toEqual(["Banco sem atualizar há 8 dias"]);
  });
});

describe("próximos 30 dias", () => {
  const today = "2026-12-28";
  const upcoming = (input: object) => findUpcoming(input, today).map((item: { date: string; name: string; sign: number }) => `${item.date} ${item.name} ${item.sign}`);

  it("junta faturas, recorrências e vencimentos por data", () => {
    expect(upcoming({
      accounts: { cards: [{ name: "Azul", openBill: { projectedTotal: 5 }, bills: [{ dueDate: "2026-12-10", status: "CLOSED", total: 9 }, { dueDate: "2026-11-10", status: "CLOSED", total: 9 }] }] },
      recurrences: { recurrences: [
        { description: "Aluguel", type: "DEBIT", amount: 1, dayOfMonth: 5, occurrence: { state: "POSTED" } },
        { description: "Salário", type: "CREDIT", amount: 1, dayOfMonth: 30, occurrence: { state: "FORECAST" } },
        { description: "Encerrada", type: "DEBIT", amount: 1, dayOfMonth: 5, occurrence: { state: "OUT_OF_RANGE" } },
      ] },
      investments: { upcoming_maturities: [{ name: "CDB", due_date: "2027-01-20", balance: 1 }, { name: "LCI", due_date: "2027-06-01", balance: 1 }] },
    })).toEqual(["2026-12-30 Salário 1", "2027-01-05 Aluguel -1", "2027-01-10 Fatura Azul -1", "2027-01-20 CDB 1"]);
  });

  it("mostra a fatura fechada a vencer uma vez só e respeita fevereiro", () => {
    const accounts = { cards: [{ name: "Azul", openBill: { projectedTotal: 5 }, bills: [{ dueDate: "2027-01-31", status: "CLOSED", total: 9 }] }] };
    expect(findUpcoming({ accounts }, "2027-01-30").map((item: { date: string; amount: number }) => [item.date, item.amount])).toEqual([["2027-01-31", 9], ["2027-02-28", 5]]);
    expect(upcoming({})).toEqual([]);
  });
});

describe("simulador de aporte", () => {
  it("só libera a sobra que os orçamentos não preveem gastar", () => {
    expect(freeToInvest(1000, { left: 400 })).toEqual({ remaining: 1000, reserved: 400, free: 600 });
    expect(freeToInvest(100, { left: 400 }).free).toBe(0);
    expect(freeToInvest(100, { left: -50 }).free).toBe(100);
    expect(freeToInvest(undefined, undefined)).toBeUndefined();
  });

  const sum = (plan: Array<{ add: number }>) => Math.round(plan.reduce((total, item) => total + item.add * 100, 0));

  it("reparte só entre as classes abaixo do alvo, sem perder centavos", () => {
    const plan = splitContribution(1000, [{ target: 50, current: 9000 }, { target: 30, current: 0 }, { target: 20, current: 1000 }]);
    expect(plan[0].add).toBe(0);
    expect(plan[1].add).toBeGreaterThan(plan[2].add);
    expect(sum(plan)).toBe(100_000);
    expect(sum(splitContribution(100, [1, 1, 1].map((target) => ({ target, current: 0 }))))).toBe(10_000);
  });

  it("chega exatamente no alvo quando o valor basta, mesmo com alvos que não somam 100", () => {
    const plan = splitContribution(100, [{ target: 30, current: 50 }, { target: 30, current: 50 }]);
    expect(plan.map((item: { add: number; afterShare: number }) => [item.add, item.afterShare])).toEqual([[50, 50], [50, 50]]);
  });

  it("aguenta aporte zero, carteira vazia e falta de alvo", () => {
    expect(splitContribution(0, [{ target: 100, current: 0 }])[0]).toMatchObject({ add: 0, nowShare: 0, afterShare: 0 });
    expect(splitContribution(10, [])).toEqual([]);
  });

  it("lê valores escritos em português", () => {
    expect(["1.234,56", "1234,56", "1234.56", "1.000", "R$ 2.500", "", "abc"].map(parseMoney)).toEqual([1234.56, 1234.56, 1234.56, 1000, 2500, 0, 0]);
  });
});

describe("transações", () => {
  const items = [
    { date: "2026-12-02T03:00:00Z", description: "Mercado", amount: -10.5, budget: "Conforto", account: "Azul" },
    { date: "2026-12-02", description: "Salário", amount: 100, account: "Banco" },
    { date: "2026-12-03", description: "=HYPERLINK(\"x\")", amount: -5, account: "Azul" },
    { date: "2026-12-03", description: "Pagamento", amount: -99, account: "Banco", internalTransfer: true },
  ];
  const found = (filter: object) => filterTransactions(items, filter).map((item: { description: string }) => item.description);

  it("combina os filtros e não conta transferência como gasto", () => {
    expect(found({})).toHaveLength(4);
    expect(found({ date: "2026-12-02", kind: "out" })).toEqual(["Mercado"]);
    expect(filterTransactions(items, { kind: "out" }, new Set(["Conforto"]))).toHaveLength(1);
    expect(found({ kind: "in" })).toEqual(["Salário"]);
    expect(found({ budget: NO_BUDGET })).toEqual(["=HYPERLINK(\"x\")"]);
    expect(found({ account: "Azul", text: " MERC " })).toEqual(["Mercado"]);
  });

  it("exporta CSV em português sem deixar descrição virar fórmula", () => {
    const lines = toCsv(items).split("\r\n");
    expect(lines[0]).toBe("\uFEFFData;Descrição;Valor;Orçamento;Conta;Parcela;Situação");
    expect(lines[1]).toBe('"2026-12-02";"Mercado";-10,50;"Conforto";"Azul";"";""');
    expect(lines[3]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(lines[4]).toContain("Transferência interna");
  });
});

describe("telas da AUVP", () => {
  const all = links.SITES.flatMap((site: { links: Array<{ url: string }> }) => site.links.map((link) => link.url)) as string[];

  it("só aponta para sites da AUVP, por https e sem repetir", () => {
    for (const url of all) expect(url).toMatch(/^https:\/\/([a-z-]+\.)*(auvp\.com\.br|aulasauvp\.com\.br|auvp\.pro|auvpagro\.com\.br|auvpnews\.com\.br)(\/|$)/);
    expect(new Set(all).size).toBe(all.length);
  });

  it("busca por assunto, sem acento, com o nome antes da palavra relacionada", () => {
    const titles = (text: string) => links.searchLinks(text).map((link: { title: string }) => link.title);
    expect(titles("orcamento")).toEqual(["Orçamento", "Orçamento doméstico"]);
    expect(titles("financas cartao")).toEqual(["Faturas", "Contas e cartões"]);
    expect(titles("dividend").slice(0, 2)).toEqual(["Agenda de dividendos", "Previsão de dividendos"]);
    expect(titles("aulas")[0]).toMatch(/^Aulas/);
    expect(titles("")).toHaveLength(all.length);
    expect(titles("xyz")).toEqual([]);
    expect(new Set(titles("")).size).toBe(all.length);
  });

  it("põe as telas mais abertas primeiro e completa com as comuns", () => {
    const titles = (visits: object) => links.favoriteLinks(visits).map((link: { title: string }) => link.title);
    expect(titles({})).toEqual(["Transações", "Orçamento", "Faturas", "Diagrama do Cerrado", "Agenda de dividendos", "Fóruns"]);
    expect(titles({ "https://analitica.auvp.com.br/fiis": 2, "https://financas.auvp.com.br/dashboard/invoices": 5, "https://antigo.auvp.com.br/x": 9 }))
      .toEqual(["Faturas", "FIIs", "Transações", "Orçamento", "Diagrama do Cerrado", "Agenda de dividendos"]);
  });

  it("leva o ativo para a página do tipo dele, e só quando o código é válido", () => {
    expect(links.assetUrl("WEGE3", "stock")).toBe("https://analitica.auvp.com.br/acoes/WEGE3");
    expect(links.assetUrl("HGLG11", "fii")).toBe("https://analitica.auvp.com.br/fiis/HGLG11");
    expect(links.assetUrl("../x", "stock")).toBeUndefined();
    expect(links.assetUrl("WEGE3", "outro")).toBeUndefined();
  });
});

it("exporta investimentos com número em português e célula vazia para N/A", () => {
  const [, line] = positionsCsv([{ code: "BOVA11", name: "=1", type: "ETF", balance: 10.5, market: { dividend_yield: "N/A", p_vp: "1.2" } }]).split("\r\n");
  expect(line).toBe(`"BOVA11";"'=1";"ETF";"";10,50;"";"";"";"";"";"";1,20`);
});
