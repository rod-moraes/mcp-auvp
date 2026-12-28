import type { AuvpModule } from "../mcp/modules.js";
import type { ToolResult } from "../mcp/tool-utils.js";
import { PICK } from "./layout.js";

export type CallTool = (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
type Row = Record<string, unknown>;

export type SectionResult =
  | { status: "ok"; data: unknown; updatedAt: string }
  /** O módulo não foi carregado neste servidor. */
  | { status: "off" }
  | { status: "error"; message: string };

const CACHE_MS = 5 * 60_000;
/** Cliques repetidos em "Atualizar" não viram novas consultas à AUVP. */
const MIN_REFRESH_MS = 30_000;
const MAX_PARALLEL_CALLS = 3;
const TICKER = /^[A-Z]{4}\d{1,2}$/;
const CODE = /^[A-Z0-9.]{2,12}$/;
/** Até quatro ativos e uma escolha: `WEGE3 ITUB4:1y`. */
const choice = (codes: number, choices: string) => new RegExp(`^[A-Z0-9.]{2,12}( [A-Z0-9.]{2,12}){0,${codes - 1}}:(${choices})$`);
const MAX_POINTS = 400;
const MAX_TRANSACTION_PAGES = 10;
const MAX_OWN_ASSETS = 20;

const row = (value: unknown): Row =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.map(row) : []);

export function shiftMonth(month: string, delta: number): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}

function lastDay(month: string): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

interface SectionQuery {
  month: string;
  page: number;
  /** Ativo, ranking ou termo escolhido no widget. */
  pick?: string;
}
type Run = (name: string, args?: Row) => Promise<Row>;
interface Section {
  module: AuvpModule;
  /** Seções sem mês não mudam quando o filtro muda. */
  monthly?: boolean;
  /** Seções que dependem da escolha do widget, e o que elas aceitam. */
  pick?: RegExp;
  load(run: Run, query: SectionQuery, modules: readonly AuvpModule[]): Promise<unknown>;
}

/** Dez anos de pregão são milhares de pontos, mais do que a tela tem de largura. */
function thin(points: Row[]): Row[] {
  const every = Math.ceil(points.length / MAX_POINTS);
  return points.filter((_, index) => (points.length - 1 - index) % every === 0);
}

/** Soma os gastos por categoria, lugar e conta, do maior para o menor. */
function sumBy(items: Row[], keyOf: (item: Row) => unknown): Row[] {
  const groups = new Map<string, { name: string; value: number; count: number }>();
  for (const item of items) {
    const name = String(keyOf(item) ?? "").trim() || "Sem nome";
    const group = groups.get(name.toLowerCase()) ?? { name, value: 0, count: 0 };
    group.value += Math.abs(Number(item.amount) || 0);
    group.count += 1;
    groups.set(name.toLowerCase(), group);
  }
  return [...groups.values()].sort((a, b) => b.value - a.value).slice(0, 60);
}

/** Os ativos de bolsa da pessoa, com quantidade: o mesmo ativo em duas corretoras soma. */
async function ownAssets(run: Run): Promise<Array<{ code: string; name: unknown; quantity: number; balance: number }>> {
  const { positions } = await run("auvp_financas_list_investments");
  const own = new Map<string, { code: string; name: unknown; quantity: number; balance: number }>();
  for (const { code, name, quantity, balance } of rows(positions)) {
    if (!TICKER.test(String(code))) continue;
    const asset = own.get(String(code)) ?? { code: String(code), name, quantity: 0, balance: 0 };
    asset.quantity += Number(quantity) || 0;
    asset.balance += Number(balance) || 0;
    own.set(asset.code, asset);
  }
  return [...own.values()].sort((a, b) => b.balance - a.balance).slice(0, MAX_OWN_ASSETS);
}

/** Variação do último pregão. Só o período de um mês vem por dia; os maiores vêm por semana. */
async function lastSession(run: Run, code: string): Promise<{ price?: unknown; date?: unknown; change?: number }> {
  const quotes = rows(await run("auvp_analitica_get_quotes", { code, period: "1m" }).catch(() => []));
  const [before, last] = quotes.slice(-2);
  return { price: last?.close, date: last?.date, change: last && before ? (Number(last.close) / Number(before.close) - 1) * 100 : undefined };
}

/** Código que não existe não é falha: vira resposta vazia, e a tela diz isso em vez do erro técnico. */
const orMissing = <T>(empty: T) => (error: unknown): T => {
  if (/\b404\b/.test(String(error))) return empty;
  throw error;
};

const percent = (value: unknown) => (typeof value === "number" ? value * 100 : undefined);
/**
 * Rentabilidade acumulada, mês a mês, contra CDI, IPCA e índices. A curva pronta da
 * Analítica (`quote_rentability`) é só do preço; o saldo com proventos reinvestidos
 * é o que se compara com o CDI.
 */
async function returnsOf(run: Run, code: string, years: number): Promise<Row[]> {
  const { monthly, balanceByMonth, total_invested: invested } = await run("auvp_analitica_simulate_rentability", { code, years, reinvestDividends: true });
  const balances = new Map(rows(balanceByMonth).map((item) => [String(item.date).slice(0, 7), Number(item.balance)]));
  return rows(monthly).map((item) => {
    const balance = balances.get(String(item.date).slice(0, 7));
    return {
      date: item.date, own: balance && invested ? (balance / Number(invested) - 1) * 100 : undefined, price: percent(item.quote_rentability),
      cdi: percent(item.cdi_rentability), ipca: percent(item.ipca_rentability), ibov: percent(item.ibov_rentability), ifix: percent(item.ifix_rentability),
    };
  });
}

/** Gastos de um mês por categoria, lugar e conta. */
async function breakdownOf(run: Run, month: string, names: Map<unknown, unknown>) {
  const read = (page: number) => run("auvp_financas_list_transactions", { referenceMonth: month, limit: 100, page });
  const [first, plan] = await Promise.all([read(1), run("auvp_financas_get_monthly_budget", { month })]);
  const pages = Math.ceil((Number(row(first.pagination).totalCount) || 0) / 100);
  const others = await Promise.all(Array.from({ length: Math.max(0, Math.min(pages, MAX_TRANSACTION_PAGES) - 1) }, (_, index) => read(index + 2)));
  const savings = new Set(rows(plan.budgets).filter((item) => item.kind === "SAVINGS").map((item) => item.name));
  // Mesma regra da lista de transações: aporte, transferência e item ignorado não são gasto.
  const spent = [first, ...others]
    .flatMap((page) => rows(page.transactions))
    .filter((item) => !item.ignored && !item.internalTransfer && !savings.has(item.budget) && (item.type ? item.type === "DEBIT" : Number(item.amount) < 0));
  return {
    category: sumBy(spent, (item) => names.get(item.categoryId) ?? "Sem categoria"),
    place: sumBy(spent, (item) => item.description),
    account: sumBy(spent, (item) => item.account),
    partial: pages > MAX_TRANSACTION_PAGES,
  };
}
async function categoryNames(run: Run): Promise<Map<unknown, unknown>> {
  const { categories } = await run("auvp_financas_list_reference", { kinds: ["categories"] }).catch(() => ({}) as Row);
  return new Map(rows(categories).map((item) => [item.id, item.description]));
}

const sections = {
  period: {
    module: "financas",
    load: async (run) => {
      const { profile } = await run("auvp_financas_get_profile");
      return { currentMonth: row(profile).currentReferenceMonth };
    },
  },
  summary: {
    module: "financas",
    monthly: true,
    load: async (run, { month }) => {
      const [current, previous] = await Promise.all([
        run("auvp_financas_get_dashboard", { view: "summary", month }),
        run("auvp_financas_get_dashboard", { view: "summary", month: shiftMonth(month, -1) }),
      ]);
      return { current, previous };
    },
  },
  networth: {
    module: "financas",
    load: (run) => run("auvp_financas_get_dashboard", { view: "net_worth" }),
  },
  cashflow: {
    module: "financas",
    monthly: true,
    load: (run, { month }) =>
      run("auvp_financas_get_cashflow", {
        from: `${shiftMonth(month, -11)}-01`,
        to: lastDay(month),
      }),
  },
  budget: {
    module: "financas",
    monthly: true,
    load: (run, { month }) => run("auvp_financas_get_monthly_budget", { month }),
  },
  daily: {
    module: "financas",
    monthly: true,
    load: async (run, { month }) => {
      const [current, previous] = await Promise.all(
        [month, shiftMonth(month, -1)].map(async (wanted) => {
          const data = await run("auvp_financas_get_dashboard", { view: "daily_expenses", month: wanted });
          return rows(data.days).map(({ date, total }) => ({ date, total }));
        }),
      );
      return { days: current, previous };
    },
  },
  accounts: {
    module: "financas",
    load: async (run) => {
      const { accounts } = await run("auvp_financas_list_accounts");
      const cards = rows(accounts).filter((account) => account.type === "CREDIT");
      return {
        accounts: rows(accounts).filter((account) => account.type !== "CREDIT"),
        cards: await Promise.all(
          cards.map(async (card) => {
            const bills = await run("auvp_financas_list_bills", { accountId: card.id }).catch(
              () => ({}) as Row,
            );
            // A fatura aberta traz lançamentos e dados do cartão que o painel não usa.
            const { projectedTotal } = row(bills.openBill);
            return { ...card, openBill: { projectedTotal }, bills: rows(bills.bills).slice(0, 3) };
          }),
        ),
      };
    },
  },
  recurrences: {
    module: "financas",
    monthly: true,
    load: (run, { month }) => run("auvp_financas_list_recurrences", { month }),
  },
  transactions: {
    module: "financas",
    monthly: true,
    load: async (run, { month, page }) => {
      const { pagination, transactions } = await run("auvp_financas_list_transactions", {
        referenceMonth: month,
        limit: 100,
        page,
      });
      return { pagination, transactions };
    },
  },
  investments: {
    module: "financas",
    load: async (run, _query, modules) => {
      const investments = await run("auvp_financas_list_investments");
      const positions = rows(investments.positions);
      const codes = [
        ...new Set(positions.map((item) => String(item.code)).filter((code) => TICKER.test(code))),
      ].slice(0, 30);
      const market =
        codes.length > 0 && modules.includes("analitica")
          ? await run("auvp_analitica_get_assets", {
              codes,
              indicators: ["dividend_yield", "p_l", "p_vp", "roe"],
            }).then(marketByCode, () => undefined)
          : undefined;
      return {
        ...investments,
        positions: positions.map((item) => ({ ...item, market: market?.get(String(item.code)) })),
        marketAvailable: market !== undefined || codes.length === 0,
      };
    },
  },
  // ---------- só para gráficos ----------
  history: {
    module: "financas",
    monthly: true,
    load: (run, { month }) => run("auvp_financas_get_cashflow", { from: `${shiftMonth(month, -23)}-01`, to: lastDay(month) }),
  },
  budgethistory: {
    module: "financas",
    monthly: true,
    pick: /^(6|12)$/,
    load: async (run, { month, pick }) => {
      const wanted = Array.from({ length: Number(pick) }, (_, index) => shiftMonth(month, index - Number(pick) + 1));
      return {
        months: await Promise.all(wanted.map(async (reference) => {
          const { budgets } = await run("auvp_financas_get_monthly_budget", { month: reference });
          return { month: reference, budgets: rows(budgets).map(({ name, kind, amountSpent }) => ({ name, kind, amountSpent })) };
        })),
      };
    },
  },
  breakdown: {
    module: "financas",
    monthly: true,
    load: async (run, { month }) => breakdownOf(run, month, await categoryNames(run)),
  },
  trend: {
    module: "financas",
    monthly: true,
    load: async (run, { month }) => {
      const names = await categoryNames(run);
      const wanted = Array.from({ length: 6 }, (_, index) => shiftMonth(month, index - 5));
      return { months: await Promise.all(wanted.map(async (reference) => ({ month: reference, ...(await breakdownOf(run, reference, names)) }))) };
    },
  },
  quotes: {
    module: "analitica",
    pick: choice(4, "1m|6m|1y|5y|10y|max"),
    load: async (run, { pick = "" }) => {
      const [codes = "", period] = pick.split(":");
      return {
        series: await Promise.all(codes.split(" ").map(async (code) => {
          // Um código errado não derruba os outros.
          const points = await run("auvp_analitica_get_quotes", { code, period }).catch(() => []);
          return { code, points: thin(rows(points)).map(({ date, close }) => ({ date: String(date).slice(0, 10), close })) };
        })),
      };
    },
  },
  versus: {
    module: "analitica",
    pick: choice(1, "1|3|5|10"),
    load: async (run, { pick = "" }) => {
      const [code = "", years] = pick.split(":");
      return { months: await returnsOf(run, code, Number(years)).catch(orMissing([] as Row[])) };
    },
  },
  indicator: {
    module: "analitica",
    pick: choice(4, "dividend_yield|p_l|p_vp|roe|margem_liquida"),
    load: (run, { pick = "" }) => {
      const [codes = "", indicator] = pick.split(":");
      return run("auvp_analitica_get_balance", { codes: codes.split(" "), indicators: [indicator] });
    },
  },
  results: {
    module: "analitica",
    pick: CODE,
    load: async (run, { pick }) => {
      const [revenue, profit] = await Promise.all(
        ["receita_liquida", "lucro_liquido"].map((metric) => run("auvp_analitica_get_dres", { code: pick, metric }).catch(() => [])),
      );
      return { revenue: rows(revenue), profit: rows(profit) };
    },
  },
  etf: {
    module: "analitica",
    pick: choice(1, "holdings|sectors|countries"),
    load: async (run, { pick = "" }) => {
      const [code, view] = pick.split(":");
      const found = await run("auvp_analitica_get_etf_portfolio", { code, view }).catch(() => ({}) as Row);
      if (view !== "holdings") {
        return { parts: rows(found).map((item) => ({ name: item.sector ?? item.country, value: item.total_percentage })) };
      }
      const parts = rows(found.data).map((item) => ({ name: String(row(item.company_code).code ?? item.name), value: Number(item.portfolio_percentage) || 0 }));
      const listed = parts.filter((item) => item.name !== "Outros");
      const rest = 100 - listed.reduce((sum, item) => sum + item.value, 0);
      return { parts: listed.length && rest > 0.5 ? [...listed, { name: "Demais ativos", value: rest }] : listed };
    },
  },
  // ---------- os ativos da pessoa ----------
  mine: {
    module: "financas",
    load: async (run, _query, modules) => {
      if (!modules.includes("analitica")) return { assets: [], off: true };
      return {
        assets: await Promise.all((await ownAssets(run)).map(async (asset) => ({ ...asset, ...(await lastSession(run, asset.code)) }))),
      };
    },
  },
  returns: {
    module: "financas",
    load: async (run, _query, modules) => {
      if (!modules.includes("analitica")) return { assets: [], off: true };
      const found = await Promise.all((await ownAssets(run)).map(async ({ code, name }) => {
        const last = (await returnsOf(run, code, 1).catch(() => [])).at(-1);
        return { code, name, own: last?.own, cdi: last?.cdi };
      }));
      return { assets: found.filter((item) => item.own !== undefined) };
    },
  },
  payouts: {
    module: "financas",
    load: async (run, _query, modules) => {
      if (!modules.includes("analitica")) return { payouts: [], off: true };
      const found = await Promise.all((await ownAssets(run)).map(async ({ code, quantity }) => {
        const { lastDividend } = await run("auvp_analitica_get_dividends", { code }).catch(() => ({}) as Row);
        const { type, exDate, paymentDate, value } = row(lastDividend);
        return { code, quantity, type, exDate, paymentDate, value };
      }));
      return { payouts: found.filter((item) => item.paymentDate && item.value) };
    },
  },
  portfolio: { module: "carteira", load: (run) => run("auvp_carteira_get_portfolio") },
  profile: {
    module: "minha",
    load: async (run) => {
      const { financial } = await run("auvp_minha_get_overview");
      const { investorProfile, allocation } = row(financial);
      return { investorProfile, allocation };
    },
  },
  lives: {
    module: "minha",
    load: (run) =>
      run("auvp_minha_get_lives_calendar", { month: new Date().toISOString().slice(0, 7) }),
  },
  community: { module: "comunidade", load: (run) => run("auvp_comunidade_list_feed") },
  connections: {
    module: "financas",
    load: async (run) => {
      const { connections, resync } = await run("auvp_financas_get_connections");
      return {
        nextResyncAt: row(resync).nextAvailableAt,
        connections: rows(connections).map(({ institution, severity, needsReconnect, lastUpdatedAt, notices }) => ({
          institution, severity, needsReconnect, lastUpdatedAt, notices: rows(notices).map(({ title }) => title),
        })),
      };
    },
  },
  retrospective: { module: "financas", load: (run) => run("auvp_financas_get_retrospective") },
  loans: { module: "financas", load: (run) => run("auvp_financas_list_loans") },
  market: { module: "analitica", load: (run) => run("auvp_analitica_get_market_overview") },
  asset: {
    module: "analitica",
    pick: CODE,
    load: async (run, { pick }) => {
      const [asset, quotes, recent] = await Promise.all([
        run("auvp_analitica_get_asset", { code: pick }).catch(orMissing(null)),
        // Sem histórico, o cartão ainda mostra preço e indicadores.
        run("auvp_analitica_get_quotes", { code: pick, period: "1y" }).catch(() => []),
        lastSession(run, String(pick)),
      ]);
      return { asset, quotes: rows(quotes), recent };
    },
  },
  dividends: { module: "analitica", pick: CODE, load: (run, { pick }) => run("auvp_analitica_get_dividends", { code: pick }) },
  news: { module: "analitica", load: (run) => run("auvp_analitica_list_news") },
  videos: { module: "analitica", load: (run) => run("auvp_analitica_list_videos") },
  mostviewed: { module: "analitica", load: (run) => run("auvp_analitica_list_most_viewed") },
  favorites: { module: "analitica", load: (run) => run("auvp_analitica_list_favorites") },
  seal: {
    module: "analitica",
    // A lista por selo mistura bolsas do mundo todo; esta fica nas maiores da B3.
    load: async (run) => {
      const pages = await Promise.all(
        [1, 2, 3].map((page) => run("auvp_analitica_screen_assets", { indicators: ["dividend_yield", "p_l", "p_vp", "roe"], sortBy: "valor_mercado", limit: 50, page })),
      );
      return { assets: pages.flatMap(({ assets }) => rows(assets)).map(({ code, name, price, seal, indicators }) => ({ code, name, price, seal, indicators })) };
    },
  },
  ranking: {
    module: "analitica",
    pick: /^(acoes|stocks|fiis):[a-z_]{2,40}$/,
    load: (run, { pick = "" }) => {
      const [segment, rankingType] = pick.split(":");
      return run("auvp_analitica_get_ranking", { segment, rankingType, limit: 10 });
    },
  },
  fixedincome: { module: "analitica", load: (run) => run("auvp_analitica_list_fixed_income") },
  marketnotices: { module: "analitica", load: (run) => run("auvp_analitica_list_notifications") },
  communitynotices: { module: "comunidade", load: (run) => run("auvp_comunidade_list_notifications") },
  leaderboard: { module: "comunidade", pick: /^(contributors|solved)$/, load: (run, { pick }) => run("auvp_comunidade_get_leaderboard", { kind: pick, limit: 10 }) },
  forum: { module: "comunidade", pick: /^[a-z0-9-]{2,60}$/, load: (run, { pick }) => run("auvp_comunidade_list_forum_topics", { forum: pick }) },
  study: { module: "minha", load: (run) => run("auvp_minha_get_study_plan") },
  recordings: { module: "minha", load: (run) => run("auvp_minha_list_lives") },
  dictionary: { module: "dicionario", pick: PICK, load: (run, { pick }) => run("auvp_dicionario_search_terms", { query: pick }) },
} satisfies Record<string, Section>;

export type SectionName = keyof typeof sections;
export const isSectionName = (value: string): value is SectionName =>
  Object.hasOwn(sections, value);
/** Só o que a seção entende chega à AUVP. */
export function acceptsPick(name: SectionName, pick: string | undefined): boolean {
  const section: Section = sections[name];
  return !section.pick || (pick !== undefined && section.pick.test(pick));
}

function marketByCode(value: unknown): Map<string, Row> {
  const list = Array.isArray(value) ? value : Object.values(row(value)).find(Array.isArray);
  return new Map(
    rows(list).map(({ code, type, seal, indicators }) => [
      String(code),
      { type, seal, ...row(indicators) },
    ]),
  );
}

export class DashboardData {
  private readonly cache = new Map<string, { at: number; result: Promise<SectionResult> }>();
  private running = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(
    private readonly callTool: CallTool,
    readonly modules: readonly AuvpModule[],
    private readonly now: () => number = Date.now,
  ) {}

  async get(name: SectionName, query: SectionQuery, refresh = false): Promise<SectionResult> {
    const section: Section = sections[name];
    if (!this.modules.includes(section.module)) return { status: "off" };

    const key = [name, section.monthly && `${query.month}:${query.page}`, section.pick && query.pick].filter(Boolean).join(":");
    const cached = this.cache.get(key);
    if (cached && this.now() - cached.at < (refresh ? MIN_REFRESH_MS : CACHE_MS)) {
      return cached.result;
    }

    const result = section.load(this.run, query, this.modules).then(
      (data): SectionResult => ({
        status: "ok",
        data,
        updatedAt: new Date(this.now()).toISOString(),
      }),
      (error: unknown): SectionResult => ({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    const entry = { at: this.now(), result };
    this.cache.set(key, entry);
    // Erro não fica guardado: a próxima visita tenta de novo.
    void result.then(({ status }) => {
      if (status === "error" && this.cache.get(key) === entry) this.cache.delete(key);
    });
    return result;
  }

  private readonly run: Run = async (name, args = {}) => {
    if (this.running >= MAX_PARALLEL_CALLS) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running += 1;
    }
    try {
      const { content, isError } = await this.callTool(name, args);
      const [first] = content;
      const text = first?.type === "text" ? first.text : "";
      if (isError) throw new Error(text);
      const parsed = JSON.parse(text) as unknown;
      // Resposta cortada por tamanho vem embrulhada em `{ aviso, cortes, dados }`.
      const data = row(parsed);
      return ("cortes" in data ? data.dados : parsed) as Row;
    } finally {
      // Passa a vaga adiante sem liberar, para nunca exceder o limite.
      const next = this.waiting.shift();
      if (next) next();
      else this.running -= 1;
    }
  };
}
