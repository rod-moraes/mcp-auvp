/**
 * Confere as tools de leitura contra a API real, com a sessão salva.
 * Só mostra situação, tempo e tamanho: nunca o conteúdo da conta.
 *
 *   npm run verify            todas as tools de leitura
 *   npm run verify analitica  só um módulo
 */
import { createAuvpFinancasClient } from "../src/server.js";
import { callAuvpTool, listAuvpTools } from "../src/mcp/registry.js";

// Baixa de propósito: muitas consultas seguidas fazem o site bloquear a rede.
const CONCURRENCY = 2;
const filter = process.argv[2];
const client = createAuvpFinancasClient();
const month = new Date().toISOString().slice(0, 7);
const year = new Date().getUTCFullYear();

type Json = Record<string, unknown>;

async function call(name: string, args: Json = {}): Promise<unknown> {
  const result = await callAuvpTool(client, name, args);
  const [content] = result.content;
  const text = content?.type === "text" ? content.text : "";
  if (result.isError) throw new Error(text);
  return JSON.parse(text) as unknown;
}

const items = (value: unknown, key: string): Json[] => {
  const list = (value as Json | undefined)?.[key];
  return Array.isArray(list) ? (list as Json[]) : [];
};

/** Ids da própria conta, usados só para montar as chamadas seguintes. */
async function loadContext() {
  if (filter && filter !== "financas") return {};
  const accounts = await call("auvp_financas_list_accounts").catch(() => undefined);
  const card = items(accounts, "accounts").find((account) => account.type === "CREDIT");
  const page = await call("auvp_financas_list_transactions", { limit: 1 }).catch(() => undefined);
  const bills = card
    ? await call("auvp_financas_list_bills", { accountId: card.id }).catch(() => undefined)
    : undefined;
  return {
    cardId: card?.id,
    transactionId: items(page, "transactions")[0]?.id,
    billId: items(bills, "bills")[0]?.id,
  };
}

const context = await loadContext();
const code = { code: "WEGE3" };
const span = { fromYear: String(year - 4), toYear: String(year) };

/** Argumentos de exemplo; `null` pula a tool quando a conta não tem o dado. */
const samples: Record<string, Json | null> = {
  auvp_financas_get_cashflow: { from: `${year}-01-01`, to: `${month}-01` },
  auvp_financas_get_monthly_budget: { month },
  auvp_financas_get_transaction: context.transactionId
    ? { transactionId: context.transactionId }
    : null,
  auvp_financas_list_reference: { kinds: ["categories", "tags", "budgets", "cards"] },
  auvp_financas_list_bills: context.cardId ? { accountId: context.cardId } : null,
  auvp_financas_get_bill_transactions: context.billId ? { billId: context.billId } : null,
  auvp_financas_search_banks: { query: "nu" },
  auvp_analitica_search: { query: "weg" },
  auvp_analitica_get_assets: { codes: ["WEGE3", "PETR4"], indicators: ["roe", "p_l"] },
  auvp_analitica_get_ranking: { segment: "acoes", rankingType: "roe" },
  auvp_analitica_rank_by_seal: { seal: "blue" },
  auvp_analitica_get_indicator_history: { ...code, indicator: "roe" },
  auvp_analitica_get_indicator_average: { ...code, indicator: "roe" },
  auvp_analitica_compare_indicator: { codes: ["WEGE3", "PETR4"], indicator: "roe", ...span },
  auvp_analitica_get_balance: { codes: ["WEGE3"], indicators: ["roe", "p_l"] },
  auvp_analitica_get_dres: { ...code, metric: "lucro_liquido" },
  auvp_analitica_compare_dres: { codes: ["WEGE3", "PETR4"], metric: "lucro_liquido", ...span },
  auvp_analitica_get_credit_portfolio: { code: "BBAS3", report: "region" },
  auvp_analitica_get_index: { index: "IBOV" },
  auvp_analitica_get_etf_portfolio: { code: "BOVA11" },
  auvp_carteira_search_asset_suggestions: { type: "acoes_nacionais", search: "WEG" },
  auvp_carteira_search_country_ratings: { query: "brasil" },
  auvp_comunidade_search: { query: "tesouro" },
  auvp_comunidade_list_forum_topics: { forum: 1 },
  auvp_comunidade_get_leaderboard: { kind: "contributors" },
  auvp_dicionario_search_terms: { query: "dividendo" },
};
for (const name of [
  "get_asset",
  "get_quotes",
  "get_dividends",
  "simulate_rentability",
  "get_results_summary",
  "list_documents",
  "list_share_holders",
  "list_etfs_holding",
  "list_alerts",
]) {
  samples[`auvp_analitica_${name}`] = code;
}

async function linkedSamples(): Promise<void> {
  if (!filter || filter === "comunidade") {
    const forums = items(await call("auvp_comunidade_list_forums"), "forums");
    // O primeiro item é a categoria raiz, que não tem tópicos.
    samples.auvp_comunidade_list_forum_topics = forums[1] ? { forum: forums[1].id } : null;
    const found = await call("auvp_comunidade_search", { query: "tesouro" }).catch(() => undefined);
    const url = items(found, "results")[0]?.url;
    samples.auvp_comunidade_get_topic = url ? { url } : null;
  }
  if (!filter || filter === "minha") {
    const lives = await call("auvp_minha_list_lives", { pageSize: 1 }).catch(() => undefined);
    const liveId = items(lives, "items")[0]?.id;
    samples.auvp_minha_get_live = liveId ? { liveId } : null;
  }
  if (!filter || filter === "dicionario") {
    const found = await call("auvp_dicionario_search_terms", { query: "dividendo" });
    const termId = items(found, "terms")[0]?.id;
    samples.auvp_dicionario_get_term = termId ? { termId } : null;
  }
}
await linkedSamples();

const queue = listAuvpTools(undefined, true).filter(
  (tool) => tool.name !== "auvp_ensure_auth" && (!filter || tool.name.startsWith(`auvp_${filter}_`)),
);
const total = queue.length;
let failures = 0;

await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let tool = queue.shift(); tool; tool = queue.shift()) {
      const args = samples[tool.name];
      if (args === null) {
        console.log(`-  ${tool.name} (sem dado na conta para testar)`);
        continue;
      }
      const startedAt = Date.now();
      try {
        const value = await call(tool.name, args ?? {});
        const text = JSON.stringify(value);
        const empty = /^(\[\]|\{\}|null)$/.test(text) ? " VAZIO" : "";
        const cut = value && typeof value === "object" && "cortes" in value ? " CORTADA" : "";
        console.log(`ok ${tool.name} ${Date.now() - startedAt}ms ${text.length}B${empty}${cut}`);
      } catch (error) {
        failures += 1;
        // O corpo do erro pode trazer dados da conta: mostra só o código HTTP.
        const message = error instanceof Error ? error.message : String(error);
        const reason = message.match(/HTTP \d{3}/)?.[0] ?? message.split(/https?:|Body:/)[0];
        console.log(`XX ${tool.name} ${Date.now() - startedAt}ms ${reason?.slice(0, 120)}`);
      }
    }
  }),
);

console.log(`\n${total - failures}/${total} tools sem erro.`);
process.exit(failures > 0 ? 1 : 0);
