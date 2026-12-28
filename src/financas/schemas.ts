import { z } from "zod";

export const idSchema = z
  .union([z.number().int().positive(), z.string().regex(/^\d+$/)])
  .transform((value) => Number(value));
const nullableId = idSchema.nullable();
const month = z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM.");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
const transactionType = z.enum(["DEBIT", "CREDIT"]);

/** Datas entram em ISO; cada rota de Finanças quer um formato diferente. */
export function toBrDate(value: string): string {
  const [year, monthPart, day] = value.split("-");
  return `${day}/${monthPart}/${year}`;
}

export function toBrMonth(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const [year, monthPart] = value.split("-");
  return `${monthPart}-${year}`;
}

export function toTransactionDate(value: string): string {
  const [date, time = "12:00"] = value.split("T");
  const [year, monthPart, day] = date.split("-");
  return `${day}-${monthPart}-${year} ${time.slice(0, 5)}`;
}

export const emptySchema = z.object({}).strict();
export const accountIdSchema = z.object({ accountId: idSchema }).strict();
export const transactionIdSchema = z.object({ transactionId: idSchema }).strict();
export const tagIdSchema = z.object({ tagId: idSchema }).strict();
export const monthSchema = z
  .object({ month: month.optional().describe("YYYY-MM; padrão: mês atual") })
  .strict();

export const dashboardSchema = z
  .object({
    view: z
      .enum(["summary", "net_worth", "daily_expenses", "overview"])
      .default("summary")
      .describe(
        "summary: renda, gastos, aportes e saldo; net_worth: patrimônio de agora; daily_expenses: gastos por dia; overview: painel inicial",
      ),
    month: month.optional().describe("YYYY-MM; ignorado em net_worth"),
  })
  .strict();

export const cashflowSchema = z
  .object({ from: isoDate, to: isoDate })
  .strict();

export const monthlyBudgetSchema = z
  .object({
    month,
    includeTransactions: z.boolean().default(false),
  })
  .strict();

export const listAccountsSchema = z
  .object({ includeHidden: z.boolean().default(false) })
  .strict();

export const referenceSchema = z
  .object({
    kinds: z
      .array(z.enum(["categories", "tags", "budgets", "cards"]))
      .min(1)
      .describe("cards: finais de cartão e tipos de operação aceitos nos filtros"),
  })
  .strict();

export const banksSchema = z
  .object({ query: z.string().min(2).describe("Nome ou código do banco") })
  .strict();

export const listTransactionsSchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    referenceMonth: month
      .optional()
      .describe("Mês do ciclo financeiro; no cartão, o do vencimento da fatura"),
    description: z.string().min(1).optional(),
    type: transactionType.optional(),
    accountIds: z.array(idSchema).min(1).optional(),
    categoryIds: z.array(idSchema).min(1).optional(),
    budgetIds: z.array(idSchema).min(1).optional(),
    tagIds: z.array(idSchema).min(1).optional(),
    minAmount: z.number().optional(),
    maxAmount: z.number().optional(),
    cardLastDigits: z.string().regex(/^\d{4}$/).optional(),
    operationTypes: z.array(z.string().min(1)).min(1).optional(),
    isRecurrent: z.boolean().optional(),
    ignore: z.boolean().optional().describe("true: só as ocultas"),
    includeInternalTransfers: z
      .boolean()
      .optional()
      .describe("true: a API devolve SÓ transferências internas"),
    sortBy: z.enum(["date", "amount"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
    page: z.number().int().positive().default(1),
    limit: z.number().int().positive().max(200).default(50),
  })
  .strict();

export const billTransactionsSchema = z
  .object({
    billId: z.string().min(1).optional().describe("Fatura fechada, de list_bills"),
    openBillAccountId: idSchema.optional().describe("Conta do cartão, para a fatura aberta"),
  })
  .strict()
  .refine((value) => Boolean(value.billId) !== Boolean(value.openBillAccountId), {
    message: "Informe billId ou openBillAccountId, um dos dois.",
  });

export const createAccountSchema = z
  .object({
    name: z.string().min(1),
    type: z.enum(["BANK", "CREDIT"]),
    subtype: z
      .enum(["CHECKING_ACCOUNT", "SAVINGS_ACCOUNT", "CREDIT_CARD"])
      .describe("CREDIT exige CREDIT_CARD"),
    number: z.string().min(1),
    balance: z.number(),
    bankCode: z.number().int().optional(),
    cardBrand: z.string().min(1).optional().describe("Bandeira, para CREDIT"),
    creditLimit: z.number().nonnegative().optional().describe("Obrigatório em CREDIT"),
    closingDay: z.number().int().min(1).max(31).optional().describe("Obrigatório em CREDIT"),
    dueDay: z.number().int().min(1).max(31).optional().describe("Obrigatório em CREDIT"),
    openBillAmount: z.number().nonnegative().optional().describe("Fatura aberta, em CREDIT"),
  })
  .strict()
  .refine((value) => (value.type === "CREDIT") === (value.subtype === "CREDIT_CARD"), {
    message: "Contas CREDIT usam subtype CREDIT_CARD; contas BANK, os demais.",
  })
  .refine(
    (value) =>
      value.type === "BANK" ||
      (value.creditLimit !== undefined &&
        value.closingDay !== undefined &&
        value.dueDay !== undefined),
    { message: "Cartão manual exige creditLimit, closingDay e dueDay." },
  );

export const updateAccountSchema = z
  .object({
    accountId: idSchema,
    changes: z
      .record(z.string(), z.unknown())
      .refine((value) => Object.keys(value).length > 0, "Informe ao menos um campo.")
      .describe("Campos como name e balance"),
  })
  .strict();

const editable = {
  description: z.string().min(1).optional().describe("Só para transação manual"),
  displayDescription: z
    .string()
    .nullable()
    .optional()
    .describe("Renomeia uma transação importada sem perder o texto do banco"),
  amount: z.number().optional(),
  date: isoDate.optional(),
  categoryId: nullableId.optional(),
  budgetId: nullableId.optional().describe("Não aceito em entradas (CREDIT)"),
  tagIds: z.array(idSchema).optional().describe("Substitui todas as tags"),
  referenceMonth: month.optional(),
  observations: z.string().max(150).optional(),
  ignore: z.boolean().optional().describe("Oculta dos cálculos"),
};

export const createTransactionSchema = z
  .object({
    description: z.string().min(1),
    amount: z.number().describe("Total; em parcelas, a API divide"),
    type: transactionType.describe("DEBIT: saída; CREDIT: entrada"),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "Use YYYY-MM-DD ou YYYY-MM-DDTHH:mm."),
    accountId: idSchema.optional(),
    categoryId: idSchema.optional(),
    budgetId: idSchema.optional().describe("Só para DEBIT"),
    tagIds: z.array(idSchema).default([]),
    referenceMonth: month.optional().describe("Padrão: derivado do ciclo"),
    installments: z.number().int().min(2).max(99).optional().describe("Só no cartão"),
    observations: z.string().max(150).optional(),
    ignore: z.boolean().default(false),
  })
  .strict();

const changesPresent = (value: Record<string, unknown>): boolean =>
  Object.keys(value).some((key) => key !== "transactionId" && value[key] !== undefined);

export const updateTransactionsSchema = z
  .object({
    transactions: z
      .array(
        z
          .object({ transactionId: idSchema, ...editable })
          .strict()
          .refine(changesPresent, "Informe ao menos um campo para alterar."),
      )
      .min(1)
      .max(100)
      .refine(
        (items) => new Set(items.map((item) => item.transactionId)).size === items.length,
        "Cada transação só pode aparecer uma vez.",
      ),
  })
  .strict();

export const deleteTransactionsSchema = z
  .object({ transactionIds: z.array(idSchema).min(1).max(100) })
  .strict();

export const splitTransactionSchema = z
  .object({
    transactionId: idSchema,
    parts: z
      .array(
        z
          .object({
            amount: z.number().positive(),
            description: z.string().min(1),
            ignore: z.boolean().default(false).describe("true: parte que não é sua"),
          })
          .strict(),
      )
      .min(2)
      .optional()
      .describe("A soma deve fechar com o valor original; omita para desfazer a divisão"),
  })
  .strict();

export const installmentsSchema = z
  .object({
    transactionId: idSchema.describe("Primeira parcela afetada"),
    action: z.enum(["update", "delete"]),
    description: z.string().min(1).optional(),
    categoryId: nullableId.optional(),
    budgetId: nullableId.optional(),
    tagIds: z.array(idSchema).optional(),
    observations: z.string().max(150).optional(),
    ignore: z.boolean().optional(),
  })
  .strict();

const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use #RRGGBB.");
export const createTagSchema = z.object({ name: z.string().min(1), color }).strict();
export const updateTagSchema = z
  .object({ tagId: idSchema, name: z.string().min(1).optional(), color: color.optional() })
  .strict()
  .refine((value) => value.name || value.color, "Informe name ou color.");

export const budgetGoalsSchema = z
  .object({
    goals: z
      .array(z.object({ budgetId: idSchema, value: z.number().min(0).max(100) }).strict())
      .min(1)
      .refine(
        (goals) => new Set(goals.map((goal) => goal.budgetId)).size === goals.length,
        "Cada orçamento só pode aparecer uma vez.",
      )
      .refine(
        (goals) => Math.abs(goals.reduce((sum, goal) => sum + goal.value, 0) - 100) < 0.01,
        "Os percentuais precisam somar 100.",
      ),
  })
  .strict();

const recurrenceFields = {
  description: z.string().min(1).max(256),
  type: transactionType,
  amount: z.number().positive().describe("Sempre positivo"),
  dayOfMonth: z.number().int().min(1).max(31),
  budgetId: nullableId.optional().describe("Obrigatório em DEBIT"),
  accountId: nullableId.optional(),
  tagId: nullableId.optional(),
  observations: z.string().max(150).optional(),
  startsOn: month.describe("Primeiro mês, YYYY-MM"),
};
export const createRecurrenceSchema = z
  .object({ ...recurrenceFields, endsOn: month.optional().describe("Último mês; omita se não acaba") })
  .strict()
  .refine((value) => value.type === "CREDIT" || value.budgetId != null, "Em DEBIT, informe budgetId.")
  .refine((value) => !value.endsOn || value.endsOn >= value.startsOn, "endsOn não pode vir antes de startsOn.");
export const updateRecurrenceSchema = z
  .object({
    recurrenceId: idSchema,
    changes: z
      .object({ ...recurrenceFields, endsOn: month.nullable().describe("null: não acaba") })
      .partial()
      .strict()
      .refine((value) => Object.keys(value).length > 0, "Informe ao menos um campo."),
  })
  .strict();
export const removeRecurrenceSchema = z
  .object({
    recurrenceId: idSchema,
    month: month.describe("Mês de referência da ação"),
    stop: z.boolean().default(true).describe("Encerra e apaga os lançamentos dos meses seguintes"),
    deleteCurrent: z.boolean().default(false).describe("Apaga o lançamento deste mês"),
    deletePrevious: z.boolean().default(false).describe("Apaga os lançamentos dos meses anteriores"),
  })
  .strict()
  .refine((value) => value.stop || value.deleteCurrent || value.deletePrevious, "Escolha ao menos uma ação.");

const transferFields = {
  fromAccountId: idSchema,
  toAccountId: idSchema,
  amount: z.number().positive(),
  date: isoDate,
  description: z.string().optional(),
  observations: z.string().max(150).optional(),
};
export const createTransferSchema = z
  .object(transferFields)
  .strict()
  .refine((value) => value.fromAccountId !== value.toAccountId, "Escolha contas diferentes.");
export const transferIdSchema = z
  .object({ transferId: idSchema.describe("pairId devolvido ao criar ou transferPairId da transação") })
  .strict();
export const markTransferSchema = z
  .object({ transactionId: idSchema, internal: z.boolean() })
  .strict();
export const payBillSchema = z
  .object({
    billId: z.string().regex(/^[\w-]+$/),
    fromAccountId: idSchema,
    amount: z.number().positive(),
    date: isoDate,
  })
  .strict();
