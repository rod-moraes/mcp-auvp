import { AuvpApiError } from "../core/errors.js";
import type { AuvpFinancasClient } from "../core/http-client.js";
import { defineTool, type ToolDefinition } from "../mcp/tool-utils.js";
import {
  compact,
  projectAccount,
  projectBank,
  projectBill,
  projectConnection,
  projectInvestments,
  projectMonthlyBudget,
  projectTransaction,
  projectTransactionPage,
  unwrapData,
} from "./project.js";
import {
  accountIdSchema,
  banksSchema,
  billTransactionsSchema,
  budgetGoalsSchema,
  cashflowSchema,
  createAccountSchema,
  createRecurrenceSchema,
  createTagSchema,
  createTransactionSchema,
  createTransferSchema,
  dashboardSchema,
  deleteTransactionsSchema,
  emptySchema,
  installmentsSchema,
  listAccountsSchema,
  listTransactionsSchema,
  markTransferSchema,
  monthlyBudgetSchema,
  monthSchema,
  payBillSchema,
  referenceSchema,
  removeRecurrenceSchema,
  splitTransactionSchema,
  tagIdSchema,
  toBrDate,
  toBrMonth,
  toTransactionDate,
  transactionIdSchema,
  transferIdSchema,
  updateAccountSchema,
  updateRecurrenceSchema,
  updateTagSchema,
  updateTransactionsSchema,
} from "./schemas.js";

const DAY_MS = 24 * 60 * 60 * 1_000;

function list(value: unknown, key?: string): unknown[] {
  if (Array.isArray(value)) return value;
  const inner = key && value && typeof value === "object"
    ? (value as Record<string, unknown>)[key]
    : undefined;
  return Array.isArray(inner) ? inner : [];
}

export const financasToolDefinitions: ToolDefinition[] = [
  defineTool(
    "auvp_financas_get_profile",
    "Perfil, plano e mês de referência atual do usuário em Finanças.",
    emptySchema,
    async (client) => {
      const [profile, access] = await Promise.all([
        client.get("/users/profile"),
        client.get("/access/status"),
      ]);
      const data = unwrapData(profile) as Record<string, unknown>;
      // Lista fechada, para um campo pessoal novo na API não vazar.
      return {
        profile: compact({
          name: data.name,
          monthlyIncome: data.monthly_income,
          financialGoals: data.financial_goals,
          monthStartDay: data.month_start_day,
          currentReferenceMonth: data.current_reference_month,
          connectedAccounts: data.connected_accounts_count,
        }),
        access,
      };
    },
  ),
  defineTool(
    "auvp_financas_get_dashboard",
    "Resumo financeiro pronto: renda, gastos, aportes e saldo do mês, patrimônio líquido ou gastos por dia. Prefira esta tool a somar transações.",
    dashboardSchema,
    async (client, args) => {
      const date = toBrMonth(args.month);
      if (args.view === "net_worth") return client.get("/dashboard/net-worth");
      if (args.view === "daily_expenses") return client.get("/dashboard/daily-expenses", { date });
      if (args.view === "overview") return client.get("/dashboard", { date });
      return client.get("/dashboard/summary", { date });
    },
  ),
  defineTool(
    "auvp_financas_get_cashflow",
    "Entradas, saídas e aportes de um período, com o total de cada mês.",
    cashflowSchema,
    async (client, args) =>
      client.get("/dashboard/cashflow", {
        startDate: toBrDate(args.from),
        endDate: toBrDate(args.to),
      }),
  ),
  defineTool(
    "auvp_financas_get_monthly_budget",
    "Orçamento do mês: meta, gasto e saldo de cada categoria de orçamento.",
    monthlyBudgetSchema,
    async (client, args) =>
      projectMonthlyBudget(
        await client.get("/budgets/monthly", { date: toBrMonth(args.month) }),
        args.includeTransactions,
      ),
  ),
  defineTool(
    "auvp_financas_list_accounts",
    "Contas e cartões com saldo, dívida e limite, mais o resumo por tipo.",
    listAccountsSchema,
    async (client, args) => {
      const [data, hidden] = await Promise.all([
        client.get("/accounts"),
        args.includeHidden ? client.get("/accounts/hidden") : [],
      ]);
      return {
        summary: (data as { accountsSummary?: unknown }).accountsSummary,
        accounts: list(data, "accounts").map(projectAccount),
        ...(args.includeHidden ? { hidden: list(hidden).map(projectAccount) } : {}),
      };
    },
  ),
  defineTool(
    "auvp_financas_get_connections",
    "Estado das conexões bancárias e se dá para pedir nova sincronização. Consulte antes de afirmar que um saldo está atualizado.",
    emptySchema,
    async (client) => {
      const [connections, resync] = await Promise.all([
        client.get("/accounts/connection-health"),
        client.get("/items/resync"),
      ]);
      return { connections: list(connections).map(projectConnection), resync };
    },
  ),
  defineTool(
    "auvp_financas_list_transactions",
    "Transações com filtros por data, mês, conta, categoria, orçamento, tag, valor e texto. Não some as marcadas como ignored ou internalTransfer: não são gasto.",
    listTransactionsSchema,
    async (client, args) => projectTransactionPage(await client.get("/transactions", args)),
  ),
  defineTool(
    "auvp_financas_get_transaction",
    "Todos os dados de uma transação, inclusive pagador e recebedor.",
    transactionIdSchema,
    async (client, args) => unwrapData(await client.get(`/transactions/${args.transactionId}`)),
  ),
  defineTool(
    "auvp_financas_list_reference",
    "Ids de categorias, tags, orçamentos e cartões, para filtrar ou classificar transações.",
    referenceSchema,
    async (client, args) => {
      const loaders: Record<(typeof args.kinds)[number], () => Promise<unknown>> = {
        categories: async () =>
          list(
            await client.cached("financas:categories", DAY_MS, () => client.get("/categories")),
            "categories",
          ).map((item) => {
            const { category_id: id, description, type } = item as Record<string, unknown>;
            return { id, description, type };
          }),
        tags: async () =>
          list(unwrapData(await client.get("/tags"))).map((item) => {
            const { id, name, color } = item as Record<string, unknown>;
            return { id, name, color };
          }),
        budgets: async () => {
          const [budgets, goals] = await Promise.all([
            client.get("/budgets"),
            client.get("/budgets/goals"),
          ]);
          return list(budgets).map((item) => {
            const { id, name, key } = item as Record<string, unknown>;
            const goal = list(goals).find(
              (entry) => (entry as Record<string, unknown>).budgetId === id,
            ) as Record<string, unknown> | undefined;
            return compact({ id, name, key, goalPercent: goal?.value });
          });
        },
        cards: () => client.get("/transactions/filter-options"),
      };
      const entries = await Promise.all(
        [...new Set(args.kinds)].map(async (kind) => [kind, await loaders[kind]()] as const),
      );
      return Object.fromEntries(entries);
    },
  ),
  defineTool(
    "auvp_financas_list_bills",
    "Faturas fechadas de um cartão e a estimativa da fatura aberta.",
    accountIdSchema,
    async (client, args) => {
      const [bills, estimated] = await Promise.all([
        client.get(`/bills/account/${args.accountId}`),
        client.get(`/bills/account/${args.accountId}/estimated`).catch(() => undefined),
      ]);
      const { transactions, ...open } = (estimated ?? {}) as Record<string, unknown>;
      return {
        openBill: estimated
          ? { ...open, transactionCount: list(transactions).length }
          : null,
        bills: list(bills).map(projectBill),
      };
    },
  ),
  defineTool(
    "auvp_financas_get_bill_transactions",
    "Compras de uma fatura fechada (billId) ou da fatura aberta de um cartão.",
    billTransactionsSchema,
    async (client, args) => {
      const data = args.billId
        ? await client.get(`/bills/${encodeURIComponent(args.billId)}/transactions`)
        : await client.get(`/bills/account/${args.openBillAccountId}/estimated`);
      return { transactions: list(data, "transactions").map(projectTransaction) };
    },
  ),
  defineTool(
    "auvp_financas_list_investments",
    "Investimentos das instituições conectadas: posições, totais por tipo e vencimentos. Para a Carteira do Diagrama do Cerrado, use auvp_carteira_get_portfolio.",
    emptySchema,
    async (client) => projectInvestments(await client.get("/investments")),
  ),
  defineTool(
    "auvp_financas_list_loans",
    "Empréstimos, financiamentos e cheque especial em aberto.",
    emptySchema,
    async (client) => client.get("/loans"),
  ),
  defineTool(
    "auvp_financas_get_retrospective",
    "Retrospectiva do ano corrente: gasto por orçamento contra o plano, melhor mês, maiores categorias e dias sem gasto.",
    emptySchema,
    async (client) => {
      const { first_name: _name, ...data } = (await client.get(
        `/retrospective/${new Date().getFullYear()}`,
      )) as Record<string, unknown>;
      return data;
    },
  ),
  defineTool(
    "auvp_financas_list_recurrences",
    "Lançamentos que se repetem todo mês (assinaturas, aluguel, salário) e a situação de cada um no mês.",
    monthSchema,
    async (client, args) => client.get("/transaction-recurrences", { referenceMonth: args.month }),
  ),
  defineTool(
    "auvp_financas_search_banks",
    "Procura o código de um banco, para criar conta manual.",
    banksSchema,
    async (client, args) => {
      const banks = await client.cached("financas:banks", DAY_MS, () => client.get("/banks"));
      const query = normalize(args.query);
      return list(banks)
        .map(projectBank)
        .filter((bank) => normalize(`${String(bank.name)} ${String(bank.code)}`).includes(query))
        .slice(0, 30);
    },
  ),
  defineTool(
    "auvp_financas_request_sync",
    "Pede nova importação de todas as conexões bancárias. Limite de 1 pedido a cada 24 horas; veja antes get_connections.",
    emptySchema,
    async (client) => client.post("/items/resync", {}),
    "write",
  ),
  defineTool(
    "auvp_financas_create_account",
    "Cria uma conta ou cartão manual.",
    createAccountSchema,
    async (client, { cardBrand, ...account }) =>
      unwrapData(
        await client.post("/accounts/manual", {
          ...account,
          ...(cardBrand ? { creditData: { brand: cardBrand } } : {}),
        }),
      ),
    "write",
  ),
  defineTool(
    "auvp_financas_update_account",
    "Altera os dados de uma conta.",
    updateAccountSchema,
    async (client, args) =>
      unwrapData(await client.patch(`/accounts/${args.accountId}`, args.changes)),
    "destructive",
  ),
  defineTool(
    "auvp_financas_delete_account",
    "Remove uma conta e devolve o que foi afetado. Confirme com o usuário antes.",
    accountIdSchema,
    async (client, args) => {
      const preview = await client
        .get(`/accounts/${args.accountId}/deletion-preview`)
        .catch(() => undefined);
      return { result: await client.delete(`/accounts/${args.accountId}`), preview };
    },
    "destructive",
  ),
  defineTool(
    "auvp_financas_create_transaction",
    "Lança uma transação manual, à vista ou parcelada no cartão.",
    createTransactionSchema,
    async (client, args) =>
      unwrapData(
        await client.post("/transactions/manual", {
          ...args,
          accountId: args.accountId ?? null,
          date: toTransactionDate(args.date),
        }),
      ),
    "write",
  ),
  defineTool(
    "auvp_financas_update_transactions",
    "Altera uma ou várias transações: categoria, orçamento, tags, descrição, mês. Só os campos enviados mudam.",
    updateTransactionsSchema,
    async (client, args) => updateTransactions(client, args.transactions),
    "destructive",
  ),
  defineTool(
    "auvp_financas_delete_transactions",
    "Remove transações. Confirme com o usuário antes.",
    deleteTransactionsSchema,
    async (client, args) =>
      runBatch(args.transactionIds, (id) => client.delete(`/transactions/${id}`)),
    "destructive",
  ),
  defineTool(
    "auvp_financas_create_recurrence",
    "Cadastra um lançamento mensal que se repete. A AUVP já cria os lançamentos dos próximos meses.",
    createRecurrenceSchema,
    async (client, args) => client.post("/transaction-recurrences", args),
    "write",
  ),
  defineTool(
    "auvp_financas_update_recurrence",
    "Altera um lançamento recorrente.",
    updateRecurrenceSchema,
    async (client, args) =>
      client.patch(`/transaction-recurrences/${args.recurrenceId}`, args.changes),
    "destructive",
  ),
  defineTool(
    "auvp_financas_stop_recurrence",
    "Interrompe um lançamento recorrente e apaga os lançamentos dos meses seguintes; se pedido, também o do mês e os anteriores. Confirme com o usuário antes.",
    removeRecurrenceSchema,
    async (client, args) =>
      client.post(`/transaction-recurrences/${args.recurrenceId}/cleanup`, {
        referenceMonth: args.month,
        deletePrevious: args.deletePrevious,
        deleteCurrent: args.deleteCurrent,
        end: args.stop,
      }),
    "destructive",
  ),
  defineTool(
    "auvp_financas_create_transfer",
    "Registra uma transferência entre duas contas do usuário, sem contar como gasto nem renda. Não move dinheiro.",
    createTransferSchema,
    async (client, args) => client.post("/transfers", args),
    "write",
  ),
  defineTool(
    "auvp_financas_delete_transfer",
    "Apaga o registro de uma transferência, nas duas contas.",
    transferIdSchema,
    async (client, args) => client.delete(`/transfers/${args.transferId}`),
    "destructive",
  ),
  defineTool(
    "auvp_financas_mark_transfer",
    "Marca ou desmarca uma transação existente como transferência interna, para sair dos gastos e da renda.",
    markTransferSchema,
    async (client, args) =>
      client.patch(`/transfers/${args.transactionId}/${args.internal ? "mark" : "unmark"}`, {}),
    "destructive",
  ),
  defineTool(
    "auvp_financas_pay_bill",
    "Registra o pagamento de uma fatura de cartão manual. Não move dinheiro.",
    payBillSchema,
    async (client, { billId, ...payment }) => client.post(`/bills/${billId}/pay`, payment),
    "destructive",
  ),
  defineTool(
    "auvp_financas_split_transaction",
    "Divide uma despesa em partes, por exemplo uma conta rachada, ou desfaz a divisão.",
    splitTransactionSchema,
    async (client, args) => {
      const path = `/transactions/${args.transactionId}/split`;
      return args.parts ? client.post(path, { parts: args.parts }) : client.delete(path);
    },
    "destructive",
  ),
  defineTool(
    "auvp_financas_change_installments",
    "Altera ou remove esta parcela e as seguintes.",
    installmentsSchema,
    async (client, { transactionId, action, ...changes }) => {
      const path = `/transactions/${transactionId}/installments`;
      return unwrapData(
        action === "delete" ? await client.delete(path) : await client.patch(path, changes),
      );
    },
    "destructive",
  ),
  defineTool(
    "auvp_financas_create_tag",
    "Cria uma tag.",
    createTagSchema,
    async (client, args) => unwrapData(await client.post("/tags", args)),
    "write",
  ),
  defineTool(
    "auvp_financas_update_tag",
    "Muda o nome ou a cor de uma tag.",
    updateTagSchema,
    async (client, { tagId, ...changes }) =>
      unwrapData(await client.patch(`/tags/${tagId}`, changes)),
    "destructive",
  ),
  defineTool(
    "auvp_financas_delete_tag",
    "Remove uma tag. Confirme com o usuário antes.",
    tagIdSchema,
    async (client, args) => client.delete(`/tags/${args.tagId}`),
    "destructive",
  ),
  defineTool(
    "auvp_financas_update_budget_goals",
    "Substitui os percentuais de meta do orçamento. Envie todos os orçamentos, somando 100.",
    budgetGoalsSchema,
    async (client, args) => client.patch("/budgets/goals", args),
    "destructive",
  ),
];

type TransactionChange = {
  transactionId: number;
  date?: string;
  [field: string]: unknown;
};

async function updateTransactions(
  client: AuvpFinancasClient,
  changes: readonly TransactionChange[],
): Promise<unknown> {
  const byId = new Map(changes.map((change) => [change.transactionId, change]));
  return runBatch([...byId.keys()], (id) => {
    const { transactionId: _id, date, ...fields } = byId.get(id)!;
    return client.patch(`/transactions/${id}`, {
      ...fields,
      ...(date ? { date: toTransactionDate(date) } : {}),
    });
  });
}

/**
 * Grava um item por vez e diz o que aconteceu com cada um. Um 401 só sobe, para
 * renovar a sessão e repetir, enquanto nada foi gravado: depois disso, repetir
 * o lote refaria o que já deu certo.
 */
async function runBatch(
  ids: readonly number[],
  write: (id: number) => Promise<unknown>,
): Promise<{ results: Array<{ id: number; ok: boolean; error?: string }> }> {
  const results: Array<{ id: number; ok: boolean; error?: string }> = [];
  let expired = false;
  for (const id of ids) {
    if (expired) {
      results.push({ id, ok: false, error: "Não tentada: a sessão venceu. Envie de novo." });
      continue;
    }
    try {
      await write(id);
      results.push({ id, ok: true });
    } catch (error) {
      expired = error instanceof AuvpApiError && error.status === 401;
      const nothingWritten = !results.some((result) => result.ok);
      if (ids.length === 1 || (expired && nothingWritten)) throw error;
      results.push({
        id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { results };
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
