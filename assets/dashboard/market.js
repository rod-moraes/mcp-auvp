/** Widgets de mercado, comunidade, estudo e atalhos. Os de dinheiro ficam em finance.js. */
import { load } from "./api.js";
import { assetUrl, favoriteLinks } from "./links.js";
import { page, state, todayIso } from "./state.js";
import { aligned, asTable, away, capital, chart, day, empty, fullDay, h, known, link, list, listOf, money, percent, s, table, total } from "./ui.js";

const parse = (value) => (typeof value === "string" ? Number.parseFloat(value.replace(",", ".")) : value);
const number = (value, places = 2) => (known(parse(value)) ? aligned(parse(value), places) : "—");
const rate = (value) => (known(parse(value)) ? `${number(value)}%` : "—");
const signed = (value) => {
  if (!known(value)) return "—";
  // "0,00%" não é alta nem queda, mesmo que falte um milésimo.
  const flat = Math.abs(value) < 0.005;
  return h("span", { class: !flat && (value < 0 ? "bad" : "good") }, `${flat ? "" : value > 0 ? "+" : "−"}${aligned(Math.abs(value), 2)}%`);
};
const seal = (value) => (value && !value.startsWith("Sem dados") ? value : "—");
const ago = (value) => {
  const minutes = Math.round((Date.now() - Date.parse(value)) / 60_000);
  if (!known(minutes) || minutes < 0) return fullDay(value);
  if (minutes < 60) return `há ${Math.max(1, minutes)} min`;
  return minutes < 24 * 60 ? `há ${Math.round(minutes / 60)} h` : day(value);
};
/** O código leva à página do ativo na Analítica, quando dá para saber o tipo. */
const asset = (code, type) => {
  const url = assetUrl(code, type ?? (/11$/.test(code) ? undefined : /^[A-Z]{4}\d{1,2}$/.test(code) ? "stock" : undefined));
  return url ? away(url, code) : code;
};
const cut = (text, size) => (String(text ?? "").length > size ? `${String(text).slice(0, size).trimEnd()}…` : text);

// ---------- mercado ----------
const MAIN_INDICES = ["IBOV", "IFIX", "SMLL", "IDIV", "SPX", "IXIC", "DJI"];
export function renderMarket({ market: { rates = {}, dollar, indices = [] } }) {
  const main = MAIN_INDICES.map((code) => indices.find((item) => item.code === code)).filter(Boolean);
  const shown = main.length > 2 ? main : indices.slice(0, 6);
  return [
    h("dl", { class: "facts" }, [["Selic", rate(rates.selic)], ["CDI", rate(rates.cdi)], ["IPCA", rate(rates.ipca)], ["IGP-M", rate(rates.igpm)], ["Dólar", known(dollar) ? `R$ ${aligned(dollar, 2)}` : "—"]]
      .map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value)))),
    list(shown.map((item) => ({ name: item.code, note: `${item.name}, ${number(item.quote, 0)} pontos`, value: signed(item.variation) }))),
  ];
}

export function renderAsset({ pick, asset: { asset: data, quotes = [], recent = {} }, investments }) {
  if (!data) return empty(`A Analítica não encontrou ${pick}. Confira o código.`);
  const own = (investments?.positions ?? []).filter((item) => item.code === pick);
  const points = quotes.filter((item) => known(item.close)).map((item) => ({ label: day(item.date), title: fullDay(item.date), close: item.close }));
  const year = points.length > 1 ? (points.at(-1).close / points[0].close - 1) * 100 : undefined;
  const [low, high] = [Math.min(...points.map((item) => item.close)), Math.max(...points.map((item) => item.close))];
  const { indicators = {} } = data;
  return [
    h("p", { class: "figure" }, data.price ?? "—"),
    h("p", { class: "summary" }, String(cut(data.name, 60) ?? "").replace(/\.$/, ""), known(recent.change) && [h("br"), signed(recent.change), ` em ${day(recent.date)}`, known(year) && [" e ", signed(year), " em 12 meses"], "."]),
    own.length > 0 && h("p", { class: "summary" }, "Você tem ", h("strong", {}, money(total(own, (item) => item.balance))), known(own[0].quantity) && ` em ${state.hidden ? "••" : total(own, (item) => item.quantity).toLocaleString("pt-BR")} ${/11$/.test(pick) ? "cotas" : "ações"}`, "."),
    h("dl", { class: "facts" }, [["Selo", seal(data.seal)], ["DY", rate(indicators.DY)], ["P/L", number(indicators["P/L"], 1)], ["P/VP", number(indicators["P/VP"])]]
      // ETF não tem selo nem múltiplos.
      .filter(([, value]) => value !== "—")
      .map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value)))),
    points.length > 1 && chart(points, {
      caption: `Preço de ${pick} em 12 meses`, height: 170, min: low, max: high, open: true,
      lines: (item) => [{ kind: "invested", label: "fechamento", value: `R$ ${aligned(item.close, 2)}` }],
      paint(svg, { x, y }) { svg.append(s("path", { class: "line price", d: points.map((item, index) => `${index ? "L" : "M"}${x(index)} ${y(item.close)}`).join("") })); },
    }),
    points.length > 1 && h("p", { class: "muted" }, `Entre R$ ${aligned(low, 2)} e R$ ${aligned(high, 2)} no período.`),
  ].filter(Boolean);
}

export function renderDividends({ pick, dividends: { history = [], lastDividend: last } }) {
  if (!history.length) return empty(`Nenhum provento registrado para ${pick}.`);
  const points = history.map((item) => ({ label: String(item.date).replace("Últ. 12M", "12m"), title: String(item.date), ...item }));
  return [
    last && h("p", { class: "summary" }, "Último: ", h("strong", {}, `R$ ${number(last.value, 4)}`), ` por cota ou ação, ${last.paymentDate ? `${last.paymentDate.slice(0, 10) > todayIso() ? "cai" : "pago"} em ${fullDay(last.paymentDate)}` : "sem data de pagamento"}.`),
    chart(points, {
      caption: `Proventos de ${pick} por ano`, height: 170, open: true, max: Math.max(...points.map((item) => item.dividend || 0)),
      lines: (item) => [{ kind: "invested", label: "por ação ou cota", value: `R$ ${number(item.dividend)}` }, { kind: "none", label: "dividend yield", value: rate(item.dy) }],
      paint(svg, { x, y, band }) {
        const width = Math.min(36, band * 0.6);
        points.forEach((item, index) => svg.append(s("rect", { class: "invested", x: x(index) - width / 2, y: y(item.dividend || 0), width, height: Math.max(1, y(0) - y(item.dividend || 0)), rx: 2 })));
      },
    }),
    asTable([
      { label: "Ano", main: true, cell: (item) => item.title },
      { label: "Por ação ou cota", num: true, cell: (item) => `R$ ${number(item.dividend)}` },
      { label: "Dividend yield", num: true, cell: (item) => rate(item.dy) },
    ], points, "Proventos por ano"),
  ].filter(Boolean);
}

export const renderFavorites = ({ favorites = [] }) =>
  favorites.length
    ? table([
        { label: "Ativo", main: true, cell: (item) => [asset(item.code, item.type), h("small", {}, cut(item.name, 40))] },
        { label: "Selo", cell: (item) => seal(item.seal) },
        { label: "DY", num: true, cell: (item) => rate(item.indicators?.dividend_yield) },
        { label: "P/VP", num: true, cell: (item) => number(item.indicators?.p_vp) },
        { label: "Preço", num: true, cell: (item) => item.price ?? "—" },
      ], favorites, { caption: "Favoritos na Analítica", kind: "positions" })
    : empty("Nenhum favorito. Marque a estrela de um ativo na Analítica para vê-lo aqui.");

export const renderMostViewed = ({ mostviewed = [] }) =>
  list(mostviewed.map((item) => ({ name: asset(item.code), note: [cut(item.name, 40), seal(item.seal)].filter((text) => text && text !== "—").join(", "), value: item.price })));

export const RANKINGS = [
  ["acoes:dividend_yield", "Ações com maior dividend yield", "%"],
  ["fiis:dividend_yield", "FIIs com maior dividend yield", "%"],
  ["fiis:menor_p_vp", "FIIs com menor P/VP", ""],
  ["acoes:roe", "Ações com maior ROE", "%"],
  ["acoes:menor_p_vp", "Ações com menor P/VP", ""],
  ["acoes:altas_30_dias", "Ações que mais subiram em 30 dias", "%"],
  ["acoes:altas_12_meses", "Ações que mais subiram em 12 meses", "%"],
];
export function renderRanking({ pick, ranking: { ranking = {}, data = [] } }) {
  const unit = RANKINGS.find(([key]) => key === pick)?.[2] ?? "";
  const type = pick?.startsWith("fiis") ? "fii" : "stock";
  return [
    list(data.map((item) => ({ name: asset(item.code, type), note: cut(item.name, 40), value: known(item.value) ? `${aligned(item.value, 2)}${unit}` : "—" }))),
    h("p", { class: "muted" }, ranking.description, " Lista da Analítica, não é recomendação."),
  ];
}

export const SEAL_PICKS = [["blue", "Azulim"], ["green", "Viável"], ["yellow", "Requer atenção"], ["red", "Bomba"]];
export function renderSeal({ pick, seal: { assets = [] } }) {
  const label = SEAL_PICKS.find(([key]) => key === pick)?.[1];
  // PETR3 e PETR4 são a mesma empresa: fica a primeira.
  const companies = [...new Map(assets.filter((item) => item.seal === label).reverse().map((item) => [String(item.code).slice(0, 4), item])).values()].reverse();
  if (!companies.length) return empty("Nenhuma das maiores empresas da bolsa tem este selo agora.");
  return [
    list(companies.slice(0, 12).map((item) => ({ name: asset(item.code, "stock"), note: cut(item.name, 36), value: item.price ?? "—" }))),
    h("p", { class: "muted" }, `${companies.length} ${companies.length === 1 ? "empresa" : "empresas"} com este selo entre as maiores da bolsa brasileira. Não é recomendação.`),
  ];
}

export const renderFixedIncome = ({ fixedincome: { items = [] } }) =>
  table([
    { label: "Título", main: true, cell: (item) => [cut(item.name, 60), h("small", {}, item.issuer)] },
    { label: "Vencimento", num: true, cell: (item) => item.maturity ?? "—" },
    { label: "Mínimo", num: true, cell: (item) => item.minimum ?? "—" },
    { label: "Taxa", num: true, cell: (item) => String(item.rate ?? "—").replace(/(\d)\.(\d)/, "$1,$2") },
  ], items, { caption: "Renda fixa disponível", kind: "positions" });

// ---------- os ativos da pessoa ----------
const OFF = "Precisa do módulo Analítica, que está desligado neste servidor.";
export function renderMine({ mine: { assets = [], off } }) {
  if (off) return empty(OFF);
  if (!assets.length) return empty("Nenhuma ação, FII ou ETF nas suas contas conectadas.");
  const own = [...assets].sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  const priced = assets.filter((item) => known(item.change) && known(item.balance));
  // O saldo já é o de hoje: a variação em reais sai do valor de ontem.
  const moved = total(priced, (item) => item.balance - item.balance / (1 + item.change / 100));
  const date = assets.map((item) => String(item.date ?? "").slice(0, 10)).sort().at(-1);
  return [
    priced.length > 0 && h("p", { class: "summary" }, `Em ${day(date)}, juntos: `, h("strong", { class: moved < 0 ? "bad" : "good" }, `${moved > 0 ? "+" : ""}${money(moved)}`), "."),
    list(own.map((item) => ({ name: asset(item.code), note: known(item.price) ? `R$ ${aligned(item.price, 2)}` : "sem preço", value: signed(item.change) }))),
  ];
}
export function renderPayouts({ payouts: { payouts = [], off } }) {
  if (off) return empty(OFF);
  const today = todayIso();
  const next = payouts.filter((item) => String(item.paymentDate).slice(0, 10) >= today).sort((a, b) => String(a.paymentDate).localeCompare(b.paymentDate));
  if (!next.length) return empty("Nenhum pagamento anunciado para os seus ativos.");
  return [
    h("p", { class: "summary" }, "Cerca de ", h("strong", {}, money(total(next, (item) => item.value * item.quantity))), " a caminho."),
    list(next.map((item) => ({ name: asset(item.code), note: `${day(item.paymentDate)}, R$ ${number(item.value, 4)} cada, para quem tinha em ${day(item.exDate)}`, value: money(item.value * item.quantity) }))),
    h("p", { class: "muted" }, "Conta com a quantidade de hoje, antes do imposto do JCP."),
  ];
}

// ---------- leitura ----------
export const renderNews = ({ news: { news = [] } }) =>
  list(news.slice(0, 8).map((item) => ({ name: link(item.url, item.title), note: [item.category, ago(item.publishedAt)].filter(Boolean).join(", ") })));

export const renderVideos = ({ videos: { videos = [] } }) =>
  list(videos.slice(0, 6).map((item) => ({ name: link(item.videoId, item.title), note: [item.assets?.slice(0, 3).join(", "), day(item.createdAt), item.durationSeconds && `${Math.round(item.durationSeconds / 60)} min`].filter(Boolean).join(", ") })));

export const renderRecordings = ({ recordings: { items = [] } }) =>
  list(items.slice(0, 6).map((item) => ({ name: item.title, note: [item.typeLabel, day(item.date), item.watched && "assistida"].filter(Boolean).join(", ") })));

const notices = (items, none) =>
  items.length
    ? list(items.slice(0, 8).map((item) => ({ name: item.url ? link(item.url, item.title ?? item.text) : (item.title ?? item.text), note: [cut(item.content, 90), item.dateLabel ?? (item.createdAt && ago(item.createdAt)), item.read === false && "não lido"].filter(Boolean).join(", ") })))
    : empty(none);
export const renderMarketNotices = ({ marketnotices: { notifications = [] } }) => notices(notifications, "Nenhum aviso da Analítica.");
export const renderCommunityNotices = ({ communitynotices: { notifications = [] } }) => notices(notifications, "Nenhum aviso da Comunidade.");

export const FORUMS = [
  ["comunidade-auvp", "Comunidade AUVP"], ["avisos", "Avisos"], ["renda-variavel", "Renda variável"], ["renda-fixa", "Renda fixa"],
  ["organizacao-financeira", "Organização financeira"], ["criptomoedas", "Criptomoedas"], ["depoimentos", "Depoimentos"], ["baguncinha", "Baguncinha"],
];
export const renderForum = ({ forum: { topics = [] } }) =>
  topics.length
    ? list(topics.slice(0, 8).map((item) => ({ name: link(item.url, item.title), note: [item.author, item.lastActivityLabel, known(item.replies) && `${item.replies} ${item.replies === 1 ? "resposta" : "respostas"}`].filter(Boolean).join(", ") })))
    : empty("Nenhum tópico recente.");

export const LEADERS = [["contributors", "Quem mais responde"], ["solved", "Quem mais resolve dúvidas"]];
export const renderLeaderboard = ({ pick, leaderboard: { entries = [] } }) =>
  list(entries.map((item) => ({ name: h("span", {}, `${item.position}. `, link(item.profileUrl, item.name)), value: known(item.score) ? `${item.score.toLocaleString("pt-BR")} ${pick === "solved" ? (item.score === 1 ? "solução" : "soluções") : (item.score === 1 ? "resposta" : "respostas")}` : "" })));

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export function renderStudy({ study: { plan } }) {
  if (!plan?.onboarded) return empty("Você ainda não montou seu plano de estudos na Minha AUVP.");
  const days = (plan.studyDays ?? []).map((item) => WEEKDAYS[item]).filter(Boolean);
  const weekly = plan.minutesPerDay && days.length ? plan.minutesPerDay * days.length : 0;
  const today = days.includes(WEEKDAYS[new Date().getDay()]);
  return [
    h("p", { class: "summary" }, h("strong", {}, today ? "Hoje é dia de estudar." : "Hoje não tem estudo marcado."), plan.minutesPerDay ? ` Seu plano é de ${plan.minutesPerDay} minutos por dia.` : ""),
    days.length > 0 && h("p", {}, capital(listOf.format(days)), "."),
    weekly > 0 && h("p", { class: "muted" }, `${aligned(weekly / 60, 1)} horas por semana${plan.startDate ? `, desde ${fullDay(plan.startDate)}` : ""}.`),
  ].filter(Boolean);
}

/** Busca na hora: o termo não fica guardado no painel. */
export function renderDictionary() {
  const result = h("div", { class: "terms", role: "status" });
  let waiting;
  const search = h("input", {
    type: "search", "data-key": "dictionary", placeholder: "Buscar um termo, como Selic ou P/VP", "aria-label": "Buscar no Dicionário da AUVP",
    oninput: () => {
      clearTimeout(waiting);
      const text = search.value.trim();
      if (text.length < 2) return result.replaceChildren();
      waiting = setTimeout(async () => {
        const started = page.view;
        const found = await load("dictionary", { pick: text });
        if (started !== page.view || search.value.trim() !== text) return;
        const terms = found.data?.terms ?? [];
        result.replaceChildren(...(found.status !== "ok" ? [empty(found.message ?? "O Dicionário não respondeu.")]
          : terms.length ? terms.slice(0, 3).map((item) => h("div", {}, h("h3", {}, item.concept), h("p", {}, cut(item.definition, 420)))) : [empty("Nenhum termo encontrado.")]));
      }, 400);
    },
  });
  return [h("div", { class: "filters" }, search), result];
}

export const renderShortcuts = () =>
  h("ul", { class: "chips-list", role: "list" }, favoriteLinks(state.visits, 8).map(({ title, url }) => h("li", {}, away(url, title))));

// ---------- conta ----------
export function renderConnections({ connections: { connections = [], nextResyncAt } }) {
  if (!connections.length) return empty("Nenhum banco conectado. Conecte em Finanças para o painel ter o que mostrar.");
  return [
    list(connections.map((item) => ({
      name: item.institution,
      note: item.needsReconnect ? h("span", { class: "bad" }, "precisa reconectar") : item.notices?.length ? listOf.format(item.notices.filter(Boolean)) : "em dia",
      value: item.lastUpdatedAt ? ago(item.lastUpdatedAt) : "—",
    }))),
    nextResyncAt && String(nextResyncAt) > new Date().toISOString() && h("p", { class: "muted" }, `Dá para pedir nova sincronização a partir de ${day(nextResyncAt)}.`),
  ].filter(Boolean);
}

export function renderAccounts({ accounts: { accounts = [] } }) {
  if (!accounts.length) return empty("Nenhuma conta conectada.");
  return list(accounts.map((item) => ({ name: item.name, note: item.lastSyncedAt && `atualizada ${ago(item.lastSyncedAt)}`, value: money(item.balance, item.currency) })));
}

export function renderLoans({ loans: { total_outstanding_balance: total = 0, loans = [] } }) {
  if (!loans.length) return empty("Nenhum empréstimo ou financiamento em aberto.");
  return [
    h("p", { class: "figure" }, money(total)),
    list(loans.map((item) => ({ name: item.name ?? item.product_name ?? item.type ?? "Empréstimo", note: item.institution, value: money(item.outstanding_balance ?? item.balance) }))),
  ];
}

export function renderRetrospective({ retrospective: data }) {
  if (!data?.eligible) return empty("A retrospectiva aparece depois de alguns meses de uso de Finanças.");
  const { budgets = [], best_month: best, top_categories: categories = [], daily_spending: daily = {}, financial_freedom: freedom = {}, period = {} } = data;
  return [
    h("p", { class: "summary" }, `De ${day(period.from)} a ${day(period.to)}: `, h("strong", {}, `${daily.no_spend_days ?? 0} dias sem gastar`), known(freedom.pct_of_income) && ` e ${percent(freedom.pct_of_income)} da renda investidos`, "."),
    table([
      { label: "Orçamento", main: true, cell: (item) => item.name },
      { label: "Plano", num: true, cell: (item) => percent(item.planned_pct) },
      { label: "Real", num: true, cell: (item) => percent(item.real_pct_of_income) },
      { label: "Meses no plano", num: true, cell: (item) => `${item.months_fulfilled} de ${item.months_evaluated} meses` },
    ], budgets, { caption: "Orçamentos no ano, em parte da renda", kind: "positions" }),
    categories.length > 0 && h("p", { class: "muted" }, "Onde mais saiu dinheiro: ", listOf.format(categories.map((item) => `${item.name} (${money(item.total)})`)), "."),
    best?.month && h("p", { class: "muted" }, `Melhor mês: ${day(`${String(best.month).slice(0, 7)}-01`, { month: "long" })}.`),
  ].filter(Boolean);
}

const CLASS_NAMES = { acoes_nacionais: "Ações nacionais", acoes_internacionais: "Ações internacionais", fundos_imobiliarios: "Fundos imobiliários", reits: "REITs", criptomoedas: "Criptomoedas", rendafixa: "Renda fixa", rendafixa_internacional: "Renda fixa internacional" };
export function renderDiagram({ portfolio: { assets = [] } }) {
  if (!assets.length) return empty("Seu Diagrama do Cerrado está vazio. Preencha em Ferramentas para ver notas e metas aqui.");
  const order = [...assets].sort((a, b) => String(a.type).localeCompare(String(b.type)) || String(a.name).localeCompare(String(b.name), "pt-BR"));
  return table([
    { label: "Ativo", main: true, cell: (item) => [item.name, h("small", {}, CLASS_NAMES[item.type] ?? item.type)] },
    { label: "Nota", num: true, cell: (item) => (known(item.strength) ? String(item.strength) : "—") },
    { label: "Valor", num: true, cell: (item) => money(item.value) },
  ], order, { caption: "Ativos do Diagrama do Cerrado", kind: "positions" });
}
