/**
 * Abre o painel com dados fictícios, para mexer na interface sem login:
 * `npm run dashboard:demo`. Cenários difíceis: `-- aperto` (mês estourado, quase
 * sem aporte, muito gasto sem orçamento) e `-- grande` (milhões, nomes longos e
 * Diagrama do Cerrado preenchido).
 */
import { DashboardData, shiftMonth } from "../src/dashboard/data.js";
import { memoryLayout } from "../src/dashboard/layout.js";
import { startDashboardServer } from "../src/dashboard/server.js";
import { ALL_AUVP_MODULES } from "../src/mcp/modules.js";
import { jsonResult } from "../src/mcp/tool-utils.js";

type Args = Record<string, any>;
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
const dayFrom = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const round = (value: number) => Math.round(value * 100) / 100;
const sum = (values: number[]) => round(values.reduce((total, value) => total + value, 0));

const scenario = process.argv[1]?.endsWith("dashboard-demo.ts") ? process.argv[2] : undefined;
const tight = scenario === "aperto";
const big = scenario === "grande";
/** Multiplica dinheiro, sem mexer em percentuais. */
const size = big ? 37.31 : 1;

// Tudo o que o painel mostra sai das mesmas transações e posições: as contas têm de fechar.
const INCOME = round(10_000 * size);
const budgets: Array<[name: string, kind: string, goal: number, spent: number]> = [
  ["Custos Fixos", "SPENDING", 30, round((tight ? 4_180 : 2_710) * size)], ["Conforto", "SPENDING", 15, round((tight ? 2_630 : 1_290) * size)],
  ["Metas", "SAVINGS", 15, tight ? 0 : round(900 * size)], ["Prazeres", "SPENDING", 10, round((tight ? 1_890 : 1_104.5) * size)],
  ["Conhecimento", "SPENDING", 5, round(120 * size)], ["Liberdade Financeira", "SAVINGS", 25, tight ? 0 : round(2_500 * size)],
];
const goalOf = (name: string) => budgets.find((item) => item[0] === name)![3];
const RENT = round(1_900 * size);
const STREAMING = 55.9;
const shops: Array<[name: string, budget: number, weight: number]> = [
  ["Supermercado Bom Preço", 0, 1.6], ["Farmácia Central", 0, 0.5], ["iFood", 3, 0.4], ["Uber", 1, 0.2],
  ["Posto Avenida", 0, 1], ["Cinema Shopping Norte", 3, 0.3], ["Livraria Cultura", 4, 0.4], ["Padaria da Esquina", 1, 0.15],
  ["Mercado Livre", 1, 0.9], ["Restaurante Sabor de Minas", 3, 0.6],
  ["PIX ENVIADO MARIA APARECIDA DOS SANTOS OLIVEIRA", 1, 0.8], ["<b>Loja</b>", 3, 0.3],
];
const categories = ["Outros gastos", "Moradia", "Mercado", "Restaurantes", "Transporte", "Saúde", "Lazer", "Educação", "Compras", "Assinaturas", "Transferências para pessoas"];
const categoryOf = (description: string) =>
  [/^$/, /Aluguel/, /Supermercado|Padaria/, /iFood|Restaurante/, /Uber|Posto/, /Farmácia/, /Cinema/, /Livraria/, /Mercado Livre|Loja/, /Streaming/, /PIX/].findIndex((pattern) => pattern.test(description));
/** Os meses variam, mas sempre do mesmo jeito. */
const age = (reference: string) =>
  (Number(month.slice(0, 4)) - Number(reference.slice(0, 4))) * 12 + Number(month.slice(5)) - Number(reference.slice(5));
const factor = (reference: string) => (age(reference) === 0 ? 1 : round([0.94, 1.32, 1.05, 2.7, 1.18, 0.9, 2.4, 1.1][age(reference) % 8]! * (1 - Math.floor(age(reference) / 8) * 0.13)));
/** No aperto, só o mês passado teve aporte. */
const savedTight = (reference: string) => (age(reference) === 1 ? 0.3 : 0);
/** Alguns meses sem aporte e, com o gasto alto, alguns que estouram a renda. */
const saved = (reference: string) => (age(reference) === 0 ? 1 : [0.8, 1, 0.5, 0, 0, 1.1, 0, 0.7][age(reference) % 8]!);
const incomeOf = (reference: string) => (age(reference) === 0 ? INCOME : round([10_000, 10_000, 9_400, 9_400, 9_400, 13_800, 9_400, 9_400][age(reference) % 8]! * size));
const byMonth = new Map<string, Args[]>();
function transactionsOf(reference: string): Args[] {
  const cached = byMonth.get(reference);
  if (cached) return cached;
  const scale = factor(reference);
  const lastDay = reference === month ? Number(today.slice(8)) : 28;
  const on = (day: number) => `${reference}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
  const bank = { account: "Conta corrente" };
  const list: Args[] = [
    { date: on(5), description: "Salário", amount: incomeOf(reference), type: "CREDIT", ...bank },
    { date: on(5), description: "Aluguel", amount: -RENT, type: "DEBIT", budget: "Custos Fixos", ...bank },
    { date: on(6), description: "Aporte Tesouro Direto", amount: -round((tight ? 2_500 * savedTight(reference) : goalOf("Liberdade Financeira") * saved(reference))), type: "DEBIT", budget: "Liberdade Financeira", ...bank },
    { date: on(6), description: "Reserva da viagem", amount: -round(tight ? 0 : goalOf("Metas") * saved(reference)), type: "DEBIT", budget: "Metas", ...bank },
    { date: on(12), description: "Streaming", amount: -STREAMING, type: "DEBIT", budget: "Conforto", account: "Cartão Dia a Dia" },
    { date: on(20), description: "Transferência para poupança", amount: -1_000, type: "DEBIT", internalTransfer: true, ...bank },
    ...(tight ? [890, 1_120.4, 385.9] : [34.9, 61, 18.4]).map((amount, index) => ({ date: on(9 + index * 6), description: `COMPRA CARTAO ${4_410 + index}`, amount: -amount, type: "DEBIT", account: "Cartão Exemplo Black" })),
  ];
  budgets.forEach(([budget, kind, , spent], position) => {
    if (kind === "SAVINGS") return;
    const fixed = budget === "Custos Fixos" ? RENT : budget === "Conforto" ? STREAMING : 0;
    const target = round((spent - fixed) * scale);
    const own = shops.filter(([, index]) => index === position);
    const raw = Array.from({ length: own.length * (position === 4 ? 3 : 10) }, (_, index) => {
      const [description, , weight] = own[index % own.length]!;
      return { description, day: 1 + ((index * 11 + position * 5) % 28), weight: (20 + ((index * 7_919) % 80)) * weight };
    }).filter((item) => item.day <= lastDay);
    const whole = raw.reduce((total, item) => total + item.weight, 0);
    const amounts = raw.map((item) => round((item.weight / whole) * target));
    amounts[0] = round(amounts[0]! + target - sum(amounts));
    raw.forEach((item, index) => list.push({
      date: on(item.day), description: item.description, amount: -amounts[index]!, type: "DEBIT", budget,
      account: ["Cartão Exemplo Black", "Conta corrente", "Cartão Exemplo Black", "Cartão Dia a Dia"][index % 4],
      ...(item.description === "Mercado Livre" ? { installment: "2/6" } : {}),
    }));
  });
  for (let index = list.length - 1; index >= 0; index -= 1) if (!list[index]!.amount) list.splice(index, 1);
  list.sort((a, b) => b.date.localeCompare(a.date)).forEach((item, index) => { item.id = index + 1; item.categoryId = categoryOf(item.description); });
  byMonth.set(reference, list);
  return list;
}
const savings = new Set(budgets.filter(([, kind]) => kind === "SAVINGS").map(([name]) => name));
const spent = (reference: string, pick: (item: Args) => boolean) =>
  sum(transactionsOf(reference).filter((item) => item.type === "DEBIT" && !item.internalTransfer && pick(item)).map((item) => -item.amount));
const totals = (reference: string) => {
  const expenses = spent(reference, (item) => !savings.has(item.budget));
  const invested = spent(reference, (item) => savings.has(item.budget));
  const income = incomeOf(reference);
  return { income, expenses, invested, investedPercentOfIncome: round((invested / income) * 100), remaining: round(income - expenses - invested) };
};

const position = (type: string, code: string, name: string, balance: number, extra: Args = {}) => ({
  id: code, type, code, name, balance: round(balance * size), institution: big ? "Corretora Exemplo Distribuidora de Títulos S.A." : "Corretora Exemplo", currency: "BRL", ...extra,
  ...(extra.quantity ? { quantity: type === "FIXED_INCOME" ? round(extra.quantity * size) : Math.round(extra.quantity * size) } : {}),
  ...(extra.gain ? { gain: round(extra.gain * size), invested: round((extra.invested ?? 0) * size) } : {}),
});
const positions = [
  position("FIXED_INCOME", "TD1", "Tesouro IPCA+ 2035", 21_050, { quantity: 9.4, gain: 1_920, invested: 19_130, due_date: "2035-05-15", subtype: "TREASURY" }),
  position("FIXED_INCOME", "TD2", "Tesouro Selic 2029", 9_870.42, { quantity: 0.6, gain: 870.42, invested: 9_000, due_date: "2029-03-01", subtype: "TREASURY" }),
  position("FIXED_INCOME", "CDB1", "CDB Banco Exemplo 110% CDI", 8_000, { due_date: dayFrom(23), subtype: "CDB" }),
  position("FIXED_INCOME", "LCI1", "LCI Banco Modelo 94% CDI", 5_215.3, { gain: 215.3, invested: 5_000, due_date: dayFrom(210), subtype: "LCI" }),
  position("ETF", "IVVB11", "iShares S&P 500", 12_300, { quantity: 30 }),
  position("ETF", "BOVA11", "iShares Ibovespa", 4_020, { quantity: 30 }),
  position("EQUITY", "WEGE3", "WEG ON", 9_418, { quantity: 200, subtype: "STOCK" }),
  position("EQUITY", "ITSA4", "Itaúsa PN", 5_340, { quantity: 500, subtype: "STOCK" }),
  position("EQUITY", "BBAS3", "Banco do Brasil ON", 4_410, { quantity: 180, subtype: "STOCK" }),
  position("EQUITY", "EGIE3", "Engie Brasil ON", 3_760, { quantity: 90, subtype: "STOCK" }),
  position("EQUITY", "HGLG11", "Pátria Log", 7_436, { quantity: 50, subtype: "STOCK" }),
  position("EQUITY", "KNRI11", "Kinea Renda Imobiliária", 4_380, { quantity: 30, subtype: "STOCK" }),
  position("MUTUAL_FUND", "00.000.000/0001-00", "Fundo Multimercado Exemplo de Nome Bastante Comprido FIC FIM", 4_100),
];
const invested = sum(positions.map((item) => item.balance));
const fixed = positions.filter((item) => item.type === "FIXED_INCOME") as Args[];

const accounts = [
  { id: 1, type: "BANK", name: "Conta corrente", balance: round((tight ? 612.35 : 3_480) * size), currency: "BRL", lastSyncedAt: today },
  { id: 2, type: "BANK", name: big ? "Conta Global Internacional Pessoa Física" : "Poupança", balance: round((tight ? 1_050 : 6_000) * size), currency: "BRL", lastSyncedAt: dayFrom(-6) },
];
const card = (id: number, name: string, limit: number, closed: { dueDate: string; status: string; total: number }) => {
  const open = spent(month, (item) => item.account === name);
  const debt = round(open + (closed.status === "PAID" ? 0 : closed.total));
  return { id, type: "CREDIT", name, currency: "BRL", cardDebt: debt, openBillAmount: open, creditLimit: limit, availableLimit: round(limit - debt), lastSyncedAt: today, closed };
};
const cards = [
  card(3, "Cartão Exemplo Black", 12_000 * size, { dueDate: dayFrom(4), status: "CLOSED", total: round((tight ? 4_310.7 : 1_980.4) * size) }),
  card(4, "Cartão Dia a Dia", 3_000 * size, { dueDate: dayFrom(-18), status: "PAID", total: round(380 * size) }),
];
const cash = sum(accounts.map((item) => item.balance));
const debt = sum(cards.map((item) => item.cardDebt));

/** Preços inventados, mas coerentes: o mesmo ativo tem a mesma história em todo gráfico. */
const demoAssets = new Map<string, [price: number, yearly: number, swing: number]>(Object.entries({
  WEGE3: [47.09, 0.16, 0.05], ITUB4: [37.55, 0.11, 0.04], ITUB3: [32.1, 0.1, 0.04], ITSA4: [10.68, 0.08, 0.04], BBAS3: [24.5, -0.09, 0.07], EGIE3: [41.78, 0.03, 0.03],
  BOVA11: [134, 0.09, 0.04], IVVB11: [410, 0.17, 0.05], HGLG11: [148.72, -0.02, 0.02], KNRI11: [146, 0.01, 0.02], HASH11: [41.62, 0.22, 0.12], VALE3: [55.1, -0.05, 0.06], PETR4: [31.2, 0.02, 0.06],
}));
function priceOf(code: string, daysAgo: number): number {
  const [price, yearly, swing] = demoAssets.get(code)!;
  const seed = [...code].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  const wave = (days: number) => Math.sin(days / 41 + seed) * swing + Math.sin(days / 13 + seed * 2) * swing * 0.35 + Math.sin(days / 2.7 + seed) * 0.006;
  return price * (1 + yearly) ** (-daysAgo / 365) * (1 + wave(daysAgo) - wave(0));
}

const replies: Record<string, (args: Args) => unknown> = {
  auvp_financas_get_profile: () => ({ profile: { currentReferenceMonth: month } }),
  auvp_financas_get_dashboard: ({ view, month: wanted }) => {
    if (view === "net_worth") {
      return { netWorth: round(invested + cash - debt), assets: { total: round(invested + cash), accounts: cash, reserves: 0, investments: invested }, liabilities: { total: debt, creditCards: debt, loans: 0, financings: 0, overdraft: 0 }, dataAsOf: { oldest: dayFrom(-6), newest: today } };
    }
    if (view === "daily_expenses") {
      const days = new Map<string, { total: number; count: number }>();
      for (const item of transactionsOf(wanted)) {
        if (item.type !== "DEBIT" || item.internalTransfer || savings.has(item.budget)) continue;
        const current = days.get(item.date) ?? { total: 0, count: 0 };
        days.set(item.date, { total: round(current.total - item.amount), count: current.count + 1 });
      }
      const last = wanted === month ? Number(today.slice(8)) : 28;
      return {
        total: totals(wanted).expenses,
        days: Array.from({ length: last }, (_, index) => {
          const date = `${wanted}-${String(index + 1).padStart(2, "0")}`;
          return { date, ...(days.get(date) ?? { total: 0, count: 0 }) };
        }),
      };
    }
    return totals(wanted);
  },
  auvp_financas_get_cashflow: ({ from, to }) => {
    const count = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1;
    const months = Array.from({ length: count }, (_, index) => {
      const reference = shiftMonth(to.slice(0, 7), index - count + 1);
      const { income, expenses, invested: contributions } = totals(reference);
      return { reference_month: reference, income, expense: expenses, contributions };
    });
    return { income: sum(months.map((item) => item.income)), expense: sum(months.map((item) => item.expense)), contributions: sum(months.map((item) => item.contributions)), months };
  },
  auvp_financas_get_monthly_budget: ({ month: wanted }) => ({
    budgets: budgets.map(([name, kind, goal], id) => ({ id, name, kind, goal, amountToSpent: (goal * INCOME) / 100, amountSpent: spent(wanted, (item) => item.budget === name) })),
    uncategorizedCount: 3,
  }),
  auvp_financas_list_accounts: () => ({ accounts: [...accounts, ...cards.map(({ closed: _closed, ...item }) => item)] }),
  auvp_financas_list_bills: ({ accountId }) => {
    const found = cards.find((item) => item.id === accountId)!;
    return { openBill: { projectedTotal: found.openBillAmount }, bills: [found.closed] };
  },
  auvp_financas_list_recurrences: () => ({
    recurrences: tight ? [] : [
      { description: "Aluguel", type: "DEBIT", amount: RENT, dayOfMonth: 5, occurrence: { state: "POSTED" } },
      { description: "Salário", type: "CREDIT", amount: INCOME, dayOfMonth: 5, occurrence: { state: "POSTED" } },
      { description: "Streaming", type: "DEBIT", amount: STREAMING, dayOfMonth: 12, occurrence: { state: "POSTED" } },
    ],
  }),
  auvp_financas_list_transactions: ({ page, referenceMonth }) => {
    const all = transactionsOf(referenceMonth);
    return { pagination: { totalCount: all.length }, transactions: all.slice((page - 1) * 100, page * 100) };
  },
  auvp_financas_list_investments: () => ({
    total_balance: invested, positions_count: positions.length, updated_at: today, positions,
    by_type: ["EQUITY", "ETF", "FIXED_INCOME", "MUTUAL_FUND"].map((type) => {
      const balance = sum(positions.filter((item) => item.type === type).map((item) => item.balance));
      return { type, balance, share: balance / invested };
    }),
    fixed_income: { balance: sum(fixed.map((item) => item.balance)), gain: sum(fixed.map((item) => item.gain ?? 0)), invested: sum(fixed.map((item) => item.invested ?? 0)), positions_without_invested: 1 },
    upcoming_maturities: fixed.filter((item) => item.due_date <= dayFrom(365)).map(({ name, institution, due_date, balance }) => ({ name, institution, due_date, balance })),
  }),
  auvp_analitica_get_assets: () => [
    { code: "WEGE3", type: "stock", seal: "Azulim", indicators: { p_l: "32.4", dividend_yield: "0.85", p_vp: "9.9" } },
    { code: "ITSA4", type: "stock", seal: "Azulim", indicators: { p_l: "8.1", dividend_yield: "7.84", p_vp: "1.31" } },
    { code: "BBAS3", type: "stock", seal: "Requer atenção", indicators: { p_l: "5.2", dividend_yield: "8.02", p_vp: "0.78" } },
    { code: "EGIE3", type: "stock", seal: "Viável", indicators: { p_l: "11.7", dividend_yield: "6.4", p_vp: "3.2" } },
    { code: "HGLG11", type: "fii", seal: "Viável", indicators: { p_l: "N/A", dividend_yield: "9.11", p_vp: "0.89" } },
    { code: "KNRI11", type: "fii", seal: "Viável", indicators: { p_l: "N/A", dividend_yield: "8.3", p_vp: "0.95" } },
    { code: "BOVA11", type: "etf", seal: "Sem dados", indicators: { dividend_yield: "N/A", p_vp: "N/A" } },
    { code: "IVVB11", type: "etf", seal: "Sem dados", indicators: { dividend_yield: "N/A", p_vp: "N/A" } },
  ],
  auvp_carteira_get_portfolio: () => {
    if (!big) return { total: 0, classes: [], assets: [] };
    const goals: Array<[string, number, number]> = [["rendafixa", 35, 44_135.72], ["acoes_nacionais", 20, 26_948], ["fundos_imobiliarios", 15, 11_816], ["acoes_internacionais", 15, 12_300], ["reits", 5, 0], ["rendafixa_internacional", 5, 0], ["criptomoedas", 5, 2_100]];
    const total = goals.reduce((all, item) => all + item[2], 0);
    return { total: round(total * size), assets: [
      ...positions.filter((item) => item.type !== "MUTUAL_FUND").map((item, index) => ({
        name: item.type === "FIXED_INCOME" ? item.name : item.code, value: item.balance, strength: item.type === "FIXED_INCOME" ? 5 : [7, 4, 9, 6, -2, 3, 8, 5][index % 8],
        type: item.type === "FIXED_INCOME" ? "rendafixa" : item.code === "IVVB11" ? "acoes_internacionais" : /^(HGLG|KNRI)/.test(String(item.code)) ? "fundos_imobiliarios" : "acoes_nacionais",
      })),
      { name: "BTC", type: "criptomoedas", value: round(2_100 * size) },
    ], classes: goals.map(([type, goalPercent, value]) => ({ type, goalPercent, currentPercent: round((value / total) * 100), value: round(value * size) })) };
  },
  auvp_minha_get_overview: () => ({
    financial: { investorProfile: "Moderado", allocation: [["acoes", 25], ["fiis_reits", 20], ["renda_fixa", 45], ["reserva_valor", 5], ["criptomoedas", 5]].map(([name, percentage]) => ({ class: name, percentage })) },
  }),
  auvp_minha_get_lives_calendar: () => ({ dates: tight ? [] : [{ date: today, type: "atualizacao-de-mercado", startTime: "20:00" }] }),
  auvp_financas_get_connections: () => ({
    resync: { nextAvailableAt: `${dayFrom(1)}T12:00:00Z` },
    connections: [
      { institution: "Banco Exemplo", severity: "ok", needsReconnect: false, lastUpdatedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), notices: [] },
      { institution: "Cooperativa Modelo", severity: "error", needsReconnect: true, lastUpdatedAt: `${dayFrom(-6)}T09:00:00Z`, notices: [{ title: "Senha alterada" }] },
    ],
  }),
  auvp_financas_get_retrospective: () => ({
    eligible: true, period: { from: `${today.slice(0, 4)}-01-01`, to: today },
    budgets: budgets.map(([name, , goal, spent]) => ({ key: name, name, spent, planned_pct: goal, real_pct_of_income: round((spent / INCOME) * 100), months_fulfilled: 8, months_evaluated: 11 })),
    financial_freedom: { pct_of_income: 18.8 }, best_month: { month: `${today.slice(0, 4)}-07` },
    top_categories: [{ name: "Moradia", total: round(22_800 * size) }, { name: "Mercado", total: round(11_240 * size) }, { name: "Restaurantes", total: round(6_310 * size) }],
    daily_spending: { no_spend_days: 74 },
  }),
  auvp_financas_list_loans: () => ({ total_outstanding_balance: 0, loans: [] }),
  auvp_analitica_get_market_overview: () => ({
    rates: { cdi: 13.65, selic: 13.75, ipca: 4.82, igpm: 1.24 }, dollar: 5.6772,
    indices: [["IBOV", "Ibovespa", "141208", 0.42], ["IFIX", "Fundos imobiliários", "3310.4", -0.11], ["SMLL", "Small Caps", "2104.8", 0.87], ["SPX", "S&P 500", "6912.1", 0.5], ["IDIV", "Dividendos", "9820.7", 0.02]].map(([code, name, quote, variation]) => ({ code, name, quote, variation })),
  }),
  auvp_analitica_get_asset: ({ code }) => ({ symbol: code, name: `${code} EXEMPLO S.A.`, price: `R$ ${(demoAssets.get(code)?.[0] ?? 47.09).toFixed(2).replace(".", ",")}`, seal: "Azulim", indicators: { "P/L": "31.53", "P/VP": "9.9", DY: "0.85" } }),
  auvp_analitica_get_quotes: ({ code, period }) => {
    if (!demoAssets.has(code)) return [] as unknown as Args;
    const [count, gap] = ({ "1m": [22, 1.4], "6m": [27, 7], "1y": [53, 7], "5y": [262, 7], "10y": [262, 14], max: [315, 21] } as Record<string, [number, number]>)[period ?? "1m"]!;
    return Array.from({ length: count }, (_, index) => { const back = Math.round((count - 1 - index) * gap); return { date: dayFrom(-back), close: round(priceOf(code, back)) }; }) as unknown as Args;
  },
  auvp_analitica_simulate_rentability: ({ code, years }) => {
    if (!demoAssets.has(code)) throw new Error(`A AUVP respondeu HTTP 404 em https://analitica.auvp.com.br/api/rentability/${code}. Body: {"message":"Code not found"}`);
    const steps = years * 12;
    const at = (index: number) => Math.round((steps - index) * 30.4);
    const base = priceOf(code, at(0));
    const paid = /11$/.test(code) && !/^(BOVA|IVVB)/.test(code) ? 0.0075 : /ITSA|BBAS|EGIE/.test(code) ? 0.0055 : /ITUB/.test(code) ? 0.004 : 0.0008;
    const month = (index: number) => ({ date: dayFrom(-at(index)), price: priceOf(code, at(index)) / base });
    return {
      total_invested: 1000,
      balanceByMonth: Array.from({ length: steps + 1 }, (_, index) => ({ date: month(index).date, balance: round(1000 * month(index).price * (1 + paid) ** index) })),
      monthly: Array.from({ length: steps + 1 }, (_, index) => ({
        date: month(index).date, quote_rentability: month(index).price - 1, cdi_rentability: 1.0105 ** index - 1, ipca_rentability: 1.004 ** index - 1,
        ibov_rentability: priceOf("BOVA11", at(index)) / priceOf("BOVA11", at(0)) - 1, ifix_rentability: 1.006 ** index - 1 + Math.sin(index / 2.6) * 0.02,
      })),
    };
  },
  auvp_analitica_get_balance: ({ codes, indicators }) => Object.fromEntries((codes as string[]).map((code, position) => [code, code === "XXXX3" ? {} : Object.fromEntries([5, 4, 3, 2, 1, 0].map((back) => [String(Number(today.slice(0, 4)) - back), { [indicators[0]]: back === 3 && position === 1 ? "N/A" : String(round(6 + position * 3 + Math.sin(back + position) * 2.4)) }]))])),
  auvp_analitica_get_dres: ({ code, metric }) => (/11$|XXXX/.test(code) ? [] : [4, 3, 2, 1, 0].map((back) => ({ date: String(Number(today.slice(0, 4)) - 1 - back), value: (metric === "lucro_liquido" ? 6.1e9 : 38e9) * (1 - back * 0.12), currency: "BRL" }))) as unknown as Args,
  auvp_analitica_get_etf_portfolio: ({ view }) => (view === "holdings"
    ? { data: [["ITUB4", 9.2], ["VALE3", 8.4], ["PETR4", 7.3], ["AXIA3", 4.6], ["PETR3", 4.5], ["SBSP3", 4.2], ["ITSA4", 3.4], ["B3SA3", 3.4], ["BBDC4", 3.2], ["Outros", 5.6]].map(([code, portfolio_percentage]) => ({ name: code, company_code: code === "Outros" ? null : { code }, portfolio_percentage })) }
    : (view === "sectors" ? [["Bancos", "24.1"], ["Petróleo e gás", "15.9"], ["Energia elétrica", "13.2"], ["Mineração", "10.4"], ["Varejo", "8.8"], ["Saneamento", "6.1"], ["Seguros", "5.5"], ["Outros setores", "16.0"]] : [["BR", "100"]]).map(([name, total_percentage]) => ({ [view === "sectors" ? "sector" : "country"]: name, total_percentage })) as unknown as Args),
  auvp_financas_list_reference: () => ({ categories: categories.map((description, id) => ({ id, description, type: "DEBIT" })) }),
  auvp_analitica_get_dividends: ({ code }) => ({
    history: [["2021", 0.3, 5.88], ["2022", 0.52, 9.05], ["2023", 0.52, 6.79], ["2024", 0.62, 8.52], ["2025", 1.7, 14.71], ["Últ. 12M", 0.35, 2.74]].map(([date, dividend, dy]) => ({ date, dividend, dy })),
    lastDividend: { type: "JCP", exDate: dayFrom(-24), paymentDate: dayFrom(/ITSA|HGLG|KNRI/.test(code) ? 7 + code.charCodeAt(0) % 9 : -14), value: /11$/.test(code) ? 1.1 : 0.024242 },
  }),
  auvp_analitica_list_news: () => ({ news: ["Boletim Focus mantém projeção de juros para o ano que vem", "Fundos imobiliários captam mais no trimestre", "Resultado de banco exemplo supera a expectativa"].map((title, index) => ({ title, category: "Economia", publishedAt: new Date(Date.now() - (index + 1) * 5_400_000).toISOString(), url: "https://analitica.auvp.com.br/noticias/exemplo" })) }),
  auvp_analitica_list_videos: () => ({ videos: ["Resultados do trimestre: empresa exemplo", "Como ler o P/VP de um FII"].map((title) => ({ title, assets: ["WEGE3"], createdAt: `${dayFrom(-9)}T12:00:00Z`, durationSeconds: 2_219, videoId: "https://www.youtube.com/watch?v=exemplo" })) }),
  auvp_analitica_list_most_viewed: () => [["BBAS3", "Banco do Brasil", "R$ 14,37", "Requer atenção"], ["WEGE3", "WEG", "R$ 47,09", "Azulim"], ["ITSA4", "Itaúsa", "R$ 10,68", "Azulim"]].map(([code, name, price, seal]) => ({ code, name, price, seal })) as unknown as Args,
  auvp_analitica_list_favorites: () => [["WEGE3", "WEG", "stock", "R$ 47,09", "Azulim", "9.9", "0.85"], ["HGLG11", "Pátria Log", "fii", "R$ 148,72", "Viável", "0.89", "9.11"]].map(([code, name, type, price, seal, p_vp, dividend_yield]) => ({ code, name, type, price, seal, indicators: { p_vp, dividend_yield } })) as unknown as Args,
  auvp_analitica_screen_assets: ({ page }) => ({
    assets: page === 2 ? Array.from({ length: 40 }, (_, index) => ({ code: `${String.fromCharCode(65 + (index % 26), 65 + ((index * 7) % 26))}XX${3 + (index % 2)}`, name: `Empresa exemplo ${index}`, price: "R$ 10,00", seal: "Viável", indicators: { p_vp: String(round(0.5 + (index % 13) * 0.42)), p_l: String(4 + (index % 17) * 1.7), dividend_yield: String(round(12 - (index % 11))), roe: String(6 + (index % 19)) } })) : page === 1 ? [["ITUB3", "Itaú", "R$ 32,10", "Azulim"], ["ITUB4", "Itaú", "R$ 37,55", "Azulim"], ["WEGE3", "WEG", "R$ 47,09", "Azulim"], ["ABEV3", "Ambev", "R$ 13,02", "Viável"], ["VALE3", "Vale", "R$ 55,10", "Requer atenção"], ["AZUL3", "Azul", "R$ 0,72", "Bomba"]].map(([code, name, price, seal]) => ({ code, name, price, seal })) : [],
  }),
  auvp_analitica_get_ranking: () => ({ ranking: { description: "Quanto a empresa pagou em proventos nos últimos 12 meses, sobre o preço." }, data: [["ABCD3", 14.2], ["EFGH4", 12.9], ["IJKL3", 11.4], ["MNOP4", 10.8]].map(([code, value], index) => ({ position: index + 1, code, name: `Empresa exemplo ${index + 1} S.A.`, value })) }),
  auvp_analitica_list_fixed_income: () => ({ items: [["Tesouro IPCA+ 2035", "IPCA+ 6.86%", "15/05/2035", "R$ 43,96"], ["CDB Banco Exemplo", "112% CDI", "20/12/2028", "R$ 1.000,00"], ["LCA Banco Modelo", "93% CDI", "10/06/2028", "R$ 5.000,00"]].map(([name, rate, maturity, minimum]) => ({ name, rate, maturity, minimum, issuer: "Emissor exemplo" })) }),
  auvp_analitica_list_notifications: () => ({ unread: 1, notifications: [{ title: "Novo resultado publicado", content: "A empresa exemplo divulgou o resultado do trimestre.", read: false, createdAt: `${dayFrom(-1)}T12:00:00Z` }] }),
  auvp_comunidade_list_notifications: () => ({ notifications: [] }),
  auvp_comunidade_get_leaderboard: () => ({ entries: ["Ana", "Bruno", "Carla"].map((name, index) => ({ position: index + 1, name, score: 42 - index * 9, profileUrl: "https://comunidade.auvp.com.br/profile/1-exemplo/" })) }),
  auvp_comunidade_list_forum_topics: () => ({ topics: ["Qual o peso de cada setor na carteira?", "Vale trocar de ETF agora?"].map((title, index) => ({ title, url: "https://comunidade.auvp.com.br/topic/9-exemplo/", author: "Diego", replies: index + 1, lastActivityLabel: "há 3 horas" })) }),
  auvp_minha_get_study_plan: () => ({ plan: { onboarded: true, studyDays: [1, 3, 5], minutesPerDay: 40, startDate: dayFrom(-60) } }),
  auvp_minha_list_lives: () => ({ items: ["Como investir em tempos de crise", "Renda fixa ou variável agora?"].map((title, index) => ({ title, typeLabel: "Atualização de Mercado", date: dayFrom(-7 * (index + 1)), watched: index === 1 })) }),
  auvp_dicionario_search_terms: ({ query }) => ({ terms: String(query).toLowerCase().includes("selic") ? [{ concept: "Selic", definition: "A Selic é a taxa básica de juros da economia do país." }] : [] }),
  auvp_comunidade_list_feed: () => ({
    topics: [
      { title: "Tesouro IPCA+ 2035 ou 2040 para aposentadoria em 15 anos?", url: "https://comunidade.auvp.com.br/topic/2-exemplo/", author: "Bruno", dateLabel: "há 40 minutos" },
      { title: "Dúvida sobre nota no Diagrama do Cerrado", url: "https://comunidade.auvp.com.br/topic/3-exemplo/", author: "Carla", dateLabel: "há 1 hora" },
      { title: "Como vocês organizam a reserva?", url: "https://comunidade.auvp.com.br/topic/1-exemplo/", author: "Ana", dateLabel: "há 2 horas" },
    ],
  }),
};

export const demoData = () =>
  new DashboardData(async (name, args) => jsonResult(replies[name]?.(args) ?? {}), ALL_AUVP_MODULES);

if (process.argv[1]?.endsWith("dashboard-demo.ts")) {
  const { url } = await startDashboardServer(demoData(), memoryLayout());
  console.log(url);
  setInterval(() => undefined, 60_000);
}
