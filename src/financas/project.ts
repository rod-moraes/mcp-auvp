/**
 * Recorta as respostas de Finanças para o que um agente usa. A API devolve
 * logos, cores, ids internos e dados repetidos da conta em cada transação.
 */
type Row = Record<string, unknown>;

function row(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.map(row) : [];
}

/** Remove campos vazios para não gastar contexto com null e listas vazias. */
export function compact(value: Row): Row {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, entry]) =>
        entry !== undefined &&
        entry !== null &&
        entry !== "" &&
        !(Array.isArray(entry) && entry.length === 0),
    ),
  );
}

export function toNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function projectAccount(value: unknown): Row {
  const account = row(value);
  const credit = row(account.credit_account_data);
  return compact({
    id: account.id,
    name: account.name,
    type: account.type,
    subtype: account.subtype,
    source: account.source,
    status: account.status,
    balance: toNumber(account.balance),
    currency: account.currency,
    hidden: account.hidden === true ? true : undefined,
    lastSyncedAt: account.last_synced_at,
    cardDebt: toNumber(account.card_debt),
    openBillAmount: toNumber(account.open_bill_amount),
    openBillMonth: account.open_bill_month,
    creditLimit: toNumber(credit.total_limit),
    availableLimit: toNumber(credit.available_limit),
    closingDay: credit.closing_day,
    dueDay: credit.due_day,
  });
}

/** Aceita os dois formatos da API: listagem (camelCase) e fatura (snake_case). */
export function projectTransaction(value: unknown): Row {
  const item = row(value);
  const credit = row(item.transaction_credit_data);
  const installments = toNumber(credit.installments);
  return compact({
    id: item.id,
    date: item.date,
    description: item.display_description ?? item.description,
    amount: toNumber(item.amount),
    type: item.type,
    account: row(item.user_account).name,
    accountId: item.accountId ?? item.user_account_id,
    budget: row(item.budget).name,
    budgetId: item.budgetId ?? item.budget_id,
    category: row(item.category).description,
    categoryId: item.categoryId ?? item.category_id,
    referenceMonth:
      typeof item.reference_month === "string"
        ? item.reference_month.slice(0, 7)
        : undefined,
    tagIds: item.tagIds,
    installment:
      installments && installments > 1
        ? `${toNumber(credit.current_installment) ?? "?"}/${installments}`
        : undefined,
    installmentGroupId: item.installment_group_id,
    cardLastDigits: item.card_last_digits,
    operationType: item.operation_type,
    ignored: item.ignore === true ? true : undefined,
    internalTransfer: item.is_internal_transfer === true ? true : undefined,
    transferPairId: item.transferPairId ?? item.transfer_pair_id,
    recurrenceId: item.recurrenceId ?? item.recurrence_id,
    recurrent: item.is_recurrent === true ? true : undefined,
    split: item.is_split === true ? true : undefined,
    splitParentId: item.split_parent_id,
    observations: item.observations,
  });
}

export function projectTransactionPage(value: unknown): Row {
  const page = row(value);
  return {
    totals: page.totals,
    filtered: page.filtered,
    pagination: page.pagination,
    transactions: rows(page.transactions).map(projectTransaction),
  };
}

export function projectBill(value: unknown): Row {
  const bill = row(value);
  return compact({
    id: bill.id,
    dueDate: bill.due_date,
    closeDate: bill.close_date,
    status: bill.status,
    total: toNumber(bill.total_amount),
    minimumPayment: toNumber(bill.minimum_payment_amount),
    paid: toNumber(bill.paid_amount),
    paidAt: bill.paid_at,
  });
}

export function projectConnection(value: unknown): Row {
  const item = row(value);
  return compact({
    itemId: item.itemId,
    institution: item.institutionName,
    severity: item.severity,
    needsReconnect: item.needsReconnect,
    lastUpdatedAt: item.lastUpdatedAt,
    accountIds: item.accountIds,
    notices: rows(item.notices).map((notice) =>
      compact({ title: notice.title, summary: notice.summary, product: notice.productLabel }),
    ),
    sync: item.sync,
  });
}

export function projectInvestments(value: unknown): Row {
  const data = row(value);
  return {
    ...data,
    by_institution: rows(data.by_institution).map(
      ({ image_url: _image, primary_color: _color, connector_id: _connector, ...entry }) => entry,
    ),
    positions: rows(data.positions).map(({ item_id: _item, ...entry }) => compact(entry)),
  };
}

/** `/budgets/monthly` repete cada transação em até três listas. */
export function projectMonthlyBudget(value: unknown, includeTransactions: boolean): Row {
  const data = row(value);
  const uncategorized = rows(data.uncategorizedTransactions);
  return {
    totals: data.totals,
    budgets: rows(data.resume).map(({ transactions, ...budget }) => ({
      ...budget,
      transactionCount: rows(transactions).length,
      ...(includeTransactions ? { transactions: rows(transactions).map(briefTransaction) } : {}),
    })),
    uncategorizedCount: uncategorized.length,
    ...(includeTransactions
      ? { uncategorizedTransactions: uncategorized.map(briefTransaction) }
      : {}),
  };
}

function briefTransaction(item: Row): Row {
  return compact({
    id: item.id,
    date: item.date,
    description: item.description,
    amount: item.amount,
    type: item.type,
    categoryId: item.categoryId,
  });
}

export function projectBank(value: unknown): Row {
  const bank = row(value);
  return compact({ id: bank.id, name: bank.name, code: bank.code, ispb: bank.ispb });
}

/** Várias rotas embrulham o resultado em `{ status, message, data }`. */
export function unwrapData(value: unknown): unknown {
  const data = row(value);
  return "data" in data && "status" in data ? data.data : value;
}
