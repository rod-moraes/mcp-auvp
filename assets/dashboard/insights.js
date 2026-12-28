// Contas do painel, sem DOM: os testes importam este arquivo direto.
const DAY = 86_400_000;
const known = (value) => typeof value === "number" && Number.isFinite(value);
const isoDay = (value) => String(value ?? "").slice(0, 10);
export const daysBetween = (from, to) =>
  Math.round((Date.parse(`${isoDay(to)}T00:00:00Z`) - Date.parse(`${isoDay(from)}T00:00:00Z`)) / DAY);

/** O ciclo financeiro nem sempre começa no dia 1: usa as datas da AUVP quando existem. */
export function monthCycle(cashflow, month) {
  const found = (cashflow?.months ?? []).find((item) => isoDay(item.reference_month).slice(0, 7) === month);
  if (found?.start_date && found?.end_date) return { start: isoDay(found.start_date), end: isoDay(found.end_date) };
  const [year, number] = month.split("-").map(Number);
  return { start: `${month}-01`, end: new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10) };
}

/** Gasto somado dia a dia, do início do ciclo até `until`. Dias sem gasto vêm vazios da AUVP. */
export function runningTotal(days, cycle, until = cycle.end) {
  const length = Math.max(0, daysBetween(cycle.start, until < cycle.end ? until : cycle.end) + 1);
  const spent = Array(length).fill(0);
  for (const item of days ?? []) {
    const index = daysBetween(cycle.start, item.date);
    if (index >= 0 && index < length) spent[index] += item.total || 0;
  }
  let sum = 0;
  return spent.map((value, index) => ({
    date: new Date(Date.parse(`${cycle.start}T00:00:00Z`) + index * DAY).toISOString().slice(0, 10),
    spent: value,
    total: (sum += value),
  }));
}

/** Saídas fixas do mês: as que já caíram e as que ainda vão cair. */
export function fixedCosts(recurrences) {
  const sum = (state) => (recurrences?.recurrences ?? [])
    .filter((item) => item.type !== "CREDIT" && item.occurrence?.state === state)
    .reduce((total, item) => total + (item.amount || 0), 0);
  return { posted: sum("POSTED"), pending: sum("FORECAST") };
}

/** Quantos meses de gasto o dinheiro à mão cobre, pela média dos meses fechados. */
export function reserveMonths({ accounts, cashflow, investments, networth }, month) {
  const closed = (cashflow?.months ?? []).filter((item) => isoDay(item.reference_month).slice(0, 7) < month && item.expense > 0);
  if (!closed.length || !accounts) return undefined;
  const local = (item) => (item.currency ?? "BRL") === "BRL";
  const add = (items) => items.filter(local).reduce((sum, item) => sum + (item.balance || 0), 0);
  const average = closed.reduce((sum, item) => sum + item.expense, 0) / closed.length;
  const cash = add(accounts.accounts ?? []);
  const selic = add((investments?.positions ?? []).filter((item) => /selic/i.test(item.name)));
  // O mesmo desconto do Patrimônio: esse dinheiro já tem dono.
  const cards = networth?.liabilities && (networth.liabilities.creditCards ?? 0);
  const net = cash + selic - (cards ?? 0);
  return { average, count: closed.length, cash, selic, cards, net, months: net / average, toSix: Math.max(0, average * 6 - net) };
}

/** Gasto que nenhum orçamento contou. */
export const unbudgeted = (budgets, expenses) =>
  known(expenses) ? Math.max(0, Math.round((expenses - spentIn(budgets)) * 100) / 100) : 0;
const spendingOf = (budgets) => (budgets ?? []).filter((item) => item.kind !== "SAVINGS");
const spentIn = (budgets) => spendingOf(budgets).reduce((sum, item) => sum + (item.amountSpent || 0), 0);

/**
 * Quanto ainda dá para gastar por dia até o fim do ciclo: o que resta dos
 * orçamentos, já descontado o gasto sem orçamento, e nunca mais que a sobra da
 * renda. Fora do ciclo não há ritmo.
 */
export function monthPace(budgets, cycle, today, { expenses, remaining, fixed = { posted: 0, pending: 0 } } = {}) {
  const limit = spendingOf(budgets).reduce((sum, item) => sum + (item.amountToSpent || 0), 0);
  if (!limit || today < cycle.start || today > cycle.end) return undefined;
  const outside = unbudgeted(budgets, expenses);
  const spent = spentIn(budgets) + outside;
  const days = daysBetween(cycle.start, cycle.end) + 1;
  const elapsed = daysBetween(cycle.start, today) + 1;
  const daysLeft = days - elapsed + 1;
  const byIncome = known(remaining) && remaining < limit - spent;
  const left = byIncome ? remaining : limit - spent;
  return {
    limit, spent, outside, left, byIncome, daysLeft,
    perDay: Math.max(0, left) / daysLeft,
    elapsedShare: elapsed / days,
    // Recorrência já paga não se repete no mês; a que falta entra inteira. Com
    // poucos dias, qualquer compra grande distorce a projeção.
    projected: elapsed >= 7 ? spent + (Math.max(0, spent - fixed.posted) * (days - elapsed)) / elapsed + fixed.pending : undefined,
  };
}

/** Quanto do dia de hoje ainda resta e quanto cabe em cada um dos próximos. */
export function todayRoom(pace, spentToday) {
  if (!pace || !known(spentToday)) return undefined;
  const share = Math.max(0, pace.left + spentToday) / pace.daysLeft;
  const room = Math.round((share - spentToday) * 100) / 100;
  const next = pace.daysLeft - 1;
  return { room, spentToday, next, perNextDay: next ? Math.max(0, pace.left - Math.max(0, room)) / next : 0 };
}

/** Onde o dinheiro mais foi, juntando compras do mesmo lugar. */
export function topPlaces(items, count = 3) {
  const places = new Map();
  for (const item of items) {
    const name = String(item.description ?? "").trim();
    const place = places.get(name.toLowerCase()) ?? { name, total: 0, count: 0 };
    place.total += Math.abs(item.amount || 0);
    place.count += 1;
    places.set(name.toLowerCase(), place);
  }
  return [...places.values()].sort((a, b) => b.total - a.total).slice(0, count);
}

/** Mesma regra na barra e nos avisos: perto do limite só se estiver à frente do ciclo, com folga de 3 pontos. */
export function budgetLevel(item, pace) {
  if (item.kind === "SAVINGS") return "";
  if (item.amountSpent > item.amountToSpent) return "critical";
  const used = item.amountToSpent > 0 ? item.amountSpent / item.amountToSpent : 0;
  return pace && used >= 0.8 && used > pace.elapsedShare + 0.03 ? "warning" : "";
}

/** O que dá para aportar sem mexer no que os orçamentos ainda preveem gastar. */
export function freeToInvest(remaining, pace) {
  if (!known(remaining)) return undefined;
  const reserved = Math.max(0, pace?.left ?? 0);
  return { remaining, reserved, free: Math.max(0, Math.round((remaining - reserved) * 100) / 100) };
}

const addMonth = (date) => {
  const [year, month, day] = isoDay(date).split("-").map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last))).toISOString().slice(0, 10);
};
/** Faturas, recorrências e vencimentos por data. `sign`: 1 entra, -1 sai. */
export function findUpcoming({ accounts, recurrences, investments }, today, days = 30) {
  const items = [];
  const add = (date, name, note, amount, sign) => {
    const left = daysBetween(today, date);
    if (left >= 0 && left <= days) items.push({ date: isoDay(date), name, note, amount, sign });
  };
  for (const card of accounts?.cards ?? []) {
    const bills = [...(card.bills ?? [])].sort((a, b) => isoDay(b.dueDate).localeCompare(isoDay(a.dueDate)));
    const [bill] = bills;
    if (!bill) continue;
    const settled = bill.status === "PAID" || (bill.total > 0 && bill.paid >= bill.total);
    if (!settled) add(bill.dueDate, `Fatura ${card.name}`, "fechada", bill.total - (bill.paid || 0), -1);
    // A AUVP não informa o vencimento da fatura aberta: repete o dia da última.
    add(addMonth(bill.dueDate), `Fatura ${card.name}`, "aberta, data estimada", card.openBill?.projectedTotal ?? card.openBillAmount, -1);
  }
  for (const item of recurrences?.recurrences ?? []) {
    const state = item.occurrence?.state;
    if (state === "OUT_OF_RANGE" || !item.dayOfMonth) continue;
    const [year, month] = today.split("-").map(Number);
    const inMonth = (offset) => {
      const last = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
      return new Date(Date.UTC(year, month - 1 + offset, Math.min(item.dayOfMonth, last))).toISOString().slice(0, 10);
    };
    const sign = item.type === "CREDIT" ? 1 : -1;
    if (state !== "POSTED") add(inMonth(0), item.description, "recorrência", item.amount, sign);
    add(inMonth(1), item.description, "recorrência", item.amount, sign);
  }
  for (const item of investments?.upcoming_maturities ?? []) add(item.due_date, item.name, "vencimento", item.balance, 1);
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/** Dinheiro em contas, só em reais. Sem a lista de contas, não dá para afirmar nada. */
export function cashOf(accounts) {
  if (!accounts?.accounts) return undefined;
  return accounts.accounts.filter((item) => (item.currency ?? "BRL") === "BRL").reduce((sum, item) => sum + (item.balance || 0), 0);
}

/**
 * O pior momento da conta seguindo a agenda, dia a dia. Vencimento de investimento
 * não entra: ele cai na corretora, não na conta.
 */
export function agendaGap(items, cash) {
  if (!known(cash)) return undefined;
  const days = new Map();
  for (const item of items) {
    if (item.note !== "vencimento") days.set(item.date, (days.get(item.date) ?? 0) + item.sign * (item.amount || 0));
  }
  let left = cash;
  let worst = { date: undefined, missing: 0 };
  for (const date of [...days.keys()].sort()) {
    left += days.get(date);
    if (-left > worst.missing + 0.005) worst = { date, missing: Math.round(-left * 100) / 100 };
  }
  return worst;
}

/** Orçamentos de gasto que passaram do limite, do maior excesso ao menor. */
export const overBudget = (budgets) => (budgets ?? []).filter((item) => item.kind !== "SAVINGS" && item.amountSpent > item.amountToSpent)
  .sort((a, b) => (b.amountSpent - b.amountToSpent) - (a.amountSpent - a.amountToSpent));

const LEVELS = { critical: 0, warning: 1, info: 2 };
const listed = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const inDays = (count) => (count === 0 ? "hoje" : count === 1 ? "amanhã" : `em ${count} dias`);

/** Avisos do mais grave ao menos grave. `money` vem de fora por causa do "Ocultar valores". */
export function findAlerts({ budget, accounts, pace, expenses }, today, money) {
  const alerts = [];
  const add = (level, title, detail, go) => alerts.push({ level, title, detail, go });

  // Conta que não paga a fatura é o mais urgente: vem antes de qualquer orçamento.
  const invoices = { url: "https://financas.auvp.com.br/dashboard/invoices" };
  const cash = cashOf(accounts);
  let left = cash;
  const bills = (accounts?.cards ?? []).flatMap((card) => (card.bills ?? []).map((bill) => ({ ...bill, name: card.name, owed: bill.total - (bill.paid || 0), days: daysBetween(today, bill.dueDate) })))
    .filter((bill) => bill.status !== "PAID" && !(bill.total > 0 && bill.owed <= 0))
    .sort((a, b) => a.days - b.days);
  for (const { name, status, days, owed } of bills) {
    if (status === "OVERDUE") add("critical", `Fatura vencida: ${name}`, money(owed), invoices);
    else if (days >= 0 && days <= 10) {
      const before = left;
      if (known(cash)) left -= owed;
      if (known(cash) && left < 0) {
        add("critical", `Faltam ${money(Math.min(owed, -left))} para a fatura de ${name}`,
          `Vence ${inDays(days)}: ${money(owed)}. ${before === cash ? `Há ${money(cash)} em contas.` : `Pagando a anterior, restam ${money(Math.max(0, before))} em contas.`}`, invoices);
      } else {
        add("warning", `Fatura de ${name} vence ${inDays(days)}`, `${money(owed)}${known(cash) ? ". O saldo em contas cobre." : ""}`, { card: "cards" });
      }
    }
  }
  // Três ou mais estouros viram um aviso só: a lista inteira está em Gastos.
  const over = overBudget(budget?.budgets);
  const together = over.length >= 3;
  if (together) {
    add("critical", `${over.length} orçamentos passaram do limite`,
      `${listed.format(over.map((item) => item.name))}: ${money(over.reduce((sum, item) => sum + item.amountSpent - item.amountToSpent, 0))} no total`, { card: "budget" });
  }
  for (const item of budget?.budgets ?? []) {
    if (item.kind === "SAVINGS" || (together && over.includes(item))) continue;
    const go = { filter: { budget: item.name } };
    const state = budgetLevel(item, pace);
    if (state === "critical") {
      add("critical", `${item.name} passou do orçamento`, `${money(item.amountSpent - item.amountToSpent)} acima do limite`, go);
    } else if (state === "warning") {
      add("warning", `${item.name} está perto do limite`, `Restam ${money(item.amountToSpent - item.amountSpent)}`, go);
    }
  }
  for (const item of [...(accounts?.accounts ?? []), ...(accounts?.cards ?? [])]) {
    const days = item.lastSyncedAt ? daysBetween(item.lastSyncedAt, today) : 0;
    if (days > 3) add("warning", `${item.name} sem atualizar há ${days} dias`, "Confira a conexão em Finanças", { url: "https://financas.auvp.com.br/dashboard/general-accounts" });
  }
  if (budget?.uncategorizedCount > 0) {
    const value = unbudgeted(budget.budgets, expenses);
    const count = `${budget.uncategorizedCount} ${budget.uncategorizedCount === 1 ? "transação" : "transações"}`;
    // Acima de 5% dos gastos, os limites do mês já não dizem a verdade.
    add(value > expenses * 0.05 ? "warning" : "info", value ? `${money(value)} sem orçamento` : `${count} sem orçamento`,
      value ? `${count} para classificar na AUVP` : "Classifique na AUVP para o limite ficar certo", { filter: { budget: NO_BUDGET } });
  }
  return alerts.sort((a, b) => LEVELS[a.level] - LEVELS[b.level]);
}
export const NO_BUDGET = "\u0000sem";

/**
 * Divide um aporte entre as classes que estão abaixo do alvo, na proporção do
 * que falta em cada uma. Nunca sugere vender.
 */
export function splitContribution(amount, classes) {
  const goals = classes.reduce((sum, item) => sum + item.target, 0);
  const now = classes.reduce((sum, item) => sum + item.current, 0);
  if (!goals) return [];
  const after = now + amount;
  const gaps = classes.map((item) => Math.max(0, (item.target / goals) * after - item.current));
  const missing = gaps.reduce((sum, gap) => sum + gap, 0);
  const cents = gaps.map((gap) => (missing ? Math.floor((Math.round(amount * 100) * gap) / missing) : 0));
  // Os centavos do arredondamento vão para quem mais precisa.
  const rest = Math.round(amount * 100) - cents.reduce((sum, value) => sum + value, 0);
  if (missing) cents[gaps.indexOf(Math.max(...gaps))] += rest;
  return classes.map((item, index) => ({
    ...item,
    add: cents[index] / 100,
    /** Falta para o alvo na carteira de hoje; negativo quando já passou. */
    missing: (item.target / goals) * now - item.current,
    target: (item.target / goals) * 100,
    nowShare: now ? (item.current / now) * 100 : 0,
    afterShare: after ? ((item.current + cents[index] / 100) / after) * 100 : 0,
  }));
}

/** "1.234,56", "1234,56" e "1234.56" viram 1234.56. */
export function parseMoney(text) {
  const clean = String(text).replace(/[^\d.,]/g, "");
  const normal = clean.includes(",") ? clean.replaceAll(".", "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(clean) ? clean.replaceAll(".", "") : clean;
  const value = Number.parseFloat(normal);
  return known(value) ? value : 0;
}

/** Aporte sai da conta mas não é gasto: `savings` tem os nomes dos orçamentos de poupança. */
export const isExpense = (item, savings) =>
  !item.ignored && !savings?.has(item.budget) && !item.internalTransfer && (item.type ? item.type === "DEBIT" : item.amount < 0);
export const isIncome = (item) =>
  !item.ignored && !item.internalTransfer && (item.type ? item.type === "CREDIT" : item.amount > 0);

export function filterTransactions(items, { text = "", budget = "", account = "", date = "", kind = "" }, savings) {
  const wanted = text.trim().toLowerCase();
  return items.filter((item) =>
    (!wanted || String(item.description).toLowerCase().includes(wanted)) &&
    (!budget || (budget === NO_BUDGET ? !item.budget && isExpense(item) : item.budget === budget)) &&
    (!account || item.account === account) &&
    (!date || isoDay(item.date) === date) &&
    (!kind || (kind === "out" ? isExpense(item, savings) : isIncome(item))));
}

/** CSV para planilha em português: `;`, vírgula decimal e BOM. */
function csv(header, rows) {
  const cell = (value) => {
    if (known(value)) return value.toFixed(2).replace(".", ",");
    let text = String(value ?? "");
    // Nome e descrição vêm de fora: não podem virar fórmula na planilha.
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return `\uFEFF${[header.join(";"), ...rows.map((row) => row.map(cell).join(";"))].join("\r\n")}\r\n`;
}
export const toCsv = (items) => csv(["Data", "Descrição", "Valor", "Orçamento", "Conta", "Parcela", "Situação"], items.map((item) => [
  isoDay(item.date), item.description, item.amount, item.budget, item.account, item.installment,
  item.internalTransfer ? "Transferência interna" : item.ignored ? "Ignorada" : "",
]));
export const positionsCsv = (items) => csv(
  ["Ativo", "Nome", "Tipo", "Instituição", "Saldo", "Quantidade", "Rendimento", "Vencimento", "Selo AUVP", "Dividend yield", "P/L", "P/VP"],
  items.map((item) => [
    item.code, item.name, item.type, item.institution, item.balance, item.quantity, item.gain, isoDay(item.due_date), item.market?.seal,
    ...["dividend_yield", "p_l", "p_vp"].map((key) => { const value = Number.parseFloat(item.market?.[key]); return known(value) ? value : ""; }),
  ]));
