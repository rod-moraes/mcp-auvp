// Textos vêm da AUVP: entram sempre como texto, nunca como HTML.
const $ = (id) => document.getElementById(id);
const main = $("main");
const SVG = "http://www.w3.org/2000/svg";

const state = {
  month: undefined,
  currentMonth: undefined,
  hidden: localStorage.getItem("ocultar") === "1",
  tab: "geral",
  sort: { key: "balance", down: true },
};
/** Aumenta a cada troca de tela, para descartar respostas atrasadas. */
let view = 0;

// ---------- formatos ----------
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const known = (value) => typeof value === "number" && Number.isFinite(value);
const money = (value, currency = "BRL") => {
  if (!known(value)) return "—";
  if (state.hidden) return "••••";
  return currency === "BRL"
    ? brl.format(value)
    : new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);
};
const percent = (value) => (known(value) ? `${decimal.format(Math.round(value * 10) / 10)}%` : "—");
const day = (value, options = { day: "2-digit", month: "2-digit" }) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T12:00:00Z`).toLocaleDateString("pt-BR", {
        timeZone: "UTC",
        ...options,
      })
    : "—";
const fullDay = (value) => day(value, { day: "2-digit", month: "2-digit", year: "numeric" });
const monthName = (month, style = "long") =>
  day(`${month}-01`, { month: style, ...(style === "long" ? { year: "numeric" } : {}) }).replace(".", "");
const shift = (month, delta) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
};
const total = (items, pick) => items.reduce((sum, item) => sum + (pick(item) || 0), 0);

const INVESTMENT_TYPES = {
  EQUITY: "Ações e FIIs",
  ETF: "ETFs",
  FIXED_INCOME: "Renda fixa",
  MUTUAL_FUND: "Fundos",
  SECURITY: "Previdência",
  COE: "COE",
};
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

const LIVE_TYPES = { "atualizacao-de-mercado": "Atualização de mercado" };

// ---------- DOM ----------
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child !== undefined && child !== null && child !== false));
  return node;
}
function s(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
function sized(node, property, value) {
  node.style[property] = value;
  return node;
}
/** Só links da AUVP viram links. */
function link(url, text) {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol === "https:" && hostname.endsWith(".auvp.com.br")) {
      return h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, text);
    }
  } catch {
    // Endereço inválido: mostra só o texto.
  }
  return h("span", {}, text);
}
const empty = (text) => h("p", { class: "state" }, text);

function table(columns, items, { caption } = {}) {
  return h(
    "div",
    { class: "scroll" },
    h(
      "table",
      { "aria-label": caption },
      h("thead", {}, h("tr", {}, columns.map((column) => h("th", { class: column.num && "num", scope: "col" }, column.head ?? column.label)))),
      h("tbody", {}, items.map((item) => h("tr", {}, columns.map((column) => h("td", { class: column.num && "num" }, column.cell(item)))))),
    ),
  );
}
const list = (items) =>
  h("ul", { class: "list" }, items.map(({ name, note, value }) =>
    h("li", {}, h("span", { class: "name" }, name, note && h("small", {}, note)), h("span", { class: "num" }, value ?? "")),
  ));

const tooltip = $("tooltip");
function showTip(target, title, lines) {
  tooltip.replaceChildren(
    h("div", {}, title),
    ...lines.map(({ color, value, label }) =>
      h("div", { class: "line" }, sized(h("i"), "background", color), h("strong", {}, value), h("span", {}, label)),
    ),
  );
  tooltip.hidden = false;
  const box = target.getBoundingClientRect();
  const { width, height } = tooltip.getBoundingClientRect();
  const left = Math.min(Math.max(8, box.left + box.width / 2 - width / 2), innerWidth - width - 8);
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${Math.max(8, box.top - height - 8)}px`;
}
const hideTip = () => { tooltip.hidden = true; };

// ---------- gráficos ----------
function niceStep(max) {
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((step) => step >= raw);
}

/** Colunas agrupadas: até duas séries, no mesmo eixo. */
function columns(points, series, { caption, first }) {
  const holder = h("div");
  const draw = () => {
    const width = holder.clientWidth;
    if (!width) return;
    const height = 220;
    const left = state.hidden ? 0 : 52;
    const bottom = 24;
    const plot = height - bottom - 8;
    const max = Math.max(1, ...points.flatMap((point) => point.values));
    const step = niceStep(max);
    const top = Math.ceil(max / step) * step;
    const y = (value) => 8 + plot - (Math.max(0, value) / top) * plot;
    const band = (width - left) / points.length;
    const bar = Math.min(24, Math.max(2, (band * 0.7 - 2 * (series.length - 1)) / series.length));
    const group = bar * series.length + 2 * (series.length - 1);
    const every = Math.ceil(44 / band);
    const svg = s("svg", { viewBox: `0 0 ${width} ${height}`, height, role: "group", "aria-label": caption });

    for (let tick = 0; tick <= top + step / 2; tick += step) {
      svg.append(s("line", { class: "grid", x1: left, x2: width, y1: y(tick), y2: y(tick) }));
      if (!state.hidden) svg.append(s("text", { x: left - 8, y: y(tick) + 4, "text-anchor": "end" }, compact.format(tick)));
    }
    points.forEach((point, index) => {
      const x = left + band * index;
      point.values.forEach((value, serie) => {
        if (!(value > 0)) return;
        const barX = x + (band - group) / 2 + serie * (bar + 2);
        const barY = y(value);
        const radius = Math.min(4, bar / 2, y(0) - barY);
        svg.append(s("path", {
          fill: series[serie].color,
          d: `M${barX} ${y(0)}V${barY + radius}Q${barX} ${barY} ${barX + radius} ${barY}H${barX + bar - radius}Q${barX + bar} ${barY} ${barX + bar} ${barY + radius}V${y(0)}Z`,
        }));
      });
      if (index % every === 0) {
        svg.append(s("text", { x: x + band / 2, y: height - 6, "text-anchor": "middle" }, point.label));
      }
      const lines = series.map((serie, position) => ({ color: serie.color, value: money(point.values[position]), label: serie.name }));
      const hit = s("rect", {
        class: "band", x, y: 0, width: band, height: height - bottom, tabindex: 0, role: "img",
        "aria-label": `${point.title}: ${lines.map((line) => `${line.label} ${line.value}`).join(", ")}`,
      });
      for (const event of ["pointerenter", "focus"]) hit.addEventListener(event, () => showTip(hit, point.title, lines));
      for (const event of ["pointerleave", "blur"]) hit.addEventListener(event, hideTip);
      svg.append(hit);
    });
    holder.replaceChildren(svg);
  };
  new ResizeObserver(draw).observe(holder);

  return [
    series.length > 1 &&
      h("div", { class: "legend" }, series.map((serie) => h("span", {}, sized(h("i"), "background", serie.color), serie.name))),
    holder,
    h("details", {}, h("summary", {}, "Ver em tabela"), table(
      [
        { label: first, cell: (point) => point.title },
        ...series.map((serie, index) => ({ label: serie.name, num: true, cell: (point) => money(point.values[index]) })),
      ],
      points,
      { caption },
    )),
  ].filter(Boolean);
}

function bars(items) {
  const max = Math.max(...items.map((item) => item.size), 0) || 1;
  return h("div", { class: "bars" }, items.map((item) =>
    h("div", { class: "bar" },
      h("div", { class: "row" }, h("span", {}, item.name, " ", h("small", {}, item.note ?? "")), h("span", { class: "num" }, item.value)),
      h("div", { class: "plot" }, item.size > 0 && sized(h("div", { class: "fill" }), "width", `${(item.size / max) * 100}%`)),
    ),
  ));
}

// ---------- seções ----------
const sum = (label, value, note) =>
  h("div", { class: "tile" }, h("div", { class: "label" }, label), h("div", { class: "value" }, value), note && h("div", { class: "note" }, note));

function change(current, previous, upIsGood) {
  if (!known(current) || !known(previous) || !previous) return undefined;
  const delta = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.abs(delta) < 0.05) return "igual ao mês anterior";
  return h("span", { class: delta > 0 === upIsGood ? "good" : "bad" }, `${delta > 0 ? "▲ +" : "▼ −"}${percent(Math.abs(delta))} ante o mês anterior`);
}

function renderSummary({ current, previous }) {
  return h("div", { class: "tiles" },
    sum("Renda", money(current.income), change(current.income, previous.income, true)),
    sum("Gastos", money(current.expenses), change(current.expenses, previous.expenses, false)),
    sum("Investido", money(current.invested), known(current.investedPercentOfIncome) ? `${percent(current.investedPercentOfIncome)} da renda` : undefined),
    sum("Sobra do mês", money(current.remaining)),
  );
}

function renderNetWorth({ netWorth, assets = {}, liabilities = {}, dataAsOf = {} }) {
  const parts = [
    ["Investimentos", assets.investments], ["Contas", assets.accounts], ["Reservas", assets.reserves],
    ["Aplicação automática", assets.automaticallyInvested], ["Crédito em cartão", assets.cardCredits],
    ["Cartões", -liabilities.creditCards], ["Empréstimos", -liabilities.loans],
    ["Financiamentos", -liabilities.financings], ["Cheque especial", -liabilities.overdraft],
  ].filter(([, value]) => value);
  return [
    h("div", { class: "hero" }, money(netWorth)),
    h("p", { class: "muted" }, dataAsOf.oldest ? fullDay(dataAsOf.oldest) === fullDay(dataAsOf.newest) ? `Dados de ${fullDay(dataAsOf.newest)}` : `Dados de ${fullDay(dataAsOf.oldest)} a ${fullDay(dataAsOf.newest)}` : ""),
    list(parts.map(([name, value]) => ({ name, value: money(value) }))),
  ];
}

const renderCashflow = ({ months = [] }) =>
  columns(
    months.map((item) => ({
      label: monthName(item.reference_month.slice(0, 7), "short"),
      title: monthName(item.reference_month.slice(0, 7)),
      values: [item.income, item.expense],
    })),
    [{ name: "Renda", color: "var(--series-1)" }, { name: "Gastos", color: "var(--series-2)" }],
    { caption: "Renda e gastos por mês", first: "Mês" },
  );

const renderAccounts = ({ accounts = [] }) =>
  accounts.length
    ? list(accounts.map((item) => ({ name: item.name, note: item.lastSyncedAt && `Atualizada em ${fullDay(item.lastSyncedAt)}`, value: money(item.balance, item.currency) })))
    : empty("Nenhuma conta conectada.");

function renderCards({ cards = [] }) {
  if (!cards.length) return empty("Nenhum cartão conectado.");
  const status = { CLOSED: "fechada", PAID: "paga", PARTIALLY_PAID: "paga em parte", OVERDUE: "vencida", OPEN: "aberta" };
  return list(cards.flatMap((card) => [
    {
      name: card.name,
      note: `Fatura aberta${known(card.availableLimit) ? `, limite livre de ${money(card.availableLimit)}` : ""}`,
      value: money(card.openBill?.projectedTotal ?? card.openBillAmount),
    },
    ...card.bills.slice(0, 1).map((bill) => ({
      name: h("span", { class: "muted" }, `Última fatura (${status[bill.status] ?? "fechada"})`),
      note: `Vencimento em ${fullDay(bill.dueDate)}`,
      value: money(bill.total),
    })),
  ]));
}

function renderBudget({ budgets = [], uncategorizedCount }) {
  return [
    h("div", { class: "bars" }, budgets.map((item) => {
      const saving = item.kind === "SAVINGS";
      const used = item.amountToSpent > 0 ? (item.amountSpent / item.amountToSpent) * 100 : item.amountSpent > 0 ? 100 : 0;
      const over = item.amountSpent > item.amountToSpent;
      const level = saving ? "" : over ? "critical" : used >= 80 ? "warning" : "";
      const left = item.amountToSpent - item.amountSpent;
      const note = saving
        ? left > 0 ? `faltam ${money(left)} para a meta` : "✓ meta atingida"
        : over ? `⚠ passou ${money(-left)}` : `${level ? "⚠ " : ""}restam ${money(left)}`;
      return h("div", { class: "bar meter" },
        h("div", { class: "row" },
          h("span", {}, item.name, " ", h("small", {}, `${percent(item.goal)} da renda`)),
          h("span", { class: "num" }, `${money(item.amountSpent)} de ${money(item.amountToSpent)}`)),
        h("div", { class: "plot", role: "meter", "aria-label": item.name, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.min(100, Math.round(used)), "aria-valuetext": `${percent(used)}, ${note}` },
          used > 0 && sized(h("div", { class: `fill ${level}` }), "width", `${Math.min(100, used)}%`)),
        h("div", { class: "row" }, h("small", {}, note), h("small", {}, percent(used))));
    })),
    uncategorizedCount > 0 && h("p", { class: "muted" }, `${uncategorizedCount} transações sem orçamento definido não entram nas barras.`),
  ].filter(Boolean);
}

const renderDaily = ({ days = [] }) =>
  days.length
    ? columns(
        days.map((item) => ({ label: day(item.date, { day: "2-digit" }), title: fullDay(item.date), values: [item.total] })),
        [{ name: "Gasto", color: "var(--series-1)" }],
        { caption: "Gastos por dia", first: "Dia" },
      )
    : empty("Nenhum gasto neste mês.");

const renderRecurrences = ({ recurrences = [] }) => {
  const active = recurrences.filter((item) => item.occurrence?.state !== "OUT_OF_RANGE");
  return active.length
    ? list(active.map((item) => ({ name: item.description, note: `Todo dia ${item.dayOfMonth}`, value: `${item.type === "CREDIT" ? "+" : "−"}${money(item.amount)}` })))
    : empty("Nenhuma recorrência cadastrada na AUVP.");
};

function renderTransactions(first) {
  const items = [...(first.transactions ?? [])];
  const month = state.month;
  const totalCount = first.pagination?.totalCount ?? items.length;
  let page = 1;
  let visible = 25;
  const search = h("input", { type: "search", placeholder: "Buscar por descrição", "aria-label": "Buscar por descrição", oninput: filter });
  const budget = h("select", { "aria-label": "Orçamento", onchange: filter });
  const result = h("div");
  const count = h("p", { class: "muted" });
  const more = h("button", { type: "button", class: "more", onclick: showMore }, "Mostrar mais");

  function filter() {
    visible = 25;
    draw();
  }
  function draw() {
    const names = [...new Set(items.map((item) => item.budget).filter(Boolean))].sort();
    const selected = budget.value;
    budget.replaceChildren(h("option", { value: "" }, "Todos os orçamentos"), ...names.map((name) => h("option", { value: name }, name)));
    budget.value = names.includes(selected) ? selected : "";
    const text = search.value.trim().toLowerCase();
    const shown = items.filter((item) =>
      (!budget.value || item.budget === budget.value) && (!text || String(item.description).toLowerCase().includes(text)));
    const partial = items.length < totalCount;
    const filtered = Boolean(text || budget.value);
    count.textContent = filtered
      ? `${shown.length} encontradas${partial ? ` nas ${items.length} primeiras de ${totalCount}; "Mostrar mais" carrega o resto` : ""}`
      : `${totalCount} transações no mês`;
    result.replaceChildren(shown.length ? table([
      { label: "Descrição", cell: (item) => [item.description, (item.installment || item.ignored || item.internalTransfer) && h("small", {}, [item.installment && `Parcela ${item.installment}`, item.internalTransfer ? "Transferência interna" : item.ignored && "Ignorada"].filter(Boolean).join(", "))].filter(Boolean) },
      { label: "Valor", num: true, cell: (item) => money(item.amount) },
      { label: "Data", cell: (item) => day(item.date) },
      { label: "Orçamento", cell: (item) => item.budget ?? "—" },
      { label: "Conta", cell: (item) => item.account ?? "—" },
    ], shown.slice(0, visible), { caption: "Transações" }) : empty("Nenhuma transação encontrada."));
    more.hidden = shown.length <= visible && !partial;
  }
  async function showMore() {
    visible += 25;
    draw();
    // Busca a próxima página quando a tela já mostrou quase tudo o que há.
    if (result.querySelectorAll("tbody tr").length >= visible || items.length >= totalCount) return;
    more.disabled = true;
    const next = await load("transactions", { page: page + 1, month });
    more.disabled = false;
    if (next.status !== "ok") { count.textContent = "Não foi possível carregar mais. Tente de novo."; return; }
    page += 1;
    items.push(...(next.data.transactions ?? []));
    draw();
  }
  draw();
  return [h("div", { class: "filters" }, search, budget), count, result, more];
}

const className = (position) => {
  if (position.type === "FIXED_INCOME") return "renda_fixa";
  if (position.type === "ETF") return "etfs";
  if (position.type === "MUTUAL_FUND") return "fundos";
  if (position.type === "EQUITY") return position.market?.type === "fii" || position.subtype === "REAL_ESTATE_FUND" ? "fiis_reits" : "acoes";
  return "outros";
};

function renderInvestmentTotals({ total_balance: balance, positions_count: count, fixed_income: fixed = {}, updated_at: updated }) {
  return h("div", { class: "tiles" },
    sum("Total investido", money(balance), updated && `Atualizado em ${fullDay(updated)}`),
    sum("Posições", String(count ?? "—")),
    sum("Renda fixa", money(fixed.balance), fixed.positions_without_invested ? `${fixed.positions_without_invested} sem valor aplicado` : undefined),
    sum("Ganho na renda fixa", money(fixed.gain)),
  );
}

const renderAllocation = ({ by_type: types = [] }) =>
  types.length
    ? bars([...types].sort((a, b) => b.balance - a.balance).map((item) => ({ name: INVESTMENT_TYPES[item.type] ?? item.type, note: money(item.balance), size: item.share, value: percent(item.share * 100) })))
    : empty("Nenhum investimento conectado.");

function renderProfile({ profile, investments }) {
  const positions = (investments.positions ?? []).filter((item) => (item.currency ?? "BRL") === "BRL");
  const balance = total(positions, (item) => item.balance);
  const target = new Map((profile.allocation ?? []).map((item) => [item.class, item.percentage]));
  const real = new Map();
  for (const item of positions) real.set(className(item), (real.get(className(item)) ?? 0) + (item.balance || 0));
  const classes = [...new Set([...target.keys(), ...real.keys()])];
  if (!classes.length) return empty("Seu perfil de investidor ainda não tem alocação sugerida.");
  return [
    table([
      { label: "Classe", cell: (key) => PROFILE_CLASSES[key] ?? key },
      { label: "Você tem", num: true, cell: (key) => percent(balance ? ((real.get(key) ?? 0) / balance) * 100 : 0) },
      { label: "Sugestão", num: true, cell: (key) => (target.has(key) ? percent(target.get(key)) : "—") },
      { label: "Diferença", num: true, cell: (key) => {
        if (!target.has(key) || !balance) return "—";
        const gap = Math.round(((real.get(key) ?? 0) / balance) * 1000) / 10 - target.get(key);
        return `${gap > 0 ? "+" : gap < 0 ? "−" : ""}${decimal.format(Math.abs(Math.round(gap * 10) / 10))} p.p.`;
      } },
    ], classes, { caption: "Alocação e sugestão do perfil" }),
    h("p", { class: "muted" }, "ETFs e fundos aparecem à parte: a sugestão da AUVP não diz em qual classe entram."),
  ];
}

function renderPositions({ positions = [], marketAvailable }) {
  if (!positions.length) return empty("Nenhum investimento conectado.");
  const search = h("input", { type: "search", placeholder: "Buscar por nome, código ou instituição", "aria-label": "Buscar investimento", oninput: draw });
  const types = [...new Set(positions.map((item) => item.type))];
  const type = h("select", { "aria-label": "Tipo", onchange: draw }, h("option", { value: "" }, "Todos os tipos"), types.map((key) => h("option", { value: key }, INVESTMENT_TYPES[key] ?? key)));
  const result = h("div");
  const number = (value) => (known(Number.parseFloat(value)) ? decimal.format(Number.parseFloat(value)) : "—");
  const sorts = {
    name: (item) => String(item.code && item.market ? item.code : item.name).toLowerCase(),
    balance: (item) => item.balance,
    dy: (item) => Number.parseFloat(item.market?.dividend_yield),
    due: (item) => item.due_date,
  };
  const head = (key, label) => h("button", {
    type: "button",
    onclick: () => { state.sort = { key, down: state.sort.key === key ? !state.sort.down : key !== "name" }; draw(); },
  }, `${label}${state.sort.key === key ? (state.sort.down ? " ▼" : " ▲") : ""}`);

  function draw() {
    const text = search.value.trim().toLowerCase();
    const { key, down } = state.sort;
    const missing = (value) => value === undefined || value === null || Number.isNaN(value);
    const shown = positions
      .filter((item) => (!type.value || item.type === type.value) && (!text || `${item.name} ${item.code} ${item.institution}`.toLowerCase().includes(text)))
      .sort((a, b) => {
        const [x, y] = [sorts[key](a), sorts[key](b)];
        if (missing(x) || missing(y)) return Number(missing(x)) - Number(missing(y));
        return (x > y ? 1 : x < y ? -1 : 0) * (down ? -1 : 1);
      });
    result.replaceChildren(shown.length ? table([
      { head: head("name", "Ativo"), cell: (item) => [item.market ? item.code : item.name, h("small", {}, [item.market && item.name, item.institution].filter(Boolean).join(", "))] },
      { head: head("balance", "Saldo"), num: true, cell: (item) => money(item.balance, item.currency) },
      { label: "Tipo", cell: (item) => INVESTMENT_TYPES[item.type] ?? item.type },
      { label: "Quantidade", num: true, cell: (item) => (state.hidden ? "••••" : known(item.quantity) ? decimal.format(item.quantity) : "—") },
      { label: "Rendimento", num: true, cell: (item) => money(item.gain, item.currency) },
      { head: head("due", "Vencimento"), cell: (item) => fullDay(item.due_date) },
      { label: "Selo AUVP", cell: (item) => item.market?.seal ?? "—" },
      { head: head("dy", "Dividend yield"), num: true, cell: (item) => { const value = number(item.market?.dividend_yield); return value === "—" ? value : `${value}%`; } },
      { label: "P/VP", num: true, cell: (item) => number(item.market?.p_vp) },
    ], shown, { caption: "Investimentos" }) : empty("Nenhum investimento encontrado."));
  }
  draw();
  return [
    h("div", { class: "filters" }, search, type),
    result,
    !marketAvailable && h("p", { class: "muted" }, "Selo e indicadores indisponíveis: a Analítica não respondeu ou não está ligada."),
  ].filter(Boolean);
}

const renderMaturities = ({ upcoming_maturities: items = [] }) =>
  items.length
    ? list(items.map((item) => ({ name: item.name, note: `${fullDay(item.due_date)}, ${item.institution}`, value: money(item.balance) })))
    : empty("Nenhum vencimento próximo.");

function renderPortfolio({ assets = [], classes = [], total: value }) {
  if (!assets.length) return empty("Sua Carteira do Diagrama do Cerrado está vazia. Cadastre seus ativos para comparar cada classe com a meta.");
  return [
    h("p", { class: "muted" }, `${assets.length} ativos, ${money(value)}`),
    table([
      { label: "Classe", cell: (item) => PORTFOLIO_TYPES[item.type] ?? item.type },
      { label: "Você tem", num: true, cell: (item) => percent(item.currentPercent) },
      { label: "Meta", num: true, cell: (item) => percent(item.goalPercent) },
      { label: "Valor", num: true, cell: (item) => money(item.value) },
    ], classes, { caption: "Carteira e metas" }),
  ];
}

const renderCommunity = ({ topics = [] }) =>
  topics.length
    ? list(topics.slice(0, 6).map((item) => ({ name: link(item.url, item.title), note: [item.author, item.dateLabel].filter(Boolean).join(", ") })))
    : empty("Nada novo para ler.");

function renderLives({ dates = [] }) {
  const today = new Date().toLocaleDateString("en-CA");
  const next = dates.filter((item) => item.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return next.length
    ? list(next.map((item) => ({ name: LIVE_TYPES[item.type] ?? String(item.type).replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase()), value: `${day(item.date)}${item.startTime ? ` ${item.startTime}` : ""}` })))
    : empty("Nenhuma live marcada até o fim do mês.");
}

const TABS = {
  geral: [
    { title: "Patrimônio líquido", needs: ["networth"], width: "w5", render: renderNetWorth },
    { title: "Mês", month: true, needs: ["summary"], width: "w7", render: renderSummary },
    { title: "Renda e gastos", sub: "Últimos 12 meses, em reais", needs: ["cashflow"], render: renderCashflow },
    { title: "Contas", needs: ["accounts"], width: "w6", render: renderAccounts },
    { title: "Onde está investido", needs: ["investments"], width: "w6", render: renderAllocation },
    { title: "Não lidos na Comunidade", needs: ["community"], width: "w7", render: renderCommunity },
    { title: "Próximas lives", needs: ["lives"], width: "w5", render: renderLives },
  ],
  gastos: [
    { title: "Mês", month: true, needs: ["summary"], render: renderSummary },
    { title: "Orçamento", month: true, needs: ["budget"], width: "w7", render: renderBudget },
    { title: "Cartões", needs: ["accounts"], width: "w5", render: renderCards },
    { title: "Gastos por dia", month: true, needs: ["daily"], width: "w8", render: renderDaily },
    { title: "Recorrências", month: true, needs: ["recurrences"], width: "w4", render: renderRecurrences },
    { title: "Transações", month: true, needs: ["transactions"], render: renderTransactions },
  ],
  investimentos: [
    { title: "Investimentos conectados", needs: ["investments"], render: renderInvestmentTotals },
    { title: "Alocação", needs: ["investments"], width: "w6", render: renderAllocation },
    { title: "Sua alocação e a sugestão do seu perfil", needs: ["profile", "investments"], width: "w6", render: renderProfile },
    { title: "Todos os investimentos", needs: ["investments"], render: renderPositions },
    { title: "Diagrama do Cerrado", needs: ["portfolio"], width: "w7", render: renderPortfolio },
    { title: "Próximos vencimentos", needs: ["investments"], width: "w5", render: renderMaturities },
  ],
};

// ---------- carga ----------
const requests = new Map();
async function load(section, { page = 1, month = state.month, refresh = false } = {}) {
  const query = new URLSearchParams({ page });
  if (month) query.set("month", month);
  const key = `${section}?${query}`;
  // Vários cartões usam a mesma seção: um pedido só atende todos.
  if (!requests.has(key)) {
    const request = fetch(`/api/${key}${refresh ? "&refresh" : ""}`)
      .then((response) => {
        if (response.status === 401) throw new Error("Link vencido. Peça ao agente para abrir o painel de novo.");
        if (!response.ok) throw new Error("O painel não respondeu.");
        return response.json();
      })
      .catch((error) => ({
        status: "error",
        message: error instanceof TypeError ? "O servidor MCP foi desligado. Peça ao agente para abrir o painel de novo." : error.message,
      }))
      .finally(() => requests.delete(key));
    requests.set(key, request);
  }
  return requests.get(key);
}

let updated = [];
function draw({ refresh = false, keep = false } = {}) {
  const current = ++view;
  const cards = TABS[state.tab];
  hideTip();
  updated = [];
  $("month").textContent = monthName(state.month);
  $("next").disabled = state.month >= state.currentMonth;
  $("month-control").hidden = state.tab === "investimentos";
  $("hide").setAttribute("aria-pressed", state.hidden);
  $("hide").textContent = state.hidden ? "Mostrar valores" : "Ocultar valores";
  for (const anchor of document.querySelectorAll("nav a")) {
    if (anchor.hash === `#${state.tab}`) anchor.setAttribute("aria-current", "page");
    else anchor.removeAttribute("aria-current");
  }
  if (!keep) {
    main.replaceChildren(...cards.map((card) =>
      h("section", { class: `card ${card.width ?? ""}` }, h("h2", {}, card.title), card.sub && h("p", { class: "sub" }, card.sub), h("div", { class: "body" }, empty("Carregando…"))),
    ));
  }

  $("refresh").disabled = true;
  void Promise.all(cards.map(async (card, index) => {
    const node = main.children[index];
    const body = node.querySelector(".body");
    node.setAttribute("aria-busy", "true");
    if (card.month) node.querySelector("h2").textContent = `${card.title === "Mês" ? "" : `${card.title}, `}${monthName(state.month)}`.replace(/^./, (letter) => letter.toUpperCase());
    const results = await Promise.all(card.needs.map((name) => load(name, { refresh })));
    if (current !== view) return;
    node.setAttribute("aria-busy", "false");
    if (results.some((result) => result.status === "off")) { node.hidden = true; return; }
    const failed = results.find((result) => result.status === "error");
    if (failed) { body.replaceChildren(empty(failed.message)); return; }
    updated.push(...results.map((result) => result.updatedAt));
    try {
      const input = results.length === 1 ? results[0].data : Object.fromEntries(card.needs.map((name, position) => [name, results[position].data]));
      body.replaceChildren(...[card.render(input)].flat());
    } catch (error) {
      console.error(error);
      body.replaceChildren(empty("A AUVP devolveu dados em um formato inesperado."));
    }
  })).then(() => {
    if (current !== view) return;
    $("refresh").disabled = false;
    const oldest = updated.sort()[0];
    $("footer").textContent = `${oldest ? `Consultado na AUVP às ${new Date(oldest).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. ` : ""}Painel local, só leitura. Não é recomendação de investimento.`;
  });
}

function goTo(month) {
  state.month = month;
  draw({ keep: true });
}
$("previous").onclick = () => goTo(shift(state.month, -1));
$("next").onclick = () => goTo(shift(state.month, 1));
$("refresh").onclick = () => draw({ refresh: true, keep: true });
$("hide").onclick = () => {
  state.hidden = !state.hidden;
  localStorage.setItem("ocultar", state.hidden ? "1" : "0");
  draw({ keep: true });
};
const readTab = () => (TABS[location.hash.slice(1)] ? location.hash.slice(1) : "geral");
addEventListener("hashchange", () => { state.tab = readTab(); draw(); scrollTo(0, 0); });
addEventListener("scroll", hideTip, { passive: true });

// O código de acesso já virou cookie: sai da barra de endereço e do histórico.
history.replaceState(null, "", `/${location.hash}`);
state.tab = readTab();
const period = await load("period");
const now = new Date().toLocaleDateString("en-CA").slice(0, 7);
const reference = String(period.data?.currentMonth ?? "").slice(0, 7);
state.currentMonth = /^\d{4}-\d{2}$/.test(reference) ? reference : now;
state.month = state.currentMonth;
draw();
