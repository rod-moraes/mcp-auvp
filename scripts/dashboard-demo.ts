/** Abre o painel com dados fictícios, para mexer na interface sem login: npm run dashboard:demo */
import { DashboardData, shiftMonth } from "../src/dashboard/data.js";
import { startDashboardServer } from "../src/dashboard/server.js";
import { ALL_AUVP_MODULES } from "../src/mcp/modules.js";
import { jsonResult } from "../src/mcp/tool-utils.js";

type Args = Record<string, any>;
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);

const budgets: Array<[string, string, number, number]> = [
  ["Custos Fixos", "SPENDING", 30, 2_710], ["Conforto", "SPENDING", 15, 1_290],
  ["Metas", "SAVINGS", 15, 900], ["Prazeres", "SPENDING", 10, 1_104.5],
  ["Conhecimento", "SPENDING", 5, 120], ["Liberdade Financeira", "SAVINGS", 25, 2_500],
];
const position = (type: string, code: string, name: string, balance: number, extra: Args = {}) => ({
  id: code, type, code, name, balance, institution: "Corretora Exemplo", currency: "BRL", ...extra,
});
const positions = [
  position("EQUITY", "WEGE3", "WEG ON", 9_418, { quantity: 200, subtype: "STOCK" }),
  position("EQUITY", "HGLG11", "Pátria Log", 7_436, { quantity: 50, subtype: "STOCK" }),
  position("ETF", "IVVB11", "iShares S&P 500", 12_300, { quantity: 30 }),
  position("FIXED_INCOME", "TD1", "Tesouro IPCA+ 2035", 21_050, { quantity: 9.4, gain: 1_920, due_date: "2035-05-15" }),
  position("FIXED_INCOME", "CDB1", "CDB Banco Exemplo 110% CDI", 8_000, { gain: 310.4, due_date: "2027-03-10" }),
  position("MUTUAL_FUND", "00.000.000/0001-00", "Fundo Multimercado Exemplo de Nome Bastante Comprido FIC FIM", 4_100),
];
const invested = positions.reduce((sum, item) => sum + item.balance, 0);

const replies: Record<string, (args: Args) => unknown> = {
  auvp_financas_get_profile: () => ({ profile: { currentReferenceMonth: month } }),
  auvp_financas_get_dashboard: ({ view, month: wanted }) =>
    view === "net_worth"
      ? { netWorth: invested + 6_120, assets: { investments: invested, accounts: 9_480 }, liabilities: { creditCards: 3_360 }, dataAsOf: { oldest: today, newest: today } }
      : view === "daily_expenses"
        ? { total: 5_224, days: Array.from({ length: 28 }, (_, index) => ({ date: `${wanted}-${String(index + 1).padStart(2, "0")}`, total: (index * 137) % 7 ? ((index * 7919) % 420) + 12 : 0, count: 2 })) }
        : { income: wanted === month ? 10_000 : 9_600, expenses: wanted === month ? 5_224.5 : 5_810, invested: 3_400, investedPercentOfIncome: 34, remaining: 1_375.5 },
  auvp_financas_get_cashflow: ({ to }) => ({
    months: Array.from({ length: 12 }, (_, index) => ({ reference_month: shiftMonth(to.slice(0, 7), index - 11), income: 9_000 + ((index * 733) % 2_400), expense: 4_600 + ((index * 1_187) % 3_100) })),
  }),
  auvp_financas_get_monthly_budget: () => ({
    budgets: budgets.map(([name, kind, goal, spent], id) => ({ id, name, kind, goal, amountToSpent: goal * 100, amountSpent: spent })), uncategorizedCount: 3,
  }),
  auvp_financas_list_accounts: () => ({
    accounts: [
      { id: 1, type: "BANK", name: "Conta corrente", balance: 3_480, currency: "BRL", lastSyncedAt: today },
      { id: 2, type: "BANK", name: "Poupança", balance: 6_000, currency: "BRL", lastSyncedAt: today },
      { id: 3, type: "CREDIT", name: "Cartão Exemplo", openBillAmount: 3_360, availableLimit: 8_640 },
    ],
  }),
  auvp_financas_list_bills: () => ({ openBill: { projectedTotal: 3_360 }, bills: [{ dueDate: today, status: "PAID", total: 2_980.4 }] }),
  auvp_financas_list_recurrences: () => ({
    recurrences: [{ description: "Aluguel", type: "DEBIT", amount: 1_900, dayOfMonth: 5, occurrence: { state: "POSTED" } }, { description: "Streaming", type: "DEBIT", amount: 55.9, dayOfMonth: 12, occurrence: { state: "FORECAST" } }],
  }),
  auvp_financas_list_transactions: ({ page }) => ({
    pagination: { totalCount: 130 },
    transactions: Array.from({ length: page === 1 ? 100 : 30 }, (_, index) => ({ id: page * 1_000 + index, date: `${month}-${String(28 - (index % 28)).padStart(2, "0")}`, description: ["Mercado", "Farmácia", "Restaurante", "<b>Loja</b>"][index % 4], amount: -(((index * 7919) % 300) + 9.9), account: "Cartão Exemplo", budget: budgets[index % 4]![0], ...(index % 9 === 0 ? { installment: "2/6" } : {}) })),
  }),
  auvp_financas_list_investments: () => ({
    total_balance: invested, positions_count: positions.length, updated_at: today, positions,
    by_type: ["EQUITY", "ETF", "FIXED_INCOME", "MUTUAL_FUND"].map((type) => {
      const balance = positions.filter((item) => item.type === type).reduce((sum, item) => sum + item.balance, 0);
      return { type, balance, share: balance / invested };
    }),
    fixed_income: { balance: 29_050, gain: 2_230.4 },
    upcoming_maturities: [{ name: "CDB Banco Exemplo 110% CDI", institution: "Corretora Exemplo", due_date: "2027-03-10", balance: 8_000 }],
  }),
  auvp_analitica_get_assets: () => [
    { code: "WEGE3", type: "stock", seal: "Azulim", indicators: { dividend_yield: "0.85", p_vp: "9.9" } },
    { code: "HGLG11", type: "fii", seal: "Viável", indicators: { dividend_yield: "9.11", p_vp: "0.89" } },
    { code: "IVVB11", type: "etf", seal: "Sem dados", indicators: { dividend_yield: "N/A", p_vp: "N/A" } },
  ],
  auvp_carteira_get_portfolio: () => ({ total: 0, classes: [], assets: [] }),
  auvp_minha_get_overview: () => ({
    financial: { investorProfile: "Moderado", allocation: [["acoes", 25], ["fiis_reits", 20], ["renda_fixa", 45], ["reserva_valor", 5], ["criptomoedas", 5]].map(([name, percentage]) => ({ class: name, percentage })) },
  }),
  auvp_minha_get_lives_calendar: () => ({ dates: [{ date: `${month}-28`, type: "atualizacao-de-mercado", startTime: "20:00" }] }),
  auvp_comunidade_list_feed: () => ({ topics: [{ title: "Como vocês organizam a reserva?", url: "https://comunidade.auvp.com.br/topic/1-exemplo/", author: "Ana", dateLabel: "há 2 horas" }] }),
};

export const demoData = () =>
  new DashboardData(async (name, args) => jsonResult(replies[name]?.(args) ?? {}), ALL_AUVP_MODULES);

if (process.argv[1]?.endsWith("dashboard-demo.ts")) {
  const { url } = await startDashboardServer(demoData());
  console.log(url);
  setInterval(() => undefined, 60_000);
}
