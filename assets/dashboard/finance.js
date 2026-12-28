/** Widgets de dinheiro: mês, contas e investimentos. */
import { load, recall } from "./api.js";
import {
  NO_BUDGET, agendaGap, budgetLevel, cashOf, daysBetween, filterTransactions, findAlerts, findUpcoming, fixedCosts, freeToInvest, isExpense, isIncome, monthCycle, monthPace, overBudget, parseMoney, positionsCsv, reserveMonths,
  runningTotal, splitContribution, toCsv, todayRoom, topPlaces, unbudgeted,
} from "./insights.js";
import { assetUrl } from "./links.js";
import { NO_FILTER, actions, isNow, page, shift, state, todayIso } from "./state.js";
import {
  aligned, announce, asTable, away, byKeyboard, capital, chart, day, decimal, download, empty, fullDay, h, icon, keepFocus, known, legend, link, list, listOf, main, money, monthName, narrow, nextSort,
  percent, s, sized, sorted, sum, table, total,
} from "./ui.js";

const PORTFOLIO_TYPES = {
  acoes_nacionais: "Ações nacionais",
  acoes_internacionais: "Ações internacionais",
  fundos_imobiliarios: "Fundos imobiliários",
  reits: "REITs",
  criptomoedas: "Criptomoedas",
  rendafixa: "Renda fixa",
  rendafixa_internacional: "Renda fixa internacional",
};
const PROFILE_CLASSES = {
  acoes: "Ações",
  fiis_reits: "FIIs e REITs",
  renda_fixa: "Renda fixa",
  reserva_valor: "Reserva de valor",
  criptomoedas: "Criptomoedas",
  etfs: "ETFs",
  fundos: "Fundos",
  outros: "Outros",
};

const SEALS = ["Azulim", "Viável", "Requer atenção", "Bomba"];
const LIVE_TYPES = { "atualizacao-de-mercado": "Atualização de mercado" };

export const shortMonth = (month) => monthName(month, "long").split(" ")[0];
export function change(current, previous, upIsGood, sameDay, neutral) {
  if (!known(current) || !known(previous) || !previous) return undefined;
  const delta = ((current - previous) / Math.abs(previous)) * 100;
  const against = `${shortMonth(shift(state.month, -1))}${sameDay ? " no mesmo dia" : ""}`;
  if (Math.abs(delta) < 0.05) return `igual a ${against}`;
  return h("span", { class: delta > 0 === upIsGood ? !neutral && "good" : "bad" }, `${percent(Math.abs(delta))} ${delta > 0 ? "acima" : "abaixo"} de ${against}`);
}

/** Gasto deste ciclo e do anterior, os dois até o mesmo dia do ciclo. */
export function sameDay(daily, cashflow, cycle) {
  if (!daily?.previous?.length) return undefined;
  const now = runningTotal(daily.days, cycle, todayIso());
  const then = runningTotal(daily.previous, monthCycle(cashflow, shift(state.month, -1)));
  if (!now.length || !then.length) return undefined;
  return { now: now.at(-1).total, then: then[Math.min(now.length, then.length) - 1].total };
}

export const paceOf = ({ budget, cashflow, summary, recurrences }, month = state.month) =>
  monthPace(budget?.budgets, monthCycle(cashflow, month), todayIso(), { expenses: summary?.current?.expenses, remaining: summary?.current?.remaining, fixed: fixedCosts(recurrences) });

/** O que responde "como estou?" vem primeiro e grande; o resto explica. */
export const verdict = (main, detail) => h("div", { class: "pace" }, h("p", { class: "verdict" }, main), detail && h("p", {}, detail));
export function renderPace(data, short) {
  const node = pacePhrase(data);
  // Em Gastos o resto da frase já está nos cartões ao lado.
  if (short) node?.querySelector(".verdict ~ p")?.remove();
  return node;
}
export function pacePhrase(data) {
  const { summary: { current }, budget, cashflow, daily } = data;
  const cycle = monthCycle(cashflow, state.month);
  const over = current.expenses - current.income;
  const today = todayIso();
  const worst = overBudget(budget?.budgets).slice(0, 2);
  const outside = budget ? unbudgeted(budget.budgets, current.expenses) : 0;
  const why = [
    worst.length > 0 && `O que mais passou do orçamento: ${listOf.format(worst.map((item) => `${item.name} (${money(item.amountSpent - item.amountToSpent)})`))}.`,
    outside > current.expenses * 0.05 && `${worst.length ? "Outros " : ""}${money(outside)} estão sem orçamento.`,
  ].filter(Boolean).join(" ");
  if (today > cycle.end) {
    const name = capital(shortMonth(state.month));
    return verdict(over > 0 ? [`${name} fechou `, h("strong", {}, `${money(over)} no vermelho`), "."] : [`${name} fechou `, h("strong", {}, "dentro da renda"), "."], why);
  }
  if (over > 0) {
    return verdict(["Os gastos já passaram ", h("strong", {}, money(over)), " do que entrou até agora."], why || `O mês vai até ${day(cycle.end)}.`);
  }
  const pace = paceOf(data);
  if (!pace) return undefined;
  const until = day(cycle.end);
  const ending = pace.projected !== undefined && `No ritmo atual, o mês fecha em ${money(pace.projected)}, ${pace.byIncome ? `${pace.projected <= pace.limit ? "dentro" : "acima"} da renda` : `${pace.projected <= pace.limit ? "abaixo" : "acima"} dos ${money(pace.limit)} orçados`}.`;
  if (pace.left <= 0) return verdict(["Os gastos passaram ", h("strong", {}, money(-pace.left)), " do previsto."], [why || `O mês vai até ${until}.`, ending].filter(Boolean).join(" "));
  const room = todayRoom(pace, daily && total((daily.days ?? []).filter((item) => String(item.date).slice(0, 10) === today), (item) => item.total));
  const limit = pace.byIncome ? ", sem passar da renda" : "";
  if (!room) return verdict(["Você ainda pode gastar ", h("strong", {}, `${money(pace.perDay)} por dia`), ` até ${until}${limit}.`], ending);
  const spent = room.spentToday > 0 && `Já saíram ${money(room.spentToday)} hoje.`;
  const next = room.next > 0 && `De amanhã até ${until}, ${money(room.perNextDay)} por dia${limit}.`;
  return verdict(room.room > 0
    ? ["Hoje ainda cabem ", h("strong", {}, money(room.room)), "."]
    : room.next > 0 ? ["O que cabia hoje já foi. Amanhã cabem ", h("strong", {}, money(room.perNextDay)), "."] : ["O que cabia hoje já foi."],
    [spent, next, ending].filter(Boolean).join(" "));
}

/** Para onde foi a renda: gastos, investido e sobra na mesma barra. */
export function renderMonth(data) {
  const { summary: { current, previous }, cashflow, daily } = data;
  const { income = 0, expenses = 0, invested = 0 } = current;
  const left = income - expenses - invested;
  const whole = Math.max(income, expenses + invested, 1);
  const share = (value) => (income > 0 ? `${percent((value / income) * 100)} da renda` : undefined);
  const cycle = monthCycle(cashflow, state.month);
  // Mês em andamento não se compara com um mês inteiro: só até o mesmo dia.
  const open = todayIso() <= cycle.end;
  const before = open ? sameDay(daily, cashflow, cycle) : { now: expenses, then: previous.expenses };
  // Gastar mais que a renda é estouro; investir além dela usa dinheiro guardado.
  const over = Math.max(0, expenses - income);
  const rest = over > 0
    ? { key: "over", name: "Faltou", value: over, note: `os gastos foram ${percent((expenses / Math.max(income, 1)) * 100)} da renda` }
    : left < 0
      ? { key: "none", name: "Além da renda", value: -left, note: "investido com dinheiro guardado" }
      : { key: "left", name: "Sobra", value: left, note: share(left) };
  const bar = [["spent", expenses - over], ["over", over], ["invested", invested], ["left", Math.max(0, left)]];
  const parts = [
    { key: "spent", name: "Gastos", value: expenses, note: (before && change(before.now, before.then, false, open, over > 0)) ?? share(expenses) },
    { key: "invested", name: "Investido", value: invested, note: invested > 0 ? share(invested) : "nada neste mês" },
    rest,
  ];
  return [
    renderPace(data),
    h("div", { class: "flow", "aria-hidden": "true" }, bar.map(([key, value]) =>
      value > 0 && sized(h("div", { class: key }), "flexGrow", value / whole))),
    h("dl", { class: "flow-key" },
      h("div", {}, h("dt", {}, "Renda"), h("dd", {}, money(income), h("small", {}, (!open && change(income, previous.income, true)) || (open ? "até agora" : "no mês")))),
      parts.map(({ key, name, value, note }) =>
        h("div", {}, h("dt", {}, h("i", { class: key }), name), h("dd", {}, money(value), h("small", {}, note ?? ""))))),
  ].filter(Boolean);
}

const IN_FINANCAS = {
  transactions: "https://financas.auvp.com.br/dashboard/transactions",
  cards: "https://financas.auvp.com.br/dashboard/invoices",
  budget: "https://financas.auvp.com.br/dashboard/budget",
};
export function renderAlerts(data) {
  const { budget, accounts, summary, missing } = data;
  // Num mês fechado, fatura e conexão de hoje não vêm ao caso.
  const now = isNow();
  const alerts = findAlerts({ budget, accounts: now ? accounts : undefined, pace: budget && paceOf(data), expenses: summary?.current?.expenses }, todayIso(), money);
  const names = { budget: "orçamento", accounts: "contas e faturas" };
  const unchecked = missing.map((name) => names[name]).filter(Boolean);
  const item = ({ level, title, detail, go }) => {
    // Sem o widget de destino em nenhuma aba, o aviso leva à tela de Finanças.
    const widget = go && (go.filter ? "transactions" : go.card);
    const url = go && (go.url ?? (actions.whereIs(widget) ? undefined : IN_FINANCAS[widget]));
    const inside = [icon(level), h("span", {}, h("strong", {}, title), h("small", {}, detail)), go && icon(url ? "out" : "right")].filter(Boolean);
    return h("li", { class: level }, url
      ? away(url, inside)
      : go
      ? h("button", { type: "button", onclick: () => (go.filter ? actions.explore(go.filter) : actions.goToWidget(go.card)) }, inside)
      : h("div", {}, inside));
  };
  // Um aviso só não merece ficar escondido.
  const cut = alerts.length > 6 ? 5 : alerts.length;
  const [first, rest] = [alerts.slice(0, cut), alerts.slice(cut)];
  return [
    alerts.length > 0 && h("ul", { class: "alerts", role: "list" }, first.map(item)),
    rest.length > 0 && h("details", {}, h("summary", {}, `Mais ${rest.length} avisos`), h("ul", { class: "alerts", role: "list" }, rest.map(item))),
    !alerts.length && !unchecked.length && h("p", { class: "calm" }, icon("check"), now ? "Nenhum orçamento estourado nem fatura vencendo." : "Nenhum orçamento estourou."),
    unchecked.length > 0 && h("p", { class: "muted" }, `Não deu para verificar: ${unchecked.join(", ")}.`),
  ].filter(Boolean);
}

export function renderNetWorth({ accounts, networth: { netWorth, assets = {}, liabilities = {}, dataAsOf = {} } }) {
  const parts = [
    ["Investimentos", assets.investments], ["Contas", assets.accounts], ["Reservas", assets.reserves],
    ["Aplicação automática", assets.automaticallyInvested], ["Crédito em cartão", assets.cardCredits],
    ["Cartões", -liabilities.creditCards], ["Empréstimos", -liabilities.loans],
    ["Financiamentos", -liabilities.financings], ["Cheque especial", -liabilities.overdraft],
  ].filter(([, value]) => value);
  const [oldest, newest] = [fullDay(dataAsOf.oldest), fullDay(dataAsOf.newest)];
  const own = [
    ...(accounts?.accounts ?? []).map((item) => ({ name: item.name, value: money(item.balance, item.currency) })),
    ...(accounts?.cards ?? []).map((item) => ({ name: item.name, value: money(-(item.cardDebt ?? item.openBillAmount), item.currency) })),
  ];
  return [
    h("p", { class: "figure" }, money(netWorth)),
    list(parts.map(([name, value]) => ({ name, value: money(value) }))),
    own.length > 0 && h("details", {}, h("summary", {}, "Ver contas e cartões"), list(own)),
    dataAsOf.oldest && h("p", { class: "muted" }, `Dados de ${newest}${oldest === newest ? "." : `; o mais antigo é de ${oldest}.`}`),
  ].filter(Boolean);
}

/** Classes com alvo: o Diagrama do Cerrado, se preenchido; senão, a sugestão do perfil. */
export function targetClasses({ portfolio, profile, investments }) {
  const goals = (portfolio?.classes ?? []).filter((item) => item.goalPercent > 0);
  if (portfolio?.assets?.length && goals.length) {
    const inside = (type) => portfolio.assets.filter((item) => item.type === type).map((item) => ({ name: item.name, value: item.value || 0, grade: item.strength ?? null }));
    return {
      source: "a meta do seu Diagrama do Cerrado", byProfile: false, etfs: 0,
      outside: total(portfolio.classes.filter((item) => !(item.goalPercent > 0)), (item) => item.value),
      classes: goals.map((item) => ({ key: item.type, name: PORTFOLIO_TYPES[item.type] ?? item.type, target: item.goalPercent, current: item.value || 0, assets: inside(item.type) })),
    };
  }
  const targets = (profile?.allocation ?? []).filter((item) => item.percentage > 0);
  if (!targets.length || !investments) return undefined;
  const real = new Map();
  const assets = new Map();
  for (const item of investments.positions ?? []) {
    if ((item.currency ?? "BRL") !== "BRL") continue;
    const own = className(item);
    const key = own === "etfs" && state.etfAsStock ? "acoes" : own;
    real.set(key, (real.get(key) ?? 0) + (item.balance || 0));
    assets.set(key, [...(assets.get(key) ?? []), { name: item.market ? item.code : item.name, value: item.balance || 0 }]);
  }
  const inside = new Set(targets.map((item) => item.class));
  return {
    byProfile: true,
    source: `a sugestão do perfil ${profile.investorProfile ?? "de investidor"}`,
    outside: [...real].reduce((sum, [key, value]) => sum + (inside.has(key) ? 0 : value), 0),
    etfs: (investments.positions ?? []).filter((item) => className(item) === "etfs").length,
    classes: targets.map((item) => ({ key: item.class, name: PROFILE_CLASSES[item.class] ?? item.class, target: item.percentage, current: real.get(item.class) ?? 0, assets: assets.get(item.class) ?? [] })),
  };
}

export const renderContribution = (data) => contribution(data, false);
/** Na visão geral, só a resposta; a conta inteira fica em Investimentos. */
export const renderContributionBrief = (data) => contribution(data, true);
// O alvo de toda classe cai no mesmo ponto da trilha, em 80%: o que passa dele aparece.
export const planAt = (share, item) => `${Math.min(100, (share / item.target) * 80)}%`;
/** Sobre o que são os percentuais: sem isso, 56% aqui contradiz 44% no topo. */
export function planBase({ byProfile, classes, outside, etfs }) {
  const base = money(total(classes, (item) => item.current));
  if (!byProfile) return `Sobre ${base} do Diagrama${outside > 0 ? ", só classes com meta" : ""}`;
  return `Sobre ${base}${outside > 0 ? `, sem ${etfs && !state.etfAsStock ? "ETFs e fundos" : "fundos e outros"}` : ""}`;
}
/** Classes abertas: digitar o valor redesenha a lista e não pode fechá-las. */
export const openClasses = new Set();
/** O que a pessoa já tem na classe, em ordem alfabética para não parecer indicação. */
export function insideOf({ key, name, assets, add }) {
  const graded = assets.some((item) => item.grade !== undefined);
  // No Diagrama, só ativo com nota acima de zero recebe aporte.
  const none = graded && add > 0 && !assets.some((item) => item.grade > 0);
  if (!assets.length) return h("small", { class: "inside" }, "nenhum ativo nesta classe");
  return h("details", { class: "inside", open: openClasses.has(key), "data-class": key },
    h("summary", { "aria-label": `${name}: ver ativos` }, `${money(total(assets, (item) => item.value))} em ${assets.length} ${assets.length === 1 ? "ativo" : "ativos"}${none ? ", nenhum com nota acima de zero" : ""}`),
    list([...assets].sort((x, y) => String(x.name).localeCompare(String(y.name), "pt-BR"))
      .map((item) => ({ name: item.name, note: graded && (known(item.grade) ? `nota ${item.grade}` : "sem nota"), value: money(item.value) }))));
}
/** Uma classe da carteira: hoje, com o aporte e o alvo. Sem aporte (`idle`), só o que falta. */
export function planLine(item, idle, brief) {
  const gap = item.missing > 0 ? `faltam ${money(item.missing)}` : `${item.add > 0 ? "hoje, " : ""}${money(-item.missing)} acima`;
  const [now, after] = [percent(item.nowShare), percent(item.afterShare)];
  return h("li", {},
    h("span", { class: "name" }, item.name),
    h("span", { class: `num${item.add > 0 ? "" : " none"}` }, idle ? gap : item.add > 0 ? `+${money(item.add)}` : "sem aporte"),
    h("div", { class: "track", "aria-hidden": "true" },
      // Um aporte pequeno perto da classe ainda precisa aparecer.
      !idle && item.afterShare > item.nowShare && sized(h("div", { class: "after" }), "width", `max(${planAt(item.afterShare, item)}, calc(${planAt(item.nowShare, item)} + 8px))`),
      item.nowShare > 0 && sized(h("div", { class: "now" }), "width", planAt(item.nowShare, item)),
      h("div", { class: "goal" })),
    h("small", {}, `${item.add > 0 && now !== after ? `de ${now} a ${after}` : `${now} hoje`}, alvo ${percent(item.target)}`),
    !brief && insideOf(item),
    !idle && h("small", { class: "num" }, gap));
}
export function contribution(data, brief) {
  const { missing, summary, budget, investments } = data;
  if (!targetClasses(data)) {
    return missing.length
      ? empty("Não deu para ler sua carteira ou seu perfil agora. Use Atualizar para tentar de novo.")
      : empty("Falta um alvo para comparar. Responda ao perfil de investidor na AUVP ou preencha o Diagrama do Cerrado.");
  }
  const id = brief ? "contribution-brief" : "contribution";
  const pace = paceOf(data, state.currentMonth);
  const spare = freeToInvest(summary?.current?.remaining, pace);
  const amount = () => state.contribution ?? (spare?.free || 1000);
  const show = (value) => value.toLocaleString("pt-BR", { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });
  // Sem sobra, dividir um valor inventado só confunde.
  if (spare?.free === 0 && state.contribution === undefined) {
    const { expenses = 0, income = 0 } = summary.current;
    const plan = brief ? [] : splitContribution(0, targetClasses(data).classes).sort((a, b) => b.missing - a.missing);
    return [
      h("p", {}, h("strong", {}, "Neste mês não há sobra para aportar.")),
      h("p", { class: "state" }, expenses > income ? "Os gastos passaram da renda." : "O que sobra está reservado para os gastos até o fim do mês.",
        brief && actions.whereIs("contribution") && [" ", h("a", { href: `#${actions.whereIs("contribution")}` }, "Ver o que falta em cada classe")]),
      h("button", { type: "button", onclick: () => { state.contribution = 1000; actions.draw({ keep: true, local: true }); const field = main.querySelector(`#${id}`); field?.focus(); field?.select(); } }, "Simular um valor"),
      !brief && h("div", { class: "plan-head" }, legend([{ kind: "invested", name: "Hoje" }, { kind: "goal", name: "Alvo" }]), h("small", {}, planBase(targetClasses(data)))),
      !brief && h("ul", { class: "plan", role: "list" }, plan.map((item) => planLine(item, true))),
      !brief && h("details", {}, h("summary", {}, "Como a conta é feita"), renderMethod(data)),
    ].filter(Boolean);
  }
  const input = h("input", {
    id, type: "text", inputmode: "decimal", autocomplete: "off", "data-key": id,
    class: state.hidden && "masked", value: show(amount()), oninput: () => { state.contribution = parseMoney(input.value); update(); announce(said); },
    // Mostra o que foi entendido: "2 mil" não pode passar por 2.000.
    onchange: () => { input.value = show(amount()); },
  });
  const result = h("div");
  let said = "";
  const suggest = spare?.free > 0 && h("button", {
    type: "button", onclick: (event) => { state.contribution = undefined; input.value = show(amount()); update(); if (byKeyboard(event)) input.focus(); },
  }, `Usar os ${money(spare.free)} livres`);
  const goals = (budget?.budgets ?? []).filter((item) => item.kind === "SAVINGS" && item.amountToSpent - item.amountSpent > 1);
  const { etfs, byProfile } = targetClasses(data);
  // O título que vence logo volta para a conta: pode entrar no mesmo aporte.
  const due = brief ? [] : (investments?.upcoming_maturities ?? []).filter((item) => {
    const days = daysBetween(todayIso(), item.due_date);
    return days >= 0 && days <= 45;
  });
  const dueValue = total(due, (item) => item.balance);
  const reserve = reserveMonths(data, state.currentMonth);

  function update() {
    const target = targetClasses(data);
    const extra = state.withMaturity && byProfile && due.length ? dueValue : 0;
    const today = splitContribution(0, target.classes);
    const plan = splitContribution(amount() + extra, target.classes.map((item) => (extra && item.key === "renda_fixa" ? { ...item, current: Math.max(0, item.current - extra) } : item)))
      .map((item, index) => ({ ...item, nowShare: today[index].nowShare, missing: today[index].missing }));
    const active = plan.filter((item) => item.add > 0 || item.missing > 0).sort((a, b) => b.add - a.add || b.missing - a.missing);
    const full = plan.filter((item) => !active.includes(item)).sort((a, b) => b.nowShare - a.nowShare);
    // Lê da tela, e não de um evento: ele chegaria depois de quem digita rápido.
    for (const item of result.querySelectorAll("details.inside")) openClasses[item.open ? "add" : "delete"](item.dataset.class);
    if (suggest) suggest.hidden = amount() === spare.free;
    said = active.filter((item) => item.add > 0).map((item) => `${item.name} +${money(item.add)}`).join(", ") || "Nenhuma classe recebe aporte";
    result.replaceChildren(...[
      h("div", { class: "plan-head" }, legend([{ kind: "invested", name: "Hoje" }, { kind: "after", name: "Com este aporte" }, { kind: "goal", name: "Alvo" }]), h("small", {}, planBase(target))),
      h("ul", { class: "plan", role: "list" }, active.map((item) => planLine(item, false, brief)), !brief && full.map((item) => planLine(item))),
      brief && full.length > 0 && h("p", { class: "full" }, "Sem aporte agora: ",
        listOf.format(full.map((item) => `${item.name} (${percent(item.nowShare)}, alvo ${percent(item.target)})`)), "."),
      brief && h("p", { class: "muted" }, `Alvo: ${target.source}. `, actions.whereIs("contribution") && h("a", { href: `#${actions.whereIs("contribution")}` }, "Ver a conta completa")),
    ].filter(Boolean));
  }
  update();
  const check = (key, label, checked, onchange) => h("label", { class: "check" }, h("input", { type: "checkbox", "data-key": `check-${key}`, checked, onchange }), label);
  return [
    h("div", { class: "ask" },
      h("label", { for: id }, "Valor do aporte"),
      h("span", { class: "money" }, h("span", { "aria-hidden": "true" }, "R$"), input),
      suggest),
    spare && h("p", { class: "muted free" }, spare.free > 0
      ? `Livre no mês: ${spare.reserved > 0 ? `sobra de ${money(spare.remaining)} menos ${money(spare.reserved)} reservados para gastos.` : `a sobra de ${money(spare.free)}.`}`
      : "Neste mês não há sobra livre para aportar.",
      goals.length > 0 && ` O orçamento de ${listOf.format(goals.map((item) => item.name))} também espera ${money(total(goals, (item) => item.amountToSpent - item.amountSpent))}: é um ou outro.`,
      brief && reserve?.net > 0 && reserve.cards !== undefined && ` Sua reserva à mão cobre ${months(reserve.months)} de gastos.`),
    !brief && !byProfile && due.length > 0 && h("p", { class: "muted free" }, `Vence até ${day(due.map((item) => item.due_date).sort().at(-1))}: ${money(dueValue)}. Fica fora da conta porque o Diagrama é preenchido à parte.`),
    !brief && (etfs > 0 || (byProfile && due.length > 0)) && h("div", { class: "options" },
      byProfile && due.length > 0 && check("due", `Somar o que vence até ${day(due.map((item) => item.due_date).sort().at(-1))}: ${money(dueValue)}`, state.withMaturity, (event) => { state.withMaturity = event.target.checked; update(); }),
      etfs > 0 && check("etf", "Contar ETFs como ações", state.etfAsStock, (event) => {
        state.etfAsStock = event.target.checked;
        actions.savePrefs();
        actions.draw({ keep: true, local: true });
      })),
    result,
    !brief && h("details", {}, h("summary", {}, "Como a conta é feita"), renderMethod(data)),
  ].filter(Boolean);
}

/** De onde saem os números do aporte, para quem quer refazer a conta. */
export function renderMethod(data) {
  const target = targetClasses(data);
  const base = total(target.classes, (item) => item.current);
  return [
    h("p", { class: "muted" }, !target.byProfile
      ? `Os percentuais são sobre ${money(base)} do seu Diagrama${target.outside > 0 ? `, sem ${money(target.outside)} em classes sem meta` : ""}. Ele é preenchido à parte e pode não bater com Finanças${data.investments ? `, que soma ${money(data.investments.total_balance)}` : ""}.`
      : target.outside > 0
        ? `Os percentuais são sobre ${money(base)}: ${money(base + target.outside)} da carteira menos ${money(target.outside)} em ${target.etfs && !state.etfAsStock ? "ETFs e fundos" : "fundos e outros"}, que a sugestão da AUVP não diz em qual classe entram.`
        : `Os percentuais são sobre ${money(base)}.`),
    h("p", { class: "muted" }, `O alvo é ${target.source}. O aporte vai para as classes abaixo dele, na proporção do que faltará em cada uma já contando o valor novo; os “faltam” da lista são sobre a carteira de hoje. A conta nunca sugere vender.`),
    target.classes.some((item) => item.key === "reserva_valor") && h("p", { class: "muted" }, "Reserva de valor não é a reserva de emergência."),
    target.byProfile && h("p", { class: "muted" }, "Para usar as suas próprias metas, preencha o ", away("https://ferramentas.auvp.com.br/carteira", "Diagrama do Cerrado"), "."),
    h("p", { class: "muted" }, "É só uma conta, não uma recomendação."),
  ].filter(Boolean);
}

export const months = (value) => `${decimal.format(Math.round(value * 10) / 10)} ${value < 1.95 ? "mês" : "meses"}`;
/** Por quantos meses o dinheiro fácil de sacar paga as contas. */
export function renderReserve(data) {
  const reserve = reserveMonths(data, state.currentMonth);
  if (!reserve) return undefined;
  return [
    h("p", { class: "summary" }, h("strong", {}, reserve.net > 0 ? `Cobre ${months(reserve.months)} de gastos${reserve.cards > 0 ? ", já descontados os cartões" : reserve.cards === undefined ? ", sem descontar os cartões" : ""}.` : "Os cartões levam tudo o que há em contas e no Tesouro Selic."), ` A média é de ${money(reserve.average)} por mês.`),
    list([
      { name: "Contas", value: money(reserve.cash) },
      ...(reserve.selic > 0 ? [{ name: "Tesouro Selic", value: money(reserve.selic) }] : []),
      ...(reserve.cards > 0 ? [{ name: "Cartões", value: money(-reserve.cards) }] : []),
    ]),
    reserve.toSix > 0 && h("p", { class: "muted" }, `Para 6 meses faltam ${money(reserve.toSix)}.`),
    h("p", { class: "muted" }, "O ", away("https://comunidade.auvp.com.br/dicion%C3%A1rio/", "Dicionário da AUVP"), " cita 6 meses para renda estável e 12 para CLT, autônomo ou empresário."),
  ].filter(Boolean);
}

/** O que entra e sai nos próximos 30 dias, por data. */
export function renderUpcoming({ pick, accounts, recurrences, investments, missing }) {
  const items = findUpcoming({ accounts, recurrences, investments }, todayIso());
  const shown = pick === "out" ? items.filter((item) => item.sign < 0) : pick === "in" ? items.filter((item) => item.sign > 0) : items;
  const names = { accounts: "faturas", recurrences: "recorrências", investments: "vencimentos" };
  const unchecked = missing.map((name) => names[name]).filter(Boolean);
  const out = total(items.filter((item) => item.sign < 0), (item) => item.amount);
  const cash = cashOf(accounts);
  const gap = agendaGap(items, cash);
  const matures = items.some((item) => item.note === "vencimento");
  const enters = items.some((item) => item.sign > 0 && item.note !== "vencimento");
  return [
    shown.length
      ? h("ol", { class: "agenda", role: "list" }, shown.map((item) => h("li", {},
          h("time", { datetime: item.date }, day(item.date)),
          h("span", { class: "name" }, item.name, h("small", {}, item.note)),
          h("span", { class: "num" }, `${item.sign > 0 ? "+" : "−"}${money(item.amount)}`))))
      : unchecked.length ? undefined : empty({ out: "Nada a pagar nos próximos 30 dias.", in: "Nada previsto para entrar em 30 dias." }[pick] ?? "Nenhuma fatura, recorrência ou vencimento até lá."),
    pick !== "in" && out > 0 && accounts && h("p", { class: "agenda-total" }, h("strong", {}, `${money(out)} a pagar.`), known(cash) && (gap.missing > 0
      ? [" ", h("span", { class: "bad with-mark" }, icon("critical"), `Faltam ${money(gap.missing)} até ${day(gap.date)}`), `: há ${money(cash)} em contas${matures ? ", sem contar o vencimento de investimentos" : ""}.`]
      : ` Os ${money(cash)} em contas${enters ? " e o que ainda entra" : ""} cobrem.`)),
    unchecked.length > 0 && h("p", { class: "muted" }, `Não deu para verificar: ${unchecked.join(", ")}.`),
  ].filter(Boolean);
}

export const CASHFLOW = [["spent", "Gastos"], ["invested", "Investido"], ["left", "Sobra"], ["income", "Renda"]];
/** Cada coluna é a renda do mês repartida; se passar do traço da renda, o mês estourou. */
export function renderCashflow({ cashflow: { months = [], income, expense, contributions } }) {
  const points = months.map((item) => {
    const month = item.reference_month.slice(0, 7);
    const invested = item.contributions || 0;
    const left = item.income - item.expense - invested;
    return { month, label: monthName(month, "short"), title: capital(monthName(month)), selected: month === state.month, income: item.income, spent: item.expense, invested, left };
  });
  const over = points.filter((point) => point.spent > point.income);
  const worst = over.reduce((most, point) => (!most || point.spent - point.income > most.spent - most.income ? point : most), undefined);
  const value = (point, key) => money(point[key]);
  return [
    h("p", { class: "summary" },
      over.length > 0 && [h("strong", {}, `Em ${over.length} de ${points.length} meses você gastou mais do que ganhou${over.length <= 4 ? `: ${listOf.format(over.map((point) => shortMonth(point.month)))}` : ""}.`), " "],
      `Entraram ${money(income)} e saíram ${money(expense)}.`,
      expense > income && over.length > 0 && ` Faltaram ${money(expense - income)}; o pior mês foi ${shortMonth(worst.month)}, com ${money(worst.spent - worst.income)}.`,
      contributions > 0 && ` Você investiu ${money(contributions)}, ${percent((contributions / income) * 100)} da renda.`),
    legend([...CASHFLOW, ...(over.length ? [["over", "Acima da renda"]] : [])].map(([kind, name]) => ({ kind, name }))),
    chart(points, {
      caption: "Renda, gastos e investido por mês", fromEnd: true, pickLabel: "Ver este mês", onpick: ({ month }) => actions.goTo(month),
      max: Math.max(...points.map((point) => Math.max(point.income, point.spent + point.invested))),
      lines: (point) => CASHFLOW.map(([kind, name]) => (kind === "left" && point.left < 0
        ? point.spent > point.income
          ? { kind: "over", label: "Acima da renda", value: money(point.spent - point.income) }
          : { kind: "none", label: "Além da renda", value: money(-point.left) }
        : { kind, label: name, value: value(point, kind) })),
      paint(svg, { x, y, band }) {
        const bar = Math.min(32, band * 0.62);
        points.forEach((point, index) => {
          let base = 0;
          for (const kind of ["spent", "invested", "left"]) {
            if (!(point[kind] > 0)) continue;
            // 2px de respiro entre as partes, sem sumir com as muito finas.
            const from = y(base) - (base ? 2 : 0);
            const height = Math.max(kind === "invested" ? 3 : 1, from - y(base + point[kind]));
            svg.append(s("rect", { class: kind, x: x(index) - bar / 2, y: from - height, width: bar, height, rx: 2 }));
            base += point[kind];
          }
          if (point.spent > point.income) {
            const top = y(point.spent);
            svg.append(s("rect", { class: "over", x: x(index) - bar / 2, y: top, width: bar, height: Math.max(1, y(point.income) - top), rx: 2 }));
          }
          svg.append(s("line", { class: "income", x1: x(index) - bar / 2 - 4, x2: x(index) + bar / 2 + 4, y1: y(point.income), y2: y(point.income) }));
        });
      },
    }),
    asTable([
      { label: "Mês", main: true, cell: (point) => point.title },
      ...[...CASHFLOW].reverse().map(([kind, name]) => ({ label: name, num: true, cell: (point) => value(point, kind) })),
    ], points, "Renda, gastos e investido por mês"),
  ];
}

export function renderCards({ accounts: { cards = [] } }) {
  if (!cards.length) return empty("Nenhum cartão conectado.");
  const status = { CLOSED: "fechada", PAID: "paga", PARTIALLY_PAID: "paga em parte", OVERDUE: "vencida", OPEN: "aberta" };
  return h("div", { class: "cards" }, cards.map((card) => {
    const used = card.creditLimit > 0 && known(card.availableLimit) ? Math.min(100, Math.max(0, (1 - card.availableLimit / card.creditLimit) * 100)) : undefined;
    const [bill] = card.bills ?? [];
    const open = money(card.openBill?.projectedTotal ?? card.openBillAmount);
    // A fatura fechada que ainda vai vencer é o que importa agora.
    const toPay = bill && bill.status !== "PAID" && !(bill.total > 0 && bill.paid >= bill.total) && String(bill.dueDate).slice(0, 10) >= todayIso();
    return h("div", {},
      h("div", { class: "row" }, h("strong", {}, card.name), h("span", { class: "num" }, h("strong", {}, toPay ? money(bill.total) : open))),
      h("small", {}, toPay ? `A pagar até ${day(bill.dueDate)}. A fatura aberta está em ${open}.` : "Fatura aberta"),
      !toPay && bill && h("small", {}, `Última fatura: ${money(bill.total)}, ${status[bill.status] ?? "fechada"}, vencimento em ${day(bill.dueDate)}`),
      used !== undefined && [
        h("div", { class: "track", "aria-hidden": "true" }, sized(h("div", { class: "now spent" }), "width", `${used}%`)),
        h("small", {}, `${money(card.creditLimit - card.availableLimit)} em uso do limite de ${money(card.creditLimit)}`),
      ]);
  }));
}

export function renderBudget(data) {
  const { budget: { budgets = [], uncategorizedCount }, summary } = data;
  const pace = paceOf(data);
  const outside = unbudgeted(budgets, summary?.current?.expenses);
  // Todas as linhas na mesma escala: o limite cai no mesmo ponto e o vermelho mostra quem passou mais.
  const ratio = (item) => (item.amountToSpent > 0 ? item.amountSpent / item.amountToSpent : item.amountSpent > 0 ? 2 : 0);
  const scale = Math.min(2, Math.max(1, ...budgets.filter((item) => item.kind !== "SAVINGS").map(ratio)));
  const at = (share) => `${Math.min(100, (share / scale) * 100)}%`;
  const line = (name, value, track, note, level, filter, scaled) =>
    h("button", { type: "button", "data-key": `budget-${name}`, onclick: () => actions.explore(filter) },
      h("span", { class: "name" }, name),
      h("span", { class: `track${scaled ? " scaled" : ""}`, "aria-hidden": "true" }, track),
      h("span", { class: "num" }, value),
      h("small", { class: level }, note), icon("right"));
  const row = (item) => {
    const saving = item.kind === "SAVINGS";
    const used = ratio(item);
    const over = !saving && item.amountSpent > item.amountToSpent;
    const level = budgetLevel(item, pace);
    const left = item.amountToSpent - item.amountSpent;
    const of = (text) => h("span", { class: "of" }, ` ${text} ${money(item.amountToSpent)}`);
    const note = saving
      ? left > 0.005 ? h("span", {}, `faltam ${money(left)}`, of("de")) : [icon("check"), h("span", {}, "meta", of("de"), " atingida")]
      : over ? [icon("critical"), h("span", {}, `passou ${money(-left)}`, of("do limite de"))] : [level && icon(level), h("span", {}, `restam ${money(left)}`, of("de"))].filter(Boolean);
    return line(item.name, [money(item.amountSpent), of("de")], [
      !saving && sized(h("span", { class: "room" }), "width", at(1)),
      over && sized(h("span", { class: "over" }), "width", at(used)),
      used > 0 && item.amountToSpent > 0 && sized(h("span", { class: `now ${saving ? "invested" : "spent"}` }), "width", saving ? `${Math.min(1, used) * 100}%` : at(Math.min(1, used))),
      !saving && pace && sized(h("span", { class: "goal" }), "left", at(pace.elapsedShare)),
    ].filter(Boolean), note, level, { budget: item.name }, !saving);
  };
  const limit = total(budgets.filter((item) => item.kind !== "SAVINGS"), (item) => item.amountToSpent);
  const left = limit - (summary?.current?.expenses ?? total(budgets.filter((item) => item.kind !== "SAVINGS"), (item) => item.amountSpent));
  const over = budgets.filter((item) => item.kind !== "SAVINGS" && item.amountSpent > item.amountToSpent);
  // Sem isto, a soma dos "restam" de cada linha não bate com o total.
  const discounts = [...over.map((item) => `o que passou em ${item.name}`), outside > 0 && "o gasto sem orçamento"].filter(Boolean);
  return [
    h("p", { class: "summary" }, left >= 0
      ? [h("strong", {}, `Restam ${money(left)}`), ` de ${money(limit)} para gastar`, discounts.length > 0 && `, já descontando ${listOf.format(discounts)}`, "."]
      : [h("strong", {}, `Os gastos passaram ${money(-left)}`), ` do limite de ${money(limit)}`, outside > 0 && `, contando ${money(outside)} sem orçamento`, "."],
      pace && " O traço marca hoje."),
    h("div", { class: "budgets" },
      h("section", {}, h("h3", {}, "Limites de gasto"), h("div", { class: "budget" },
        budgets.filter((item) => item.kind !== "SAVINGS").map(row),
        outside > 0 && line("Sem orçamento", money(outside), [], h("span", { class: "see" }, uncategorizedCount === 1 ? "ver 1 transação" : `ver ${uncategorizedCount} transações`), "", { budget: NO_BUDGET }))),
      h("section", {}, h("h3", {}, "Metas de aporte"), h("div", { class: "budget" }, budgets.filter((item) => item.kind === "SAVINGS").map(row)))),
  ];
}

/** Quanto já saiu, se está mais ou menos que no mês anterior e o que ainda cabe. */
export function renderSpending(data) {
  const { summary: { current }, daily: { days = [], previous = [] }, cashflow } = data;
  if (!days.length) return empty("Nenhum gasto neste mês.");
  const cycle = monthCycle(cashflow, state.month);
  const today = todayIso();
  const last = days.map((item) => String(item.date).slice(0, 10)).sort().at(-1);
  const now = runningTotal(days, cycle, today > last ? today : last);
  const then = previous.length ? runningTotal(previous, monthCycle(cashflow, shift(state.month, -1))) : [];
  const length = Math.max(now.length, then.length, runningTotal([], cycle).length);
  const names = [shortMonth(state.month), shortMonth(shift(state.month, -1))];
  const points = Array.from({ length }, (_, index) => ({
    idle: !now[index], label: String(index + 1), title: now[index] ? fullDay(now[index].date) : `Dia ${index + 1}`, date: now[index]?.date, spent: now[index]?.spent, now: now[index]?.total, then: then[index]?.total,
  }));
  const at = Math.min(today >= cycle.start && today <= cycle.end ? runningTotal([], cycle, today).length : now.length, now.length) - 1;
  const gap = then.length ? now[at].total - then[Math.min(at, then.length - 1)].total : undefined;
  const peak = now.reduce((best, item) => (item.spent > best.spent ? item : best));
  const top = Math.max(now.at(-1).total, then.at(-1)?.total ?? 0);
  const { income = 0, expenses } = current;
  const crossed = income > 0 && now.find((item) => item.total > income);
  const path = (list, x, y) => list.map((item, index) => `${index ? "L" : "M"}${x(index)} ${y(item.total)}`).join("");
  return [
    h("p", { class: "figure" }, money(current.expenses)),
    renderPace(data, true),
    h("p", { class: "summary" },
      crossed && `O gasto passou a renda em ${day(crossed.date)}. `,
      known(gap) && [h("span", { class: gap > 0 ? "bad" : expenses > income ? "" : "good" }, `${money(Math.abs(gap))} ${gap > 0 ? "a mais" : "a menos"} que em ${names[1]}${isNow() ? " no mesmo dia" : ""}.`), " "],
      `O maior dia foi ${day(peak.date)}, com ${money(peak.spent)}.`),
    legend([{ kind: "spent", name: capital(names[0]) }, ...(then.length ? [{ kind: "before", name: capital(names[1]) }] : []), ...(income > 0 && income <= top ? [{ kind: "income", name: isNow() ? "Renda até agora" : "Renda" }] : [])]),
    chart(points, {
      caption: "Gasto acumulado no mês", pickLabel: "Ver transações do dia",
      height: narrow.matches ? 190 : 300, max: top,
      onpick: ({ date }) => date && actions.explore({ date, kind: "out" }),
      lines: (point) => [
        { kind: "spent", label: "acumulado", value: money(point.now) },
        ...(then.length ? [{ kind: "before", label: `em ${names[1]}`, value: money(point.then) }] : []),
        { kind: "none", label: "neste dia", value: money(point.spent) },
      ],
      paint(svg, { x, y }) {
        if (income > 0 && income <= top) svg.append(s("line", { class: "income", x1: x(0), x2: x(length - 1), y1: y(income), y2: y(income) }));
        if (then.length) svg.append(s("path", { class: "line before", d: path(then, x, y) }));
        svg.append(
          s("path", { class: "area", d: `${path(now, x, y)}L${x(now.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z` }),
          s("path", { class: "line spent", d: path(now, x, y) }),
          s("circle", { class: "dot spent", cx: x(now.length - 1), cy: y(now.at(-1).total), r: 5 }));
      },
    }),
    asTable([
      { label: "Dia", main: true, cell: (point) => fullDay(point.date) },
      { label: "No dia", num: true, cell: (point) => money(point.spent) },
      { label: "Acumulado", num: true, cell: (point) => money(point.now) },
    ], points.filter((point) => point.date), "Gasto por dia"),
  ];
}

export const renderRecurrences = ({ recurrences: { recurrences = [] } }) => {
  const active = recurrences.filter((item) => item.occurrence?.state !== "OUT_OF_RANGE");
  return active.length
    ? list(active.map((item) => ({ name: item.description, note: `Dia ${item.dayOfMonth}, ${item.occurrence?.state === "POSTED" ? "já lançada" : "prevista"}`, value: `${item.type === "CREDIT" ? "+" : "−"}${money(item.amount)}` })))
    : empty("Nenhuma recorrência cadastrada. Cadastre aluguel e assinaturas em Finanças para vê-las aqui.");
};

export function renderTransactions({ transactions: first, budget: plan }) {
  const savings = new Set((plan?.budgets ?? []).filter((item) => item.kind === "SAVINGS").map((item) => item.name));
  const items = [...(first.transactions ?? [])];
  const month = state.month;
  const started = page.view;
  const totalCount = first.pagination?.totalCount ?? items.length;
  let lastPage = 1;
  // No celular, 10 linhas: o que vem depois da lista também importa.
  const pageSize = narrow.matches ? 10 : 25;
  let visible = pageSize;
  let loading;
  let problem = "";
  const change = (key) => (event) => { state.filter[key] = event.target.value; update(); };
  const search = h("input", { type: "search", id: "search", "data-key": "search", placeholder: "Buscar por descrição", "aria-label": "Buscar por descrição", oninput: change("text") });
  const kind = h("select", { "aria-label": "Tipo", onchange: change("kind") },
    h("option", { value: "" }, "Todos os tipos"), h("option", { value: "out" }, "Só gastos"), h("option", { value: "in" }, "Só entradas"));
  const budget = h("select", { "aria-label": "Orçamento", onchange: change("budget") });
  const account = h("select", { "aria-label": "Conta", onchange: change("account") });
  const chips = h("div", { class: "chips" });
  const count = h("p", { role: "status" });
  const why = h("p", { class: "summary" });
  const result = h("div");
  const more = h("button", { type: "button", onclick: async () => { visible += 50; draw(); if (items.length < visible) { await loadAll(); draw(); } } }, "Mostrar mais");
  const save = h("button", { type: "button", class: "with-icon", onclick: exportCsv }, icon("download"), "Exportar CSV");

  /** Filtro, ordem e CSV só estão certos com o mês inteiro. */
  function loadAll() {
    loading ??= (async () => {
      problem = "";
      while (items.length < totalCount) {
        const next = recall("transactions", { page: lastPage + 1, month }) ?? await load("transactions", { page: lastPage + 1, month });
        const rows = next.status === "ok" ? next.data.transactions ?? [] : [];
        if (!rows.length) { problem = " Não foi possível carregar o mês inteiro; o resultado está incompleto."; break; }
        lastPage += 1;
        items.push(...rows);
      }
    })().finally(() => { loading = undefined; });
    return loading;
  }
  const isFiltered = () => Object.values(state.filter).some((value) => value.trim());
  const isSorted = () => state.transactionSort.key !== "date" || !state.transactionSort.down;
  function update(keepSize) {
    if (keepSize !== true) visible = pageSize;
    draw();
    if ((isFiltered() || isSorted()) && items.length < totalCount) {
      count.textContent = `Carregando as ${totalCount} transações do mês…`;
      void loadAll().then(() => { if (started === page.view) draw(); });
    }
  }
  async function exportCsv() {
    save.disabled = true;
    await loadAll();
    save.disabled = false;
    if (started !== page.view) return;
    draw();
    if (problem) return;
    download(toCsv(current()), `transacoes-${month}.csv`);
  }
  const picks = {
    date: (item) => String(item.date), description: (item) => String(item.description),
    budget: (item) => item.budget, account: (item) => item.account, amount: (item) => item.amount,
  };
  const current = () => sorted(filterTransactions(items, state.filter, savings), picks[state.transactionSort.key], state.transactionSort.down);
  function options(select, label, key, extra = []) {
    const names = [...new Set([...items.map((item) => item[key]), state.filter[key]].filter((name) => name && name !== NO_BUDGET))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    select.replaceChildren(h("option", { value: "" }, label), ...extra, ...names.map((name) => h("option", { value: name }, name)));
    select.value = state.filter[key];
  }
  function draw() {
    options(budget, "Orçamentos", "budget", [h("option", { value: NO_BUDGET }, "Sem orçamento")]);
    options(account, "Contas", "account");
    if (search.value !== state.filter.text) search.value = state.filter.text;
    kind.value = state.filter.kind;
    const yesterday = new Date(Date.parse(`${todayIso()}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const quick = isNow() && !state.filter.date ? [["Hoje", todayIso()], ["Ontem", yesterday]].filter(([, date]) => date.startsWith(month)) : [];
    chips.replaceChildren(...[
      ...quick.map(([name, date]) => h("button", { type: "button", class: "chip plain-chip", "data-key": `quick-${name}`, onclick: (event) => { state.filter.date = date; update(); if (byKeyboard(event)) chips.querySelector("[data-key=day]")?.focus(); } }, name)),
      state.filter.date && h("button", { type: "button", class: "chip", "data-key": "day", "aria-label": `Tirar o filtro do dia ${day(state.filter.date)}`, onclick: (event) => { state.filter.date = ""; update(); if (byKeyboard(event)) (chips.querySelector("button") ?? search).focus(); } }, `Dia ${day(state.filter.date)}`, icon("close")),
      isFiltered() && h("button", { type: "button", class: "link", onclick: (event) => { state.filter = { ...NO_FILTER }; update(); if (byKeyboard(event)) search.focus(); } }, "Limpar filtros"),
    ].filter(Boolean));
    chips.hidden = !chips.childElementCount;

    const shown = current();
    const out = total(shown.filter((item) => isExpense(item, savings)), (item) => Math.abs(item.amount));
    const income = total(shown.filter(isIncome), (item) => Math.abs(item.amount));
    const saved = total(shown.filter((item) => savings.has(item.budget) && isExpense(item)), (item) => Math.abs(item.amount));
    count.textContent = (isFiltered()
      ? `${shown.length} de ${totalCount} transações${[out && `, ${money(out)} em gastos`, saved && `, ${money(saved)} em aportes`, income && `, ${money(income)} em entradas`].filter(Boolean).join("")}.`
      : `${totalCount} transações no mês.`) + problem;
    const spending = shown.filter((item) => isExpense(item, savings) || savings.has(item.budget));
    const places = isFiltered() && spending.length > 5 ? topPlaces(spending) : [];
    why.replaceChildren(...(places.length > 1 && places[0].count < spending.length
      ? ["Mais pesaram: ", listOf.format(places.map((place) => `${place.name} (${money(place.total)}${place.count > 1 ? ` em ${place.count} vezes` : ""})`)), "."] : []));
    why.hidden = !why.childNodes.length;
    result.replaceChildren(shown.length ? table([
      { key: "date", label: "Data", cell: (item) => day(item.date) },
      { key: "description", label: "Descrição", main: true, cell: (item) => [item.description, (item.installment || item.ignored || item.internalTransfer) && h("small", {}, [item.installment && `Parcela ${item.installment}`, item.internalTransfer ? "Transferência interna" : item.ignored && "Ignorada"].filter(Boolean).join(", "))].filter(Boolean) },
      { key: "budget", label: "Orçamento", cell: (item) => item.budget ?? "—" },
      { key: "account", label: "Conta", cell: (item) => item.account ?? "—" },
      { key: "amount", label: "Valor", num: true, cell: (item) => money(item.amount) },
    ], shown.slice(0, visible), {
      kind: "transactions", caption: "Transações", sort: state.transactionSort,
      onsort: (key) => { state.transactionSort = nextSort(state.transactionSort, key, ["description", "budget", "account", "amount"]); keepFocus(() => update(true)); if (result.getBoundingClientRect().top < 57) result.scrollIntoView(); },
    }) : empty("Nenhuma transação com esses filtros."));
    more.hidden = shown.length <= visible && (isFiltered() || items.length >= totalCount);
  }
  page.applyFilter = update;
  update();
  const small = narrow.matches;
  return [h("div", { class: "filters" }, search, kind, budget, account, !small && save), h("div", { class: "found" }, count, chips), why, result, h("div", { class: "after-list" }, more, small && save)];
}

export const className = (position) => {
  if (position.type === "FIXED_INCOME") return "renda_fixa";
  if (position.type === "ETF") return "etfs";
  if (position.type === "MUTUAL_FUND") return "fundos";
  if (position.type === "EQUITY") return position.market?.type === "fii" || position.subtype === "REAL_ESTATE_FUND" ? "fiis_reits" : "acoes";
  return "outros";
};

export const GROUPS = [
  { key: "fixed", name: "Renda fixa", has: (type) => type === "FIXED_INCOME" },
  { key: "market", name: "Bolsa", has: (type) => type === "EQUITY" || type === "ETF" },
  { key: "other", name: "Fundos e outros", has: (type) => !["FIXED_INCOME", "EQUITY", "ETF"].includes(type) },
];
export function renderInvestmentTotals({ investments: { total_balance: balance, by_type: types = [], fixed_income: fixed = {}, updated_at: updated } }) {
  const notes = {
    fixed: known(fixed.gain) && `ganho de ${money(fixed.gain)}`,
    market: "ações, FIIs e ETFs",
  };
  return [
    h("p", { class: "figure" }, money(balance)),
    h("div", { class: "flow", "aria-hidden": "true" }, GROUPS.map(({ key, has }) => {
      const value = total(types.filter((item) => has(item.type)), (item) => item.balance);
      return value > 0 && sized(h("div", { class: `group-${key}` }), "flexGrow", value / balance);
    })),
    h("dl", { class: "tiles" }, GROUPS.map(({ key, name, has }) => {
      const value = total(types.filter((item) => has(item.type)), (item) => item.balance);
      return value > 0 && sum([h("i", { class: `group-${key}` }), name], money(value), [balance > 0 && `${percent((value / balance) * 100)} do total`, notes[key]].filter(Boolean).join(", "));
    })),
    updated && h("p", { class: "muted" }, `Atualizado em ${fullDay(updated)}.`),
  ].filter(Boolean);
}

/** Um grupo por tipo, cada um só com as colunas que fazem sentido para ele. */
export function renderPositions({ investments: { positions = [], marketAvailable, total_balance: balance, fixed_income: fixed = {} } }) {
  if (!positions.length) return empty("Nenhum investimento conectado. Conecte sua corretora em Finanças para vê-los aqui.");
  const search = h("input", { type: "search", id: "search-positions", "data-key": "search-positions", placeholder: "Buscar por nome, código ou instituição", "aria-label": "Buscar investimento", oninput: update });
  const result = h("div", { class: "groups" });
  const parse = (value) => Number.parseFloat(value);
  const local = (item) => (item.currency ?? "BRL") === "BRL";
  // A mesma corretora em todas as linhas só ocupa espaço: vai para uma frase.
  const places = [...new Set(positions.map((item) => item.institution).filter(Boolean))];
  const COLUMNS = {
    name: { label: "Ativo", main: true, pick: (item) => String(item.code && item.market ? item.code : item.name), cell: (item) => [assetUrl(item.code, item.market?.type) ? away(assetUrl(item.code, item.market.type), item.code) : item.market ? item.code : item.name, h("small", {}, [item.market && item.name, item.type === "ETF" && "ETF", places.length > 1 && item.institution].filter(Boolean).join(", "))] },
    due: { label: "Vencimento", pick: (item) => item.due_date, cell: (item) => fullDay(item.due_date) },
    seal: { label: "Selo AUVP", pick: (item) => (SEALS.includes(item.market?.seal) ? SEALS.indexOf(item.market.seal) : undefined), cell: (item) => (SEALS.includes(item.market?.seal) ? item.market.seal : "—") },
    dy: { label: "Dividend yield", num: true, pick: (item) => parse(item.market?.dividend_yield), cell: (item) => { const value = aligned(parse(item.market?.dividend_yield), 2); return value === "—" ? value : `${value}%`; } },
    pvp: { label: "P/VP", num: true, pick: (item) => parse(item.market?.p_vp), cell: (item) => aligned(parse(item.market?.p_vp), 2) },
    pl: { label: "P/L", num: true, pick: (item) => parse(item.market?.p_l), cell: (item) => aligned(parse(item.market?.p_l), 1) },
    quantity: { label: "Quantidade", num: true, pick: (item) => item.quantity, cell: (item) => (state.hidden ? "••••" : known(item.quantity) ? decimal.format(item.quantity) : "—") },
    gain: { label: "Rendimento", num: true, pick: (item) => item.gain, cell: (item) => (known(item.gain) ? [money(item.gain, item.currency), item.invested > 0 && h("small", {}, `${aligned((item.gain / item.invested) * 100, 1)}%`)].filter(Boolean) : "—") },
    balance: { label: "Saldo", num: true, pick: (item) => item.balance, cell: (item) => [money(item.balance, item.currency), local(item) && balance > 0 && h("small", {}, `${aligned((item.balance / balance) * 100, 1)}%`)].filter(Boolean) },
  };
  const SHOWN = {
    fixed: ["name", "due", "gain", "balance"],
    market: ["name", "seal", "dy", "pl", "pvp", "quantity", "balance"],
    other: ["name", "gain", "balance"],
  };

  function update() {
    const text = search.value.trim().toLowerCase();
    const found = positions.filter((item) => !text || `${item.name} ${item.code} ${item.institution}`.toLowerCase().includes(text));
    const sections = GROUPS.map(({ key, name, has }) => {
      const items = found.filter((item) => has(item.type));
      if (!items.length) return undefined;
      const sort = state.sort[key] ?? { key: "balance", down: true };
      const value = total(items.filter(local), (item) => item.balance);
      const silent = total(items.filter((item) => local(item) && !known(parse(item.market?.dividend_yield))), (item) => item.balance);
      const yearly = total(items, (item) => (item.balance * parse(item.market?.dividend_yield)) / 100);
      return h("section", {},
        h("h3", {}, name, h("span", { class: "num" }, money(value), balance > 0 && h("small", {}, h("span", { class: "hidden" }, ", "), percent((value / balance) * 100), h("span", { class: "hidden" }, " do total")))),
        table(SHOWN[key].map((column) => ({ key: column, ...COLUMNS[column] })), sorted(items, COLUMNS[sort.key].pick, sort.down), {
          caption: name, sort, kind: "positions",
          onsort: (column) => { state.sort[key] = nextSort(sort, column, ["name", "due", "seal"]); keepFocus(update); },
        }),
        key === "fixed" && fixed.positions_without_invested > 0 && h("p", { class: "muted" }, `O ganho total não conta ${fixed.positions_without_invested === 1 ? "1 título" : `${fixed.positions_without_invested} títulos`} sem valor aplicado informado.`),
        yearly > 0 && h("p", { class: "muted" }, `Pelo dividend yield atual, cerca de ${money(yearly)} por ano em proventos${silent > 0 ? `, sem contar ${money(silent)} em ativos sem esse dado` : ""}. Não é garantia.`),
        key === "market" && h("p", { class: "muted" }, "Selo AUVP, do melhor para o pior: ", SEALS.join(", "), ". ", away("https://analitica.auvp.com.br/rankings/viabilidade?classification=blue", "Ver o ranking do selo"), "."));
    }).filter(Boolean);
    result.replaceChildren(...(sections.length ? sections : [empty("Nenhum investimento encontrado.")]));
  }
  update();
  const save = h("button", { type: "button", class: "with-icon", onclick: () => download(positionsCsv(positions), `investimentos-${todayIso()}.csv`) }, icon("download"), "Exportar CSV");
  return [
    h("div", { class: "filters" }, search, !narrow.matches && save),
    result,
    places.length === 1 && h("p", { class: "muted" }, `Tudo em ${places[0].replace(/\.$/, "")}.`),
    narrow.matches && h("div", { class: "after-list" }, save),
    !marketAvailable && h("p", { class: "muted" }, "Selo e indicadores indisponíveis: a Analítica não respondeu ou não está ligada."),
  ].filter(Boolean);
}

export const renderMaturities = ({ investments: { upcoming_maturities: items = [] } }) =>
  items.length
    ? list(items.map((item) => ({ name: item.name, note: `${fullDay(item.due_date)}, ${item.institution}`, value: money(item.balance) })))
    : empty("Nenhum vencimento próximo.");

export const renderCommunity = ({ community: { topics = [] } }) =>
  topics.length
    ? list(topics.slice(0, 6).map((item) => ({ name: link(item.url, item.title), note: [item.author, item.dateLabel].filter(Boolean).join(", ") })))
    : empty("Nada novo para ler.");

export function renderLives({ lives: { dates = [] } }) {
  const today = todayIso();
  const next = dates.filter((item) => item.date >= today && item.kind !== "recorded").sort((a, b) => a.date.localeCompare(b.date));
  return next.length
    ? list(next.map((item) => ({ name: LIVE_TYPES[item.type] ?? String(item.type).replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase()), value: `${day(item.date)}${item.startTime ? ` ${item.startTime}` : ""}` })))
    : empty("Nenhuma live marcada até o fim do mês.");
}
