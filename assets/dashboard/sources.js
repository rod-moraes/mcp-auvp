/**
 * Dados para os gráficos. Cada fonte diz de que seções precisa, que escolhas
 * oferece e como vira um quadro (`frame`), que charts.js sabe desenhar. Os tipos
 * de gráfico saem do próprio quadro: uma fonte nova já ganha todos os que servem.
 *
 * `options` são escolhas ({ key, label, choices }) ou ativos ({ codes: máximo }).
 * `pick` é o que vai no pedido ao servidor; `best` é o tipo inicial.
 */
import { className, planBase, targetClasses } from "./finance.js";
import { NO_BUDGET, overBudget } from "./insights.js";
import { actions, isNow, state } from "./state.js";
import { capital, day, fullDay, known, money, monthName, percent, total } from "./ui.js";

const parse = (value) => (typeof value === "string" ? Number.parseFloat(value.replace(",", ".")) : value);
const real = (value) => (known(parse(value)) ? parse(value) : undefined);
const codesOf = (options) => String(options.codes ?? "").split(" ").filter(Boolean);
const nameOf = (options, source, key) => source.options.find((item) => item.key === key).choices.find(([value]) => value === options[key])?.[1] ?? "";
/** O mês atual ainda não acabou: sem dizer isso, ele parece um mês barato. */
const monthRow = (month) => { const partial = month === state.currentMonth; return { month, label: monthName(month, "short"), title: `${capital(monthName(month))}${partial ? ", até agora" : ""}`, selected: month === state.month, partial }; };
const unfinished = (rows) => (rows.some((row) => row.partial) ? `${capital(monthName(state.currentMonth).split(" ")[0])} ainda não terminou.` : undefined);
const toMonth = { pick: ({ month }) => actions.goTo(month), pickLabel: "Ver este mês" };
const toList = (filter) => ({ pick: (row) => actions.explore(filter(row)), pickLabel: "Ver transações" });
const SPAN = { key: "span", label: "Período", choices: [["6", "6 meses"], ["12", "12 meses"], ["24", "24 meses"]], initial: "12" };
const spending = (budgets) => (budgets ?? []).filter((item) => item.kind !== "SAVINGS");

/** Uma parcela pode contar neste mês e ter data do próximo. */
const outside = (value) => (value > 1 ? `Mais ${money(value)} contam neste mês com data fora destes dias, como parcelas a vencer.` : undefined);

/** Laranja é gasto e azul é investido em todo o painel: a cor do outro assunto só entra por último. */
const SPENT = [2, 3, 4, 5, 6, 1];
const ASSETS = [1, 3, 4, 5];
const LOOSE = new Set(["Sem categoria", "Sem nome"]);

const MINE = "Meu dinheiro";
const WEALTH = "Meu patrimônio";
const MARKET = "Mercado e ativos";

export const SOURCES = {
  // ---------- dinheiro ----------
  flow: {
    name: "Renda, gastos e investido", about: "Mês a mês, os três juntos.",
    also: [
      { key: "spent", name: "Gastos por mês", about: "Quanto você gastou em cada mês.", words: "despesas histórico pior mês último ano", options: { show: "spent" } },
      { key: "invested", name: "Investido por mês", about: "Quanto você aportou em cada mês.", words: "aporte aportes poupança guardei", options: { show: "invested" } },
      { key: "left", name: "Sobra por mês", about: "Renda menos gastos e aportes, mês a mês.", words: "sobrou faltou saldo", options: { show: "left" } },
    ],
    words: "colunas linhas fluxo de caixa sobra quanto ganhei gastei rendi salário poupança", group: MINE, needs: ["history"], best: "columns",
    options: [
      { key: "show", label: "Mostrar", choices: [["all", "Renda, gastos e investido"], ["split", "Para onde foi a renda"], ["spent", "Só gastos"], ["income", "Só renda"], ["invested", "Só investido"], ["left", "Sobra do mês"], ["rate", "Parte da renda investida"]] },
      SPAN,
    ],
    title: (options) => ({ all: "Renda, gastos e investido", split: "Para onde foi a renda", spent: "Gastos por mês", income: "Renda por mês", invested: "Investido por mês", left: "Sobra por mês", rate: "Parte da renda investida" })[options.show],
    frame({ history: { months = [] } }, { show, span }) {
      const rows = months.slice(-Number(span)).map((item) => {
        const [income, spent, invested] = [item.income || 0, item.expense || 0, item.contributions || 0];
        return { ...monthRow(item.reference_month.slice(0, 7)), income, spent, invested, left: income - spent - invested, rate: income > 0 ? (invested / income) * 100 : undefined };
      });
      const series = {
        income: { key: "income", name: "Renda", color: 0 }, spent: { key: "spent", name: "Gastos", color: 2 }, invested: { key: "invested", name: "Investido", color: 1 },
        left: { key: "left", name: "Sobra", color: 0 }, rate: { key: "rate", name: "Investido", color: 1 },
      };
      const shown = { all: ["income", "spent", "invested"], split: ["spent", "invested", "left"] }[show] ?? [show];
      return { shape: "time", unit: show === "rate" ? "percent" : "money", rows, series: shown.map((key) => series[key]), stack: show === "split", whole: "Renda", ...toMonth,
        note: [unfinished(rows), show === "split" && rows.some((row) => row.left < 0) && "Quando falta dinheiro, a coluna passa da renda do mês."].filter(Boolean).join(" ") || undefined };
    },
  },
  budgets: {
    name: "Orçamentos mês a mês", about: "Como cada orçamento de gasto evoluiu.", words: "evolução categoria histórico custos fixos conforto prazeres empilhado colunas linhas mapa de calor", group: MINE, needs: ["budgethistory", "history"], best: "stack",
    options: [{ ...SPAN, choices: SPAN.choices.slice(0, 2), initial: "6" }], pick: ({ span }) => span,
    title: () => "Orçamentos mês a mês",
    frame({ budgethistory: { months = [] }, history }, { span }) {
      const names = [...new Set(months.flatMap((item) => spending(item.budgets).map((budget) => budget.name)))];
      // Mais orçamentos do que cores: os que sobram entram somados, nunca somem.
      const own = names.length > 6 ? names.slice(0, 5) : names;
      const expense = new Map((history.months ?? []).map((item) => [item.reference_month.slice(0, 7), item.expense]));
      const rows = months.slice(-Number(span)).map((item) => {
        const row = monthRow(item.month);
        row.other = 0;
        for (const budget of spending(item.budgets)) {
          if (own.includes(budget.name)) row[`b${own.indexOf(budget.name)}`] = budget.amountSpent || 0;
          else row.other += budget.amountSpent || 0;
        }
        const rest = (expense.get(item.month) ?? 0) - total(spending(item.budgets), (budget) => budget.amountSpent);
        row.none = rest > 1 ? rest : 0;
        return row;
      });
      return {
        shape: "time", unit: "money", stack: true, color: 2, rows, note: unfinished(rows), ...toMonth,
        series: [...own.map((name, index) => ({ key: `b${index}`, name, color: SPENT[index] })), ...(own.length < names.length ? [{ key: "other", name: "Outros orçamentos", color: SPENT[5] }] : []), ...(rows.some((row) => row.none) ? [{ key: "none", name: "Sem orçamento", color: 0 }] : [])],
      };
    },
  },
  budget: {
    name: "Gastos por orçamento", about: "O mês, contra o limite de cada um.", words: "meta limite estourou custos fixos conforto prazeres pizza rosca barras", group: MINE, month: true, needs: ["budget"], optional: ["summary"], best: "bars", options: [],
    title: () => "Gastos por orçamento",
    frame({ budget: { budgets }, summary }) {
      const own = spending(budgets);
      const over = new Set(overBudget(budgets).map((item) => item.name));
      const rest = (summary?.current?.expenses ?? 0) - total(own, (item) => item.amountSpent);
      return {
        shape: "parts", group: "budget", unit: "money", whole: true, color: 2, label: "Orçamento", valueName: "Gasto", goalName: "Limite",
        rows: [
          ...own.map((item) => ({
            name: item.name, value: item.amountSpent || 0, goal: item.amountToSpent, pick: true, budget: item.name,
            note: item.amountToSpent > 0 ? `${over.has(item.name) ? "passou: " : ""}${percent((item.amountSpent / item.amountToSpent) * 100)} do limite de ${money(item.amountToSpent)}` : "sem limite",
          })),
          ...(rest > 1 ? [{ name: "Sem orçamento", value: rest, pick: true, budget: NO_BUDGET }] : []),
        ],
        ...toList(({ budget }) => ({ budget, kind: "out" })),
      };
    },
  },
  spend: {
    name: "Gastos por categoria, lugar ou conta", about: "Onde o dinheiro do mês mais foi.", words: "estabelecimento loja mercado cartão onde gastei maiores pizza rosca blocos barras", group: MINE, month: true, needs: ["breakdown"], best: "bars",
    options: [{ key: "by", label: "Separar por", choices: [["category", "Categoria"], ["place", "Lugar"], ["account", "Conta ou cartão"]] }],
    title: ({ by }) => ({ category: "Gastos por categoria", place: "Gastos por lugar", account: "Gastos por conta ou cartão" })[by],
    frame({ breakdown }, { by }) {
      return {
        shape: "parts", group: `spend-${by}`, unit: "money", whole: true, color: 2, label: { category: "Categoria", place: "Lugar", account: "Conta" }[by], valueName: "Gasto",
        rows: (breakdown[by] ?? []).map((item) => ({ name: item.name, value: item.value, note: `${item.count} ${item.count === 1 ? "transação" : "transações"}`, pick: by !== "category" })),
        ...toList((row) => ({ [by === "place" ? "text" : "account"]: row.name, kind: "out" })),
        none: "Nenhum gasto neste mês.", note: breakdown.partial ? "Mês com transações demais: entraram as mil mais recentes." : undefined,
      };
    },
  },
  trend: {
    name: "Categorias mês a mês", about: "As que mais pesam, nos últimos seis meses.", words: "evolução categoria lugar histórico aumentou diminuiu empilhado linhas mapa de calor", group: MINE, needs: ["trend"], best: "heat",
    options: [{ key: "by", label: "Separar por", choices: [["category", "Categoria"], ["place", "Lugar"], ["account", "Conta ou cartão"]] }],
    title: ({ by }) => ({ category: "Categorias mês a mês", place: "Lugares mês a mês", account: "Contas e cartões mês a mês" })[by],
    frame({ trend: { months = [] } }, { by }) {
      const sums = new Map();
      for (const month of months) for (const item of month[by] ?? []) sums.set(item.name, (sums.get(item.name) ?? 0) + item.value);
      const names = [...sums].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name]) => name);
      const rows = months.map((month) => {
        const row = monthRow(month.month);
        names.forEach((name, index) => { row[`v${index}`] = month[by].find((item) => item.name === name)?.value ?? 0; });
        row.rest = total((month[by] ?? []).filter((item) => !names.includes(item.name)), (item) => item.value);
        return row;
      });
      return {
        shape: "time", unit: "money", stack: true, color: 2, rows: names.length ? rows : [], none: "Nenhum gasto nestes meses.", note: unfinished(rows), ...toMonth,
        series: [...names.map((name, index) => ({ key: `v${index}`, name, color: LOOSE.has(name) ? 0 : SPENT[index] })), ...(rows.some((row) => row.rest > 0) ? [{ key: "rest", name: "Outros", color: 0 }] : [])],
      };
    },
  },
  daily: {
    name: "Gastos por dia", about: "Cada dia do mês, em calendário, colunas ou somando.", words: "mapa de calor calendário diário acumulado hoje ontem", group: MINE, month: true, needs: ["daily"], optional: ["summary"], best: "calendar", options: [],
    title: () => "Gastos por dia",
    frame: ({ daily: { days = [] }, summary }) => ({
      shape: "days", unit: "money", color: 2, none: "Nenhum gasto neste mês.", note: outside((summary?.current?.expenses ?? 0) - total(days, (item) => item.total)), rows: [...days].map((item) => ({ date: String(item.date).slice(0, 10), value: item.total || 0 })).sort((a, b) => a.date.localeCompare(b.date)),
      ...toList(({ date }) => ({ date, kind: "out" })), pickLabel: "Ver transações do dia",
    }),
  },
  weekday: {
    name: "Gasto por dia da semana", about: "Quanto sai em um domingo, segunda ou sábado comum.", words: "fim de semana sábado domingo média típico", group: MINE, month: true, typical: true, needs: ["daily"], best: "columns", options: [],
    title: () => "Gasto típico por dia da semana",
    frame({ daily: { days = [], previous = [] } }) {
      const groups = Array.from({ length: 7 }, () => []);
      for (const item of [...days, ...previous]) groups[new Date(`${String(item.date).slice(0, 10)}T12:00:00Z`).getUTCDay()].push(item.total || 0);
      // A média de quatro ou cinco dias sobe com um aluguel só; o valor do meio, não.
      const middle = (list) => { const own = [...list].sort((a, b) => a - b); const at = own.length / 2; return own.length ? (own[Math.ceil(at) - 1] + own[Math.floor(at)]) / 2 : 0; };
      return {
        shape: "time", ordered: true, unit: "money", label: "Dia", series: [{ key: "value", name: "dia comum", color: 2 }],
        note: `Valor do meio dos dias de ${monthName(state.month).split(" ")[0]} e do mês anterior: um aluguel ou uma compra grande não distorce.`,
        rows: groups.map((list, index) => { const date = `2023-01-0${index + 1}`; return { label: day(date, { weekday: "short" }).replace(".", ""), title: capital(day(date, { weekday: "long" })), value: middle(list) }; }),
      };
    },
  },
  cascade: {
    name: "Da renda ao que sobrou", about: "O que cada orçamento tirou da renda do mês.", words: "cascata waterfall sobra para onde foi", group: MINE, month: true, needs: ["summary", "budget"], best: "cascade", options: [],
    title: () => "Da renda ao que sobrou",
    frame({ summary: { current = {} }, budget: { budgets } }) {
      const own = spending(budgets).filter((item) => item.amountSpent > 0).sort((a, b) => b.amountSpent - a.amountSpent);
      const { income = 0, expenses = 0, invested = 0 } = current;
      const rest = expenses - total(own, (item) => item.amountSpent);
      return {
        shape: "steps", unit: "money", label: "Passo",
        rows: [
          { name: isNow() ? "Renda até agora" : "Renda", value: income, total: true },
          ...own.map((item) => ({ name: item.name, value: -item.amountSpent, pick: true, budget: item.name })),
          ...(rest > 1 ? [{ name: "Sem orçamento", value: -rest, pick: true, budget: NO_BUDGET }] : []),
          ...(invested > 0 ? [{ name: "Investido", value: -invested, color: 1 }] : []),
          { name: income - expenses - invested < 0 ? "Faltou" : "Sobra", value: income - expenses - invested, total: true, color: income - expenses - invested < 0 ? "bad" : 0 },
        ],
        ...toList(({ budget }) => ({ budget, kind: "out" })),
      };
    },
  },
  // ---------- patrimônio ----------
  wealth: {
    name: "Do que tenho ao patrimônio", about: "Investimentos e contas, menos o que você deve.", words: "patrimônio líquido dívida quanto tenho", group: WEALTH, needs: ["networth"], best: "cascade", options: [],
    title: () => "Do que tenho ao patrimônio",
    frame({ networth: { netWorth, assets = {}, liabilities = {} } }) {
      // A AUVP manda as partes e o total juntos: o que não tem nome aqui sai da diferença.
      const parts = (group) => group.total ?? total(Object.values(group), (value) => value);
      const cards = liabilities.creditCards || 0;
      const owed = parts(liabilities) - cards;
      const [invested, accounts] = [assets.investments || 0, assets.accounts || 0];
      const rest = parts(assets) - invested - accounts;
      return {
        shape: "steps", unit: "money", label: "Passo",
        rows: [
          { name: "Investimentos", value: invested, color: 1 }, { name: "Contas", value: accounts, color: 1 }, ...(rest > 1 ? [{ name: "Reservas e outros saldos", value: rest, color: 1 }] : []),
          ...(cards ? [{ name: "Cartões", value: -cards }] : []), ...(owed > 1 ? [{ name: "Empréstimos e outras dívidas", value: -owed }] : []),
          { name: "Patrimônio líquido", value: netWorth, total: true },
        ],
      };
    },
  },
  holdings: {
    name: "Divisão dos investimentos", about: "Por classe, ativo, instituição ou ano de vencimento.", words: "carteira quanto tenho CDB tesouro ações FII corretora vencimento concentração pizza rosca blocos", group: WEALTH, needs: ["investments"], best: "donut",
    options: [{ key: "by", label: "Separar por", choices: [["class", "Classe"], ["asset", "Ativo"], ["place", "Instituição"], ["due", "Ano de vencimento"]] }],
    title: ({ by }) => ({ class: "Investimentos por classe", asset: "Investimentos por ativo", place: "Investimentos por instituição", due: "Quando a renda fixa vence" })[by],
    frame({ investments: { positions = [] } }, { by }) {
      const CLASSES = { renda_fixa: "Renda fixa", acoes: "Ações", fiis_reits: "FIIs e REITs", etfs: "ETFs", fundos: "Fundos", outros: "Outros investimentos" };
      const own = positions.filter((item) => (item.currency ?? "BRL") === "BRL" && item.balance > 0);
      const name = { class: (item) => CLASSES[className(item)], asset: (item) => (item.market ? item.code : item.name), place: (item) => item.institution, due: (item) => item.due_date && String(item.due_date).slice(0, 4) }[by];
      const sums = new Map();
      for (const item of own) { const key = name(item); if (key) sums.set(key, (sums.get(key) ?? 0) + item.balance); }
      const none = by === "due" ? "Nenhum título com vencimento." : "Nenhum investimento em reais.";
      if (by === "due") {
        return { shape: "time", ordered: true, unit: "money", label: "Ano", none, series: [{ key: "value", name: "vence", color: 1 }], rows: [...sums].sort().map(([year, value]) => ({ label: year, title: year, value })) };
      }
      return {
        shape: "parts", group: `holdings-${by}`, unit: "money", whole: true, color: 1, none, label: { class: "Classe", asset: "Ativo", place: "Instituição" }[by], rows: [...sums].map(([key, value]) => ({ name: key, value })),
        note: own.length < positions.length ? "Só investimentos em reais." : undefined,
      };
    },
  },
  allocation: {
    name: "Carteira contra o alvo", about: "Quanto cada classe tem e quanto deveria ter.", words: "meta diagrama do cerrado perfil alocação bitcoin cripto ações rebalancear longe do alvo falta", group: WEALTH, needs: ["investments"], optional: ["profile", "portfolio"], best: "bars", options: [],
    title: () => "Carteira contra o alvo",
    frame(data) {
      const plan = targetClasses(data);
      const whole = plan ? total(plan.classes, (item) => item.current) : 0;
      return {
        shape: "parts", unit: "percent", color: 1, label: "Classe", goalName: "Alvo", valueName: "Hoje", none: "Sem alvo: preencha o Diagrama do Cerrado ou o perfil de investidor.",
        rows: whole ? plan.classes.map((item) => {
          const gap = (item.target / 100) * whole - item.current;
          return { name: item.name, value: (item.current / whole) * 100, goal: item.target, note: `alvo ${percent(item.target)}, ${Math.abs(gap) < 1 ? "no alvo" : gap > 0 ? `faltam ${money(gap)}` : `${money(-gap)} acima`}` };
        }) : [],
        note: plan && `${planBase(plan)}. Alvo: ${plan.source}.`,
      };
    },
  },
  returns: {
    name: "Meus ativos contra o CDI", about: "Quanto cada ação, FII e ETF seu rendeu em 12 meses, com proventos.", words: "rentabilidade quanto rendeu carteira melhor pior retorno rendimento FII ganhei perdi", group: WEALTH, needs: ["returns"], best: "bars", options: [],
    title: () => "Meus ativos contra o CDI, 12 meses",
    frame: ({ returns: { assets = [], off } }) => ({
      shape: "parts", unit: "change", open: true, label: "Ativo", valueName: "12 meses", goalName: "CDI", none: off ? "Precisa do módulo Analítica, que está desligado neste servidor." : "Nenhuma ação, FII ou ETF nas suas contas conectadas.",
      rows: assets.map((item) => ({ name: item.code, value: item.own, goal: item.cdi, note: known(item.cdi) ? (item.own >= item.cdi ? "acima do CDI" : "abaixo do CDI") : undefined })),
      note: "Rentabilidade do ativo, com proventos reinvestidos. A sua depende de quando você comprou.",
    }),
  },
  // ---------- mercado ----------
  quotes: {
    name: "Comparar preços de ativos", about: "Até quatro ativos no mesmo gráfico, ou um só.", words: "linhas cotação ação FII ETF bitcoin cripto comparar rentabilidade subiu caiu histórico", group: MARKET, needs: ["quotes"], best: "line",
    options: [{ key: "codes", label: "Ativos (até 4)", codes: 4, initial: "BOVA11 IVVB11" }, { key: "span", label: "Período", choices: [["1m", "1 mês"], ["6m", "6 meses"], ["1y", "1 ano"], ["5y", "5 anos"], ["10y", "10 anos"], ["max", "Tudo"]], initial: "1y" }],
    pick: ({ codes, span }) => `${codes}:${span}`,
    title: (options) => (codesOf(options).length > 1 ? `${codesOf(options).join(", ")}: variação` : `Preço de ${options.codes}`),
    frame({ quotes: { series = [] } }, options) {
      const own = series.filter((item) => item.points.length > 1);
      const missing = codesOf(options).filter((code) => !own.some((item) => item.code === code));
      const compare = codesOf(options).length > 1;
      const long = ["5y", "10y", "max"].includes(options.span);
      const dates = [...new Set(own.flatMap((item) => item.points.map((point) => point.date)))].sort();
      // Comparar só vale do primeiro dia em que todos existem.
      const from = compare ? own.map((item) => item.points[0].date).sort().at(-1) : dates[0];
      const rows = dates.filter((date) => date >= from).map((date) => ({ date, label: long ? day(date, { month: "2-digit", year: "2-digit" }) : day(date), title: fullDay(date) }));
      const at = new Map(rows.map((row) => [row.date, row]));
      own.forEach((item, index) => {
        const base = item.points.find((point) => point.date >= from)?.close;
        for (const { date, close } of item.points) if (at.has(date)) at.get(date)[`v${index}`] = compare ? (close / base - 1) * 100 : close;
      });
      // Feriado em um país só: vale o último preço, em vez de um buraco na linha.
      if (compare) rows.forEach((row, index) => own.forEach((_, position) => { row[`v${position}`] ??= rows[index - 1]?.[`v${position}`]; }));
      return {
        shape: "time", unit: compare ? "change" : "price", open: true, label: "Dia", rows, none: "Nenhum preço para esse código no período.",
        series: own.map((item, index) => ({ key: `v${index}`, name: item.code, color: ASSETS[Math.max(0, codesOf(options).indexOf(item.code))] })),
        note: [missing.length && own.length && `Sem preço para ${missing.join(" e ")}.`, compare && rows.length && `Variação do preço desde ${fullDay(from)}, sem proventos.`].filter(Boolean).join(" ") || undefined,
      };
    },
  },
  versus: {
    name: "Ativo contra CDI, IPCA e bolsa", about: "Rentabilidade com proventos, mês a mês.", words: "comparar rendimento benchmark ibovespa ifix inflação quanto rendeu", group: MARKET, needs: ["versus"], best: "line",
    options: [
      { key: "codes", label: "Ativo", codes: 1, initial: "BOVA11" }, { key: "span", label: "Período", choices: [["1", "1 ano"], ["3", "3 anos"], ["5", "5 anos"], ["10", "10 anos"]] },
      { key: "with", label: "Comparar com", choices: [["cdi", "CDI"], ["ipca", "IPCA"], ["ibov", "Ibovespa"], ["ifix", "IFIX"], ["all", "Todos"]] },
    ],
    pick: ({ codes, span }) => `${codes}:${span}`, title(options) { return `${options.codes} contra ${options.with === "all" ? "CDI, IPCA e bolsa" : nameOf(options, this, "with")}`; },
    frame: ({ versus: { months = [] } }, options) => ({
      shape: "time", unit: "change", open: true, label: "Mês", none: "Sem histórico para esse código.",
      rows: months.map((item) => ({ ...item, label: day(item.date, { month: "2-digit", year: "2-digit" }), title: capital(monthName(String(item.date).slice(0, 7))) })),
      series: [["own", options.codes, 1], ["cdi", "CDI", 3], ["ipca", "IPCA", 5], ["ibov", "Ibovespa", 4], ["ifix", "IFIX", 6]].map(([key, name, color]) => ({ key, name, color }))
        .filter((item) => (item.key === "own" || options.with === "all" || options.with === item.key) && months.some((row) => known(row[item.key]))),
      note: `${options.codes} com proventos reinvestidos; Ibovespa e IFIX já incluem os deles.`,
    }),
  },
  indicator: {
    name: "Indicador ano a ano", about: "DY, P/L, P/VP, ROE ou margem, de até quatro ativos.", words: "dividend yield fundamentos análise comparar valuation", group: MARKET, needs: ["indicator"], best: "columns",
    options: [{ key: "codes", label: "Ativos (até 4)", codes: 4, initial: "ITUB4 BBAS3" }, { key: "show", label: "Indicador", choices: [["dividend_yield", "Dividend yield"], ["p_l", "P/L"], ["p_vp", "P/VP"], ["roe", "ROE"], ["margem_liquida", "Margem líquida"]] }],
    pick: ({ codes, show }) => `${codes}:${show}`, title(options) { return `${nameOf(options, this, "show")} de ${codesOf(options).join(", ")}`; },
    frame({ indicator }, options) {
      const codes = codesOf(options);
      const years = [...new Set(codes.flatMap((code) => Object.keys(indicator[code] ?? {})))].sort();
      const rows = years.map((year) => ({ label: year, title: year, ...Object.fromEntries(codes.map((code, index) => [`v${index}`, real(indicator[code]?.[year]?.[options.show])])) }));
      const series = codes.map((code, index) => ({ key: `v${index}`, name: code, color: ASSETS[index] })).filter((item) => rows.some((row) => known(row[item.key])));
      return { shape: "time", open: true, places: 2, unit: ["p_l", "p_vp"].includes(options.show) ? "number" : "percent", label: "Ano", none: "A Analítica não tem este indicador para esses ativos.", rows: series.length ? rows : [], series };
    },
  },
  results: {
    name: "Receita e lucro de uma empresa", about: "Resultado anual, para ver se ela cresce.", words: "DRE balanço faturamento crescimento fundamentos", group: MARKET, needs: ["results"], best: "columns",
    options: [{ key: "codes", label: "Empresa", codes: 1, initial: "WEGE3" }], pick: ({ codes }) => codes, title: ({ codes }) => `Receita e lucro de ${codes}`,
    frame({ results: { revenue = [], profit = [] } }) {
      const years = [...new Set([...revenue, ...profit].map((item) => String(item.date)))].sort();
      const at = (list, year) => real(list.find((item) => String(item.date) === year)?.value);
      return {
        shape: "time", unit: "big", open: true, label: "Ano", none: "Sem resultado para esse código. Fundos e ETFs não têm receita e lucro.",
        rows: years.map((year) => ({ label: year.slice(0, 4), title: year.slice(0, 10), revenue: at(revenue, year), profit: at(profit, year) })),
        series: [{ key: "revenue", name: "Receita líquida", color: 1 }, { key: "profit", name: "Lucro líquido", color: 3 }],
      };
    },
  },
  dividends: {
    name: "Proventos de um ativo", about: "Quanto pagou por cota ou ação, ano a ano.", words: "dividendos JCP renda passiva yield", group: MARKET, needs: ["dividends"], best: "columns",
    options: [{ key: "codes", label: "Ativo", codes: 1, initial: "ITSA4" }, { key: "show", label: "Mostrar", choices: [["dividend", "Valor em reais"], ["dy", "Dividend yield"]] }],
    pick: ({ codes }) => codes, title: ({ codes, show }) => `${show === "dy" ? "Dividend yield" : "Proventos"} de ${codes}`,
    frame: ({ dividends: { history = [] } }, { show }) => ({
      shape: "time", ordered: true, open: true, unit: show === "dy" ? "percent" : "price", places: 2, label: "Ano", none: "Nenhum provento registrado para esse código.",
      series: [{ key: "value", name: show === "dy" ? "dividend yield" : "por cota ou ação", color: 1 }],
      rows: history.map((item) => ({ label: String(item.date).replace("Últ. 12M", "12m"), title: String(item.date).replace("Últ. 12M", "Últimos 12 meses"), value: real(item[show]) })),
    }),
  },
  map: {
    name: "Mapa de ativos", about: "Cruza preço e retorno: os seus ou os maiores da bolsa.", words: "dispersão barato caro P/VP P/L dividend yield ROE comparar minhas ações", group: MARKET, needs: ["investments"], optional: ["seal"], best: "scatter",
    options: [
      { key: "who", label: "Ativos", choices: [["mine", "Os meus"], ["big", "Maiores da bolsa e os meus"]] },
      { key: "x", label: "Horizontal", choices: [["p_vp", "P/VP"], ["p_l", "P/L"]] }, { key: "y", label: "Vertical", choices: [["dividend_yield", "Dividend yield"], ["roe", "ROE"]] },
    ],
    title(options) { return `${nameOf(options, this, "y")} e ${nameOf(options, this, "x")}`; },
    frame({ investments: { positions = [] }, seal }, options) {
      const mine = new Map(positions.filter((item) => item.market).map((item) => [item.code, item.market]));
      const list = [...mine].map(([name, market]) => ({ name, own: true, ...market }));
      if (options.who === "big") {
        // PETR3 e PETR4 são a mesma empresa: um ponto só.
        const seen = new Set(list.map((item) => item.name.slice(0, 4)));
        for (const item of seal?.assets ?? []) if (!seen.has(item.code.slice(0, 4))) { seen.add(item.code.slice(0, 4)); list.push({ name: item.code, ...item.indicators }); }
      }
      return {
        shape: "points", open: true, none: "Nenhum ativo seu tem esses indicadores.",
        x: { name: nameOf(options, this, "x"), unit: "number" }, y: { name: nameOf(options, this, "y"), unit: "percent" },
        rows: list.map((item) => ({ name: item.name, own: item.own, x: real(item[options.x]), y: real(item[options.y]) })).filter((item) => known(item.x) && known(item.y)),
        note: "Indicadores da Analítica. Não é recomendação.",
      };
    },
  },
  indices: {
    name: "Índices no dia", about: "Quanto cada índice subiu ou caiu.", words: "ibovespa ifix S&P nasdaq dólar bolsa hoje", group: MARKET, needs: ["market"], best: "bars", options: [],
    title: () => "Índices no dia",
    frame({ market: { indices = [] } }) {
      const main = ["IBOV", "IFIX", "SMLL", "IDIV", "SPX", "IXIC", "DJI"].map((code) => indices.find((item) => item.code === code)).filter(Boolean);
      return { shape: "parts", unit: "change", places: 2, open: true, label: "Índice", valueName: "Variação", rows: (main.length > 2 ? main : indices.slice(0, 8)).filter((item) => known(item.variation)).map((item) => ({ name: item.code, note: item.name, value: item.variation })) };
    },
  },
  etf: {
    name: "O que tem dentro de um ETF", about: "Os maiores ativos, os setores ou os países.", words: "composição carteira BOVA11 IVVB11 setores pizza rosca blocos", group: MARKET, needs: ["etf"], best: "treemap",
    options: [{ key: "codes", label: "ETF", codes: 1, initial: "BOVA11" }, { key: "by", label: "Separar por", choices: [["holdings", "Ativo"], ["sectors", "Setor"], ["countries", "País"]] }],
    pick: ({ codes, by }) => `${codes}:${by}`, title: ({ codes, by }) => ({ holdings: `Maiores ativos do ${codes}`, sectors: `Setores do ${codes}`, countries: `Países do ${codes}` })[by],
    frame: ({ etf: { parts = [] } }, { by }) => ({
      shape: "parts", group: `etf-${by}`, unit: "percent", open: true, whole: true, color: 1, label: { holdings: "Ativo", sectors: "Setor", countries: "País" }[by], valueName: "Peso", none: "Sem a composição desse código. Use um ETF, como BOVA11.",
      rows: parts.map((item) => ({ name: item.name, value: real(item.value) })).filter((item) => item.value > 0),
    }),
  },
};

export const initialOptions = (key) => Object.fromEntries(SOURCES[key].options.map((item) => [item.key, item.initial ?? item.choices[0][0]]));
/** Opção salva por uma versão antiga, ou editada à mão, volta ao padrão em vez de quebrar. */
export function cleanOptions(key, options = {}) {
  const base = initialOptions(key);
  for (const item of SOURCES[key].options) {
    const value = options[item.key];
    if (item.codes) { const codes = parseCodes(value, item.codes); if (codes) base[item.key] = codes; } else if (item.choices.some(([choice]) => choice === value)) base[item.key] = value;
  }
  return base;
}
/** "wege3, itub4" vira "WEGE3 ITUB4"; `undefined` se nada ali parece um código. */
export function parseCodes(text, most) {
  const codes = [...new Set(String(text ?? "").toUpperCase().split(/[\s,;/]+/).filter((code) => /^[A-Z0-9.]{2,12}$/.test(code)))].slice(0, most);
  return codes.length ? codes.join(" ") : undefined;
}
