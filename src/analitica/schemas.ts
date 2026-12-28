import { z } from "zod";
import { analiticaRankingTypeValues } from "./ranking-types.js";

export const code = z
  .string()
  .regex(/^[A-Za-z0-9._-]+$/, "Use um código como BBAS3 ou AAPL.")
  .transform((value) => value.toUpperCase());
const codes = z.array(code).min(1);
const page = z.number().int().positive().default(1);
const year = z.string().regex(/^\d{4}$/, "Use YYYY.");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
const years = z
  .number()
  .int()
  .min(1)
  .max(30)
  .default(5)
  .describe("Anos de histórico; sem login a API para em cerca de 5");
const aggregate = z.enum(["annual", "quarterly"]).default("annual");
const indicatorKey = z
  .string()
  .regex(/^[a-z0-9_]+$/)
  .describe("Chave de list_indicators, ex.: roe, p_l, dividend_yield");

export const toAggregate = (value: "annual" | "quarterly"): string =>
  value === "annual" ? "ANUAL" : "TRIMESTRAL";

export const emptySchema = z.object({}).strict();
export const codeSchema = z.object({ code }).strict();

export const searchSchema = z
  .object({
    query: z.string().min(1).describe("Nome ou código"),
    types: z
      .array(z.enum(["stock", "fii", "fiagro", "fi_infra", "reit", "etf", "index", "rate"]))
      .optional(),
    countries: z.array(z.string().length(3)).optional().describe("Ex.: BRA, USA"),
    limit: z.number().int().min(1).max(50).default(10),
  })
  .strict();

export const assetsSchema = z
  .object({
    codes: codes.max(30),
    indicators: z.array(indicatorKey).min(1).max(20).describe("Chaves de list_indicators"),
  })
  .strict();

export const screenSchema = z
  .object({
    type: z.enum(["stock", "fii", "fiagro", "reit", "etf"]).default("stock"),
    country: z.string().length(3).default("BRA").describe("Ex.: BRA, USA"),
    indicators: z
      .array(indicatorKey)
      .min(1)
      .max(12)
      .default(["dividend_yield", "p_l", "p_vp", "roe"]),
    sortBy: indicatorKey.default("dividend_yield"),
    order: z.enum(["asc", "desc"]).default("desc"),
    page,
    limit: z.number().int().min(1).max(50).default(20),
  })
  .strict();

export const rankingSchema = z
  .object({
    segment: z.enum(["acoes", "stocks", "fiis"]).describe("acoes: Brasil; stocks: EUA"),
    rankingType: z
      .enum(analiticaRankingTypeValues)
      .describe("fiis aceita dividend_yield, liquidez, menor_p_vp e maior_p_vp"),
    page,
    limit: z.number().int().min(1).max(50).default(20),
  })
  .strict();

export const sealRankingSchema = z
  .object({
    seal: z.enum(["blue", "green", "yellow", "red"]).describe("blue: Azulim; red: Bomba"),
    type: z.string().min(1).default("stock"),
    page,
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict();

export const quotesSchema = z
  .object({ code, period: z.enum(["1m", "6m", "1y", "5y", "10y", "max"]).default("1m") })
  .strict();

export const balanceSchema = z
  .object({
    codes: codes.max(20),
    indicators: z.array(indicatorKey).min(1).max(20),
    years,
  })
  .strict();

export const dresSchema = z
  .object({
    code,
    metric: z
      .string()
      .regex(/^[a-z0-9_]+$/)
      .describe("Ex.: receita_liquida, lucro_liquido, ebitda"),
    years,
    aggregate,
    isFund: z.boolean().optional(),
  })
  .strict();

export const compareDresSchema = z
  .object({
    codes: codes.min(2).max(10),
    metric: z.string().regex(/^[a-z0-9_]+$/).describe("Ex.: lucro_liquido"),
    fromYear: year,
    toYear: year,
  })
  .strict();

export const indicatorHistorySchema = z
  .object({ code, indicator: indicatorKey, years, aggregate })
  .strict();

export const compareIndicatorSchema = z
  .object({
    codes: codes.min(2).max(10),
    indicator: indicatorKey,
    fromYear: year,
    toYear: year,
  })
  .strict();

export const indicatorAverageSchema = z.object({ code, indicator: indicatorKey }).strict();

export const listIndicatorsSchema = z
  .object({ query: z.string().default("").describe("Filtra por nome ou chave") })
  .strict();

export const dividendsSchema = z
  .object({
    code,
    years,
    aggregate,
    includePayments: z.boolean().default(false).describe("Inclui cada pagamento"),
  })
  .strict();

export const rentabilitySchema = z
  .object({
    code,
    years: z.number().int().min(1).max(30).default(1),
    monthlyInvestment: z.number().nonnegative().optional().describe("Aporte mensal em reais"),
    reinvestDividends: z.boolean().optional(),
  })
  .strict();

export const documentsSchema = z
  .object({
    code,
    from: isoDate.optional().describe("Padrão: um ano atrás"),
    to: isoDate.optional(),
    page,
  })
  .strict();

export const creditPortfolioSchema = z
  .object({
    code: code.describe("Banco, ex.: BBAS3"),
    report: z.enum(["indexador", "region", "pf_pj"]),
    years,
    aggregate,
  })
  .strict();

export const summarySchema = z
  .object({
    code,
    position: z.number().int().min(0).default(0).describe("0 é o mais recente"),
  })
  .strict();

export const indexSchema = z
  .object({
    index: code.describe("Ex.: IBOV, IFIX"),
    view: z.enum(["companies", "sectors", "rentability"]).default("companies"),
    from: isoDate.optional().describe("Para rentability; padrão: um ano atrás"),
    to: isoDate.optional(),
  })
  .strict();

export const etfSchema = z
  .object({
    code: code.describe("ETF, ex.: BOVA11"),
    view: z.enum(["holdings", "sectors", "countries"]).default("holdings"),
    page,
    limit: z.number().int().min(1).max(50).default(20),
  })
  .strict();

export const newsSchema = z
  .object({ code: code.optional(), search: z.string().min(1).optional(), page })
  .strict();

export const videosSchema = z.object({ code: code.optional(), page }).strict();

export const mostViewedSchema = z
  .object({ limit: z.number().int().min(1).max(50).default(10) })
  .strict();

export const currencySchema = z.object({ currency: z.string().length(3).default("USD") }).strict();
