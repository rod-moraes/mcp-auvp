import type { AuvpModule } from "../mcp/modules.js";
import type { ToolResult } from "../mcp/tool-utils.js";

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
}
type Run = (name: string, args?: Row) => Promise<Row>;
interface Section {
  module: AuvpModule;
  /** Seções sem mês não mudam quando o filtro muda. */
  monthly?: boolean;
  load(run: Run, query: SectionQuery, modules: readonly AuvpModule[]): Promise<unknown>;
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
      const data = await run("auvp_financas_get_dashboard", { view: "daily_expenses", month });
      return {
        total: data.total,
        days: rows(data.days).map(({ date, total, count }) => ({ date, total, count })),
      };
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
            return { ...card, openBill: bills.openBill, bills: rows(bills.bills).slice(0, 3) };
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
              indicators: ["dividend_yield", "p_l", "p_vp"],
            }).then(marketByCode, () => undefined)
          : undefined;
      return {
        ...investments,
        positions: positions.map((item) => ({ ...item, market: market?.get(String(item.code)) })),
        marketAvailable: market !== undefined || codes.length === 0,
      };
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
} satisfies Record<string, Section>;

export type SectionName = keyof typeof sections;
export const isSectionName = (value: string): value is SectionName =>
  Object.hasOwn(sections, value);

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
    private readonly modules: readonly AuvpModule[],
    private readonly now: () => number = Date.now,
  ) {}

  async get(name: SectionName, query: SectionQuery, refresh = false): Promise<SectionResult> {
    const section: Section = sections[name];
    if (!this.modules.includes(section.module)) return { status: "off" };

    const key = section.monthly ? `${name}:${query.month}:${query.page}` : name;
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
