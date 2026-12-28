/** Leituras do servidor local, com a última resposta boa guardada na página. */
import { shift, state } from "./state.js";

export const MONTHLY = new Set(["summary", "cashflow", "budget", "daily", "recurrences", "transactions", "history", "budgethistory", "breakdown", "trend"]);
/** Séries de vários meses não andam junto com o mês: dá para clicar em um e voltar. */
const LONG = { cashflow: 11, history: 5, budgethistory: 5, trend: 5 };
/** Seções que mudam com a escolha do widget. */
const PICKED = new Set(["asset", "dividends", "ranking", "forum", "leaderboard", "dictionary", "budgethistory", "quotes", "versus", "indicator", "results", "etf"]);
const requests = new Map();
/** Última resposta boa de cada seção, só enquanto a página está aberta. */
const memory = new Map();
function addressOf(section, { page = 1, month = state.month, pick } = {}) {
  if (LONG[section] && month >= shift(state.currentMonth, -LONG[section])) month = state.currentMonth;
  const query = new URLSearchParams({ page });
  if (month) query.set("month", month);
  if (pick && PICKED.has(section)) query.set("pick", pick);
  return { query, key: MONTHLY.has(section) || PICKED.has(section) ? `${section}?${query}` : section };
}
export const recall = (section, options) => memory.get(addressOf(section, options).key);
export async function load(section, options = {}) {
  const { query, key } = addressOf(section, options);
  // Vários cartões usam a mesma seção: um pedido só atende todos.
  if (!requests.has(key)) {
    const request = fetch(`/api/${section}?${query}${options.refresh ? "&refresh" : ""}`)
      .then((response) => {
        if (response.status === 401) throw new Error("Link vencido. Peça ao agente para abrir o painel de novo.");
        if (!response.ok) throw new Error("O painel não respondeu.");
        return response.json();
      })
      .catch((error) => ({
        status: "error",
        message: error instanceof TypeError ? "O servidor MCP foi desligado. Peça ao agente para abrir o painel de novo." : error.message,
      }))
      .then((result) => {
        const last = memory.get(key);
        // Falhou agora, mas já tinha respondido: melhor o dado antigo, com aviso, que nada.
        if (result.status === "error") return last?.status === "ok" ? { ...last, stale: result.message } : result;
        memory.set(key, result);
        return result;
      })
      .finally(() => requests.delete(key));
    requests.set(key, request);
  }
  return requests.get(key);
}

/** "Atualizar" traz a primeira página nova: as seguintes não podem ser as velhas. */
export function forgetPages() {
  for (const key of memory.keys()) if (/^transactions\?page=(?!1&)/.test(key)) memory.delete(key);
}

export async function readLayout() {
  const response = await fetch("/api/layout");
  if (!response.ok) throw new Error(response.status === 401 ? "Link vencido. Peça ao agente para abrir o painel de novo." : "O painel não respondeu.");
  return response.json();
}
/** Devolve o código HTTP: 204 gravou, 409 outra janela mudou as abas, 0 nem houve resposta. */
export const writeLayout = (change) =>
  fetch("/api/layout", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(change), keepalive: true })
    .then((response) => response.status, () => 0);
