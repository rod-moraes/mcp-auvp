import { AuvpConfigError } from "../core/errors.js";
import type { AuvpFinancasClient } from "../core/http-client.js";
import { repeated } from "../core/query.js";
import { defineTool, type ToolDefinition } from "../mcp/tool-utils.js";
import { FIXED_INCOME_ORDER, fixedIncomeSchema, parseFixedIncome } from "./fixed-income.js";
import { fetchAnaliticaRanking } from "./ranking.js";
import {
  projectAsset,
  projectDividend,
  projectDocument,
  projectNews,
  projectQuotes,
  projectRentability,
  projectSearchItem,
  projectShareHolders,
  projectSummaries,
  projectVideo,
  row,
  rows,
  viabilitySeal,
} from "./project.js";
import {
  assetsSchema,
  balanceSchema,
  codeSchema,
  compareDresSchema,
  compareIndicatorSchema,
  creditPortfolioSchema,
  currencySchema,
  dividendsSchema,
  documentsSchema,
  dresSchema,
  emptySchema,
  etfSchema,
  indexSchema,
  indicatorAverageSchema,
  indicatorHistorySchema,
  listIndicatorsSchema,
  mostViewedSchema,
  newsSchema,
  quotesSchema,
  rankingSchema,
  rentabilitySchema,
  screenSchema,
  sealRankingSchema,
  searchSchema,
  summarySchema,
  toAggregate,
  videosSchema,
} from "./schemas.js";

const DAY_MS = 24 * 60 * 60 * 1_000;
/** `/api/assets-list/query` já levou 26 s em medição. */
const SLOW_QUERY = { timeoutMs: 60_000 };

export const analiticaToolDefinitions: ToolDefinition[] = [
  defineTool(
    "auvp_analitica_search",
    "Encontra ações, FIIs, ETFs, REITs e índices por nome ou código, com preço e Selo de Viabilidade.",
    searchSchema,
    async (client, args) => {
      const data = row(
        await client.getAnalitica("/api/search/unified", {
          q: args.query,
          limit: args.limit,
          types: args.types,
          countries: args.countries,
        }),
      );
      return { total: data.total, items: rows(data.items).map(projectSearchItem) };
    },
  ),
  defineTool(
    "auvp_analitica_get_asset",
    "Cartão rápido de um ativo: preço, P/L, P/VP, DY e Selo de Viabilidade.",
    codeSchema,
    async (client, args) => {
      const [asset, card] = await Promise.all([
        client.getAnalitica("/api/codes", { code: args.code }),
        client.postAnalitica("/api/bff", { code: args.code }, { key: "asset-image-tooltip" }),
      ]);
      const quote = row(card);
      return {
        ...row(asset),
        price: quote.quote,
        seal: viabilitySeal(quote.rating),
        indicators: Object.fromEntries(rows(quote.kpis).map((kpi) => [kpi.label, kpi.value])),
      };
    },
  ),
  defineTool(
    "auvp_analitica_get_assets",
    "Indicadores atuais de vários ativos numa só chamada, com preço e selo.",
    assetsSchema,
    async (client, args) =>
      rows(
        await client.getAnalitica(
          "/api/assets-list",
          { codes: repeated(args.codes), kpis: repeated(args.indicators) },
          SLOW_QUERY,
        ),
      ).map(projectAsset),
  ),
  defineTool(
    "auvp_analitica_screen_assets",
    "Lista ativos de um tipo e país, ordenados pelo indicador que você escolher.",
    screenSchema,
    async (client, args) => {
      const kpis = [...new Set([...args.indicators, args.sortBy])];
      const data = row(
        await client.getAnalitica(
          "/api/assets-list/query",
          {
            assetType: args.type,
            country: args.country,
            page: args.page,
            limit: args.limit,
            sortKey: args.sortBy,
            order: args.order,
            kpis: repeated(kpis),
          },
          SLOW_QUERY,
        ),
      );
      return {
        pagination: data.pagination,
        assets: rows(data.data).slice(0, args.limit).map(projectAsset),
      };
    },
  ),
  defineTool(
    "auvp_analitica_get_ranking",
    "Rankings prontos do site, como maiores DY, ROE ou empresas sem prejuízo. Para combinar indicadores, use screen_assets.",
    rankingSchema,
    async (client, args) => fetchAnaliticaRanking(client, args),
  ),
  defineTool(
    "auvp_analitica_rank_by_seal",
    "Ativos com uma cor do Selo de Viabilidade. Pode exigir assinatura.",
    sealRankingSchema,
    async (client, args) => {
      const data = row(
        await client.getAnalitica("/api/codes/ranked-by-rating", {
          rating_type: args.seal,
          type: args.type,
          page: args.page,
          limit: args.limit,
        }),
      );
      return {
        total: data.total,
        assets: rows(data.data).map((item) => ({
          code: item.code,
          name: row(item.company).trading_name ?? row(item.company).name,
        })),
      };
    },
  ),
  defineTool(
    "auvp_analitica_list_indicators",
    "Chaves dos indicadores aceitos pelas outras tools, com nome e fórmula.",
    listIndicatorsSchema,
    async (client, args) => {
      const types = await client.cached("analitica:indicators", DAY_MS, () =>
        client.getAnalitica("/api/indicators/types"),
      );
      const query = normalize(args.query);
      const matches = rows(types).filter((item) =>
        normalize(`${String(item.key)} ${String(item.name)}`).includes(query),
      );
      // A fórmula só vem numa busca específica; a lista inteira teria 50 KB.
      return matches.map((item) => ({
        key: item.key,
        name: item.name,
        ...(matches.length <= 10 ? { formula: item.formula, description: item.description } : {}),
      }));
    },
  ),
  defineTool(
    "auvp_analitica_get_indicator_history",
    "Histórico de um indicador de um ativo.",
    indicatorHistorySchema,
    async (client, args) =>
      client.getAnalitica("/api/indicators", {
        asset: args.code,
        indicator: args.indicator,
        aggregate: toAggregate(args.aggregate),
        period: `${args.years}Y`,
      }),
  ),
  defineTool(
    "auvp_analitica_get_indicator_average",
    "Valor atual de um indicador contra a média histórica do ativo e a do setor.",
    indicatorAverageSchema,
    async (client, args) => {
      const data = row(
        await client.getAnalitica(`/api/indicators/${encodeURIComponent(args.code)}/average`, {
          indicator: args.indicator,
        }),
      );
      const averages = (value: unknown) =>
        Object.fromEntries(rows(value).map((item) => [item.period, item.value]));
      return {
        current: data.actualValue,
        assetAverage: averages(data.indicatorAverage),
        sectorAverage: averages(data.sectorAverage),
      };
    },
  ),
  defineTool(
    "auvp_analitica_compare_indicator",
    "Compara um indicador entre ativos, ano a ano.",
    compareIndicatorSchema,
    async (client, args) => {
      const data = row(
        await client.getAnalitica("/api/indicators/compare", {
          codes: repeated(args.codes),
          indicator: args.indicator,
          from: args.fromYear,
          to: args.toYear,
        }),
      );
      return { indicator: row(data.indicator).name, series: data.series };
    },
  ),
  defineTool(
    "auvp_analitica_get_quotes",
    "Fechamentos de um ativo no período e a variação em % sobre o fechamento anterior: por dia em 1m, por semana nos períodos maiores. Sem ajuste por desdobramento ou grupamento.",
    quotesSchema,
    async (client, args) =>
      projectQuotes(
        await client.getAnalitica(`/api/quotes/${encodeURIComponent(args.code)}`, {
          period: args.period,
        }),
      ),
  ),
  defineTool(
    "auvp_analitica_get_balance",
    "Indicadores anuais de vários ativos de uma vez, por ano.",
    balanceSchema,
    async (client, args) =>
      client.getAnalitica("/api/balance", {
        codes: args.codes,
        indicators: args.indicators,
        // Esta rota quer o número puro; "5Y" devolve HTTP 500.
        period: args.years,
      }),
  ),
  defineTool(
    "auvp_analitica_get_dres",
    "Série de uma linha da DRE (receita, lucro, EBITDA) de um ativo.",
    dresSchema,
    async (client, args) =>
      client.getAnalitica("/api/dres", {
        asset: args.code,
        dre: args.metric,
        period: `${args.years}Y`,
        aggregate: toAggregate(args.aggregate),
        is_fund: args.isFund,
      }),
  ),
  defineTool(
    "auvp_analitica_compare_dres",
    "Compara uma linha da DRE entre ativos, ano a ano.",
    compareDresSchema,
    async (client, args) =>
      client.getAnalitica("/api/codes/dres", {
        codes: args.codes,
        key: args.metric,
        from: args.fromYear,
        to: args.toYear,
      }),
  ),
  defineTool(
    "auvp_analitica_get_dividends",
    "Dividendos e DY por ano ou trimestre, mais o último provento.",
    dividendsSchema,
    async (client, args) => {
      const data = row(
        await client.getAnalitica("/api/dividends", {
          code: args.code,
          period: `${args.years}Y`,
          aggregate: toAggregate(args.aggregate),
        }),
      );
      return {
        history: data.data,
        lastDividend: data.lastDividend ? projectDividend(data.lastDividend) : null,
        ...(args.includePayments
          ? { payments: rows(data.dividends).map(projectDividend) }
          : {}),
      };
    },
  ),
  defineTool(
    "auvp_analitica_list_fixed_income",
    "Títulos de renda fixa: Tesouro, CDB, LCI, LCA, debêntures e outros, com taxa, vencimento e emissor. Dez por página.",
    fixedIncomeSchema,
    async (client, args) =>
      parseFixedIncome(
        await client.getAnaliticaText("/renda-fixa", {
          page: args.page,
          categories: args.categories?.join(","),
          type: args.rateType,
          index: args.indexes?.join(","),
          rescue: args.maturity,
          fgc: args.fgc,
          liquidity: args.dailyLiquidity,
          tax_free: args.taxFree,
          orderBy: FIXED_INCOME_ORDER[args.orderBy],
          order: args.order,
        }),
        args.page,
      ),
  ),
  defineTool(
    "auvp_analitica_simulate_rentability",
    "Simula o retorno de um ativo contra CDI, IPCA, IBOV e IFIX, com ou sem aportes mensais.",
    rentabilitySchema,
    async (client, args) =>
      projectRentability(
        await client.getAnalitica(
          `/api/rentability/${encodeURIComponent(args.code)}`,
          {
            period: args.years === 1 ? "1y" : String(args.years),
            monthly_investment: args.monthlyInvestment,
            reinvest_dividends: args.reinvestDividends,
          },
          SLOW_QUERY,
        ),
      ),
  ),
  defineTool(
    "auvp_analitica_get_results_summary",
    "Resumo escrito dos resultados e relatórios de uma ação ou FII, do mais recente ao mais antigo.",
    summarySchema,
    async (client, args) => {
      const asset = row(await client.getAnalitica("/api/codes", { code: args.code }));
      const route = asset.isFund ? "fii-summary" : "summaries";
      return projectSummaries(
        await client.getAnalitica(`/api/${route}/${encodeURIComponent(args.code)}`),
        args.position,
      );
    },
  ),
  defineTool(
    "auvp_analitica_list_documents",
    "Documentos oficiais entregues por uma empresa ou fundo, com link.",
    documentsSchema,
    async (client, args) => {
      const range = lastYear(args.from, args.to);
      const data = row(
        await client.getAnalitica("/api/documents", {
          code: args.code,
          page: args.page,
          ...range,
        }),
      );
      return { total: data.total, documents: rows(data.data).map(projectDocument) };
    },
  ),
  defineTool(
    "auvp_analitica_list_share_holders",
    "Acionistas de uma empresa, do maior para o menor.",
    codeSchema,
    async (client, args) =>
      projectShareHolders(
        await client.getAnalitica("/api/share-holders", { ticker: args.code }),
      ),
  ),
  defineTool(
    "auvp_analitica_get_credit_portfolio",
    "Carteira de crédito de um banco por indexador, região ou pessoa física e jurídica.",
    creditPortfolioSchema,
    async (client, args) =>
      client.getAnalitica("/api/credit-portfolio", {
        companyId: await resolveCompanyId(client, args.code),
        report: args.report,
        period: `${args.years}Y`,
        aggregate: toAggregate(args.aggregate),
      }),
  ),
  defineTool(
    "auvp_analitica_get_market_overview",
    "Índices com a última cotação, taxas (CDI, Selic, IPCA, IGP-M) e dólar.",
    emptySchema,
    async (client) => {
      const [indices, rates, dollar] = await Promise.all([
        client.getAnalitica("/api/index/list-with-last-quote"),
        client.getAnalitica("/api/rate/list-with-last-value"),
        client.getAnalitica("/api/currency-quote", { currency: "USD" }),
      ]);
      return {
        rates,
        dollar: row(dollar).quote,
        indices: rows(indices).map((item) => ({
          code: item.code,
          name: item.name,
          country: item.country_id,
          quote: item.last_quote,
          variation: item.variation,
        })),
      };
    },
  ),
  defineTool(
    "auvp_analitica_get_index",
    "Composição, setores ou rentabilidade de um índice contra CDI e IBOV.",
    indexSchema,
    async (client, args) => {
      const base = `/api/index/${encodeURIComponent(args.index)}`;
      if (args.view === "rentability") {
        return client.getAnalitica(`${base}/compare-rentabilities`, lastYear(args.from, args.to));
      }
      if (args.view === "sectors") {
        return rows(await client.getAnalitica(`${base}/sectors`)).map((item) => item.name);
      }
      return rows(await client.getAnalitica(`${base}/companies`)).map((item) => ({
        code: row(item.company_code).code,
        name: row(row(item.company_code).company).name,
        weight: item.part,
      }));
    },
  ),
  defineTool(
    "auvp_analitica_list_etfs_holding",
    "ETFs que têm um ativo na carteira e com que peso. Exige assinatura.",
    codeSchema,
    async (client, args) => client.getAnalitica("/api/etfs/by-asset", { code: args.code }),
  ),
  defineTool(
    "auvp_analitica_get_etf_portfolio",
    "Carteira de um ETF por ativo, setor ou país.",
    etfSchema,
    async (client, args) => {
      const suffix = args.view === "holdings" ? "" : `/${args.view}`;
      return client.getAnalitica(`/api/etfs/portfolio${suffix}`, {
        issuer_id: await resolveEtfIssuerId(client, args.code),
        ...(args.view === "holdings" ? { page: args.page, limit: args.limit } : {}),
      });
    },
  ),
  defineTool(
    "auvp_analitica_list_news",
    "Notícias da Analítica, por ativo ou texto.",
    newsSchema,
    async (client, args) => {
      const data = row(
        await client.getAnalitica("/api/news", {
          asset: args.code,
          search: args.search,
          page: args.page,
        }),
      );
      return { total: data.total, news: rows(data.data).map(projectNews) };
    },
  ),
  defineTool(
    "auvp_analitica_list_videos",
    "Vídeos e análises da AUVP, em geral ou sobre um ativo.",
    videosSchema,
    async (client, args) => {
      const data = row(
        await client.getAnalitica("/api/videos", { asset: args.code, page: args.page }),
      );
      return { totalPages: data.totalPages, videos: rows(data.videos).map(projectVideo) };
    },
  ),
  defineTool(
    "auvp_analitica_list_most_viewed",
    "Ativos mais vistos na Analítica.",
    mostViewedSchema,
    async (client, args) =>
      rows(await client.getAnalitica("/api/views/most-viewed", args)).map((item) => ({
        code: item.symbol,
        name: item.name,
        price: item.price,
        change: item.change,
        seal: viabilitySeal(item.rating),
      })),
  ),
  defineTool(
    "auvp_analitica_get_currency_quote",
    "Cotação de uma moeda em reais. Hoje a API só tem o dólar.",
    currencySchema,
    async (client, args) => client.getAnalitica("/api/currency-quote", args),
  ),
  defineTool(
    "auvp_analitica_get_me",
    "Conta na Analítica: usuário, assinatura e créditos de uso.",
    emptySchema,
    async (client) => {
      const [me, premium, credits, subscriptions] = await Promise.all([
        client.getAnalitica("/api/auth/me"),
        client.getAnalitica("/api/auth/is-premium"),
        client.getAnalitica("/api/credits"),
        client.getAnalitica("/api/subscriptions"),
      ]);
      const user = row(row(me).me);
      return {
        name: user.name,
        capabilities: user.capabilities,
        ...row(premium),
        credits,
        subscriptions: row(subscriptions).subscriptions,
      };
    },
  ),
  defineTool(
    "auvp_analitica_list_favorites",
    "Ativos favoritos do usuário na Analítica.",
    emptySchema,
    async (client) => rows(await client.getAnalitica("/api/favorites")).map(projectAsset),
  ),
  defineTool(
    "auvp_analitica_list_alerts",
    "Alertas de preço que o usuário criou para um ativo.",
    codeSchema,
    async (client, args) => client.getAnalitica("/api/alerts", { asset: args.code }),
  ),
  defineTool(
    "auvp_analitica_list_notifications",
    "Notificações do usuário na Analítica.",
    emptySchema,
    async (client) => {
      const data = row(await client.getAnalitica("/api/notifications"));
      return {
        unread: data.notRead,
        notifications: rows(data.notifications).map((item) => ({
          title: item.title,
          content: plainText(item.content),
          read: item.read,
          createdAt: item.createdAt,
        })),
      };
    },
  ),
];

/** A API pede o id interno da empresa, que vem nos documentos dela. */
async function resolveCompanyId(client: AuvpFinancasClient, code: string): Promise<number> {
  return client.cached(`analitica:company:${code}`, DAY_MS, async () => {
    const data = row(
      await client.getAnalitica("/api/documents", { code, page: 1, ...lastYear() }),
    );
    const id = rows(data.data)[0]?.company_id;
    if (typeof id !== "number") {
      throw new AuvpConfigError(`Não encontrei a empresa de ${code} na Analítica.`);
    }
    return id;
  });
}

/** O emissor do ETF só aparece na página dele, não na API de ativos. */
async function resolveEtfIssuerId(client: AuvpFinancasClient, code: string): Promise<number> {
  return client.cached(`analitica:etf:${code}`, DAY_MS, async () => {
    const html = await client.getAnaliticaText(`/etfs/${encodeURIComponent(code)}`);
    const id = html.match(/issuer_id\\*"?:\s*(\d+)/)?.[1];
    if (!id) {
      throw new AuvpConfigError(`${code} não é um ETF conhecido pela Analítica.`);
    }
    return Number(id);
  });
}

function lastYear(from?: string, to?: string): { from: string; to: string } {
  const end = to ?? new Date().toISOString().slice(0, 10);
  const start = new Date(`${end}T00:00:00Z`);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  return { from: from ?? start.toISOString().slice(0, 10), to: end };
}

function plainText(value: unknown): string {
  const text = String(value ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return text.length > 500 ? `${text.slice(0, 500)}…` : text;
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
