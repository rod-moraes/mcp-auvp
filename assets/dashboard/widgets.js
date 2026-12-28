/**
 * Catálogo: cada widget diz de que dados precisa e como se desenha. Para criar
 * um, basta uma entrada aqui (e, se o dado for novo, uma seção em data.ts).
 *
 * `needs` é obrigatório; `optional` pode faltar sem esconder o widget. `now`
 * busca o mês atual, não o escolhido. Num mês passado, `onlyNow` esconde o
 * widget e `past` troca o título. `w` é a largura inicial e `min` a menor, numa
 * grade de 12. `tall` é a altura esperada, no computador e no celular. `pick` é
 * a escolha de quem monta: um ativo, um ranking, um fórum. Os gráficos não estão
 * aqui: cada fonte de sources.js vira um, com os tipos de charts.js.
 */
import { draw } from "./charts.js";
import * as finance from "./finance.js";
import { assetUrl } from "./links.js";
import * as market from "./market.js";
import { SOURCES, cleanOptions, initialOptions } from "./sources.js";

const FINANCAS = "https://financas.auvp.com.br/dashboard";
const ANALITICA = "https://analitica.auvp.com.br";
const COMUNIDADE = "https://comunidade.auvp.com.br/";
const MINHA = "https://minha.auvp.com.br";
const DIAGRAMA = ["Abrir o Diagrama", "https://ferramentas.auvp.com.br/carteira"];
const inFinancas = (path) => ["Abrir em Finanças", `${FINANCAS}/${path}`];
const inAnalitica = (path) => ["Abrir na Analítica", `${ANALITICA}/${path}`];

const CONTRIBUTION = {
  title: "Próximo aporte", group: "Investimentos", now: true, onlyNow: true, needs: [],
  optional: ["profile", "investments", "portfolio", "summary", "budget", "cashflow", "recurrences", "accounts", "networth"], open: DIAGRAMA,
};
const CODE = { label: "Ativo", placeholder: "Código, como BOVA11", initial: "BOVA11" };

export const CATALOG = {
  // ---------- mês ----------
  month: { title: "Resumo do mês", about: "Quanto ainda cabe hoje e para onde foi a renda.", group: "Mês", kind: "lead", heading: "month", needs: ["summary"], optional: ["budget", "cashflow", "daily", "recurrences"], tall: [247, 326], w: 8, min: 4, render: finance.renderMonth },
  alerts: { title: "Precisa de atenção", about: "Orçamento estourado, fatura chegando, conta parada.", group: "Mês", kind: "plain", past: "Orçamentos do mês", needs: [], optional: ["budget", "accounts", "cashflow", "summary"], tall: [249, 239], w: 4, min: 3, render: finance.renderAlerts },
  spending: { title: "Gastos", about: "Gasto acumulado dia a dia, contra o mês anterior.", group: "Mês", kind: "lead", heading: "suffix", needs: ["summary", "daily"], optional: ["budget", "cashflow", "recurrences"], tall: [490, 396], w: 8, min: 4, render: finance.renderSpending },
  budget: { title: "Orçamento", about: "Limites de gasto e metas de aporte.", group: "Mês", needs: ["budget"], optional: ["cashflow", "summary", "recurrences"], open: inFinancas("budget"), tall: [340, 620], w: 12, min: 4, render: finance.renderBudget },
  transactions: { title: "Transações", about: "Busca, filtros e exportação das transações do mês.", group: "Mês", needs: ["transactions"], optional: ["budget"], open: inFinancas("transactions"), tall: [600, 600], w: 12, min: 4, render: finance.renderTransactions },
  recurrences: { title: "Recorrências", about: "Aluguel, salário e assinaturas do mês.", group: "Mês", needs: ["recurrences"], w: 4, min: 3, render: finance.renderRecurrences },
  upcoming: { title: "Próximos 30 dias", about: "O que entra e sai, por data, e se o saldo cobre.", group: "Mês", now: true, onlyNow: true, needs: [], optional: ["accounts", "recurrences", "investments"], pick: { label: "Mostrar", options: [["all", "Tudo"], ["out", "Só o que pagar"], ["in", "Só o que entra"]], titles: { all: "Próximos 30 dias", out: "Contas a pagar", in: "O que entra em 30 dias" } }, open: inFinancas("invoices"), w: 4, min: 3, render: finance.renderUpcoming },
  cashflow: { title: "Últimos 12 meses", sub: "Escolha um mês para abri-lo.", about: "Renda, gastos e aportes, mês a mês.", group: "Mês", needs: ["cashflow"], tall: [336, 409], w: 8, min: 4, render: finance.renderCashflow },
  retrospective: { title: "Retrospectiva do ano", about: "Plano contra o real, dias sem gastar e maiores categorias.", group: "Mês", needs: ["retrospective"], open: inFinancas("home"), w: 6, min: 4, render: market.renderRetrospective },
  // ---------- contas ----------
  networth: { title: "Patrimônio líquido", past: "Patrimônio líquido hoje", about: "Investimentos e contas, menos cartões e dívidas.", group: "Contas", needs: ["networth"], optional: ["accounts"], open: inFinancas("general-accounts"), tall: [224, 248], w: 4, min: 3, render: finance.renderNetWorth },
  accounts: { title: "Contas", past: "Contas hoje", about: "Saldo de cada conta e quando foi atualizada.", group: "Contas", needs: ["accounts"], open: inFinancas("general-accounts"), w: 4, min: 3, render: market.renderAccounts },
  cards: { title: "Cartões", past: "Cartões hoje", about: "Fatura a pagar, fatura aberta e limite.", group: "Contas", needs: ["accounts"], open: inFinancas("invoices"), w: 4, min: 3, render: finance.renderCards },
  reserve: { title: "Reserva à mão", about: "Quantos meses de gasto o dinheiro fácil de sacar cobre.", group: "Contas", now: true, needs: ["accounts", "cashflow"], optional: ["investments", "networth"], w: 4, min: 3, render: finance.renderReserve },
  loans: { title: "Empréstimos", about: "Empréstimos e financiamentos em aberto.", group: "Contas", needs: ["loans"], open: inFinancas("debts"), w: 4, min: 3, render: market.renderLoans },
  connections: { title: "Conexões", about: "Bancos conectados e o que precisa de atenção.", group: "Contas", needs: ["connections"], open: inFinancas("general-accounts"), w: 4, min: 3, render: market.renderConnections },
  // ---------- investimentos ----------
  holdings: { title: "Investimentos", about: "Total investido e a divisão entre renda fixa, bolsa e fundos.", group: "Investimentos", kind: "lead", needs: ["investments"], tall: [218, 303], w: 12, min: 4, render: finance.renderInvestmentTotals },
  "contribution-brief": { ...CONTRIBUTION, name: "Próximo aporte, resumo", about: "Quanto dá para aportar e onde, em poucas linhas.", w: 8, min: 4, render: finance.renderContributionBrief },
  contribution: { ...CONTRIBUTION, name: "Próximo aporte, conta completa", about: "Alvo, o que falta e os ativos de cada classe.", w: 8, min: 4, render: finance.renderContribution },
  positions: { title: "Todos os investimentos", about: "Cada ativo com rendimento, selo e indicadores.", group: "Investimentos", needs: ["investments"], open: inFinancas("investments"), tall: [600, 600], w: 12, min: 4, render: finance.renderPositions },
  maturities: { title: "Próximos vencimentos", about: "Títulos de renda fixa que vencem primeiro.", group: "Investimentos", needs: ["investments"], w: 4, min: 3, render: finance.renderMaturities },
  portfolio: { title: "Diagrama do Cerrado", about: "Seus ativos com nota e valor.", group: "Investimentos", needs: ["portfolio"], open: DIAGRAMA, w: 6, min: 3, render: market.renderDiagram },
  mine: { title: "Meus ativos no dia", about: "Preço e variação do dia de cada ação, FII e ETF que você tem.", group: "Investimentos", needs: ["mine"], open: inFinancas("investments"), w: 4, min: 3, render: market.renderMine },
  payouts: { title: "Proventos a receber", about: "Dividendos e JCP já anunciados dos seus ativos, por data.", group: "Investimentos", needs: ["payouts"], w: 4, min: 3, render: market.renderPayouts },
  // ---------- mercado ----------
  market: { title: "Mercado hoje", about: "Selic, CDI, IPCA, dólar e principais índices.", group: "Mercado", needs: ["market"], open: inAnalitica("indices"), w: 4, min: 3, render: market.renderMarket },
  asset: { title: "Ativo", name: "Preço de um ativo", about: "Preço, variação, selo, indicadores e quanto você tem.", group: "Mercado", needs: ["asset"], optional: ["investments"], pick: CODE, w: 4, min: 3, render: market.renderAsset },
  dividends: { title: "Proventos", name: "Proventos de um ativo", about: "Último pagamento e o histórico, ano a ano.", group: "Mercado", needs: ["dividends"], pick: { ...CODE, initial: "ITSA4" }, w: 4, min: 3, render: market.renderDividends },
  favorites: { title: "Favoritos", about: "Os ativos que você marcou na Analítica.", group: "Mercado", needs: ["favorites"], open: inAnalitica(""), w: 6, min: 3, render: market.renderFavorites },
  ranking: { title: "Ranking", name: "Ranking de ativos", about: "As listas da Analítica: dividendos, P/VP, ROE e altas.", group: "Mercado", needs: ["ranking"], pick: { label: "Lista", options: market.RANKINGS }, open: inAnalitica("rankings"), w: 4, min: 3, render: market.renderRanking },
  seal: { title: "Selo de Viabilidade", about: "As maiores empresas da bolsa com o selo que você escolher.", group: "Mercado", needs: ["seal"], pick: { label: "Selo", options: market.SEAL_PICKS }, open: inAnalitica("rankings/viabilidade"), w: 4, min: 3, render: market.renderSeal },
  fixedincome: { title: "Renda fixa disponível", about: "Tesouro, CDB, LCI e outros, com taxa e vencimento.", group: "Mercado", needs: ["fixedincome"], open: inAnalitica("renda-fixa"), w: 6, min: 4, render: market.renderFixedIncome },
  mostviewed: { title: "Mais vistos", about: "Os ativos mais procurados na Analítica.", group: "Mercado", needs: ["mostviewed"], open: inAnalitica(""), w: 4, min: 3, render: market.renderMostViewed },
  news: { title: "Notícias", about: "As últimas da Analítica.", group: "Mercado", needs: ["news"], open: inAnalitica("noticias"), w: 6, min: 3, render: market.renderNews },
  marketnotices: { title: "Avisos da Analítica", about: "Suas notificações na Analítica.", group: "Mercado", needs: ["marketnotices"], open: inAnalitica(""), w: 4, min: 3, render: market.renderMarketNotices },
  // ---------- aprender e conversar ----------
  lives: { title: "Próximas lives", about: "A agenda de lives do mês.", group: "Aprender e conversar", needs: ["lives"], open: ["Abrir as lives", `${MINHA}/lives`], w: 4, min: 3, render: finance.renderLives },
  recordings: { title: "Lives gravadas", about: "As mais recentes, e quais você já viu.", group: "Aprender e conversar", needs: ["recordings"], open: ["Abrir as lives", `${MINHA}/lives`], w: 6, min: 3, render: market.renderRecordings },
  videos: { title: "Vídeos", about: "Análises e resultados comentados pela AUVP.", group: "Aprender e conversar", needs: ["videos"], open: inAnalitica("videos"), w: 6, min: 3, render: market.renderVideos },
  study: { title: "Plano de estudos", about: "Se hoje é dia de estudar e quanto por semana.", group: "Aprender e conversar", needs: ["study"], open: ["Abrir o plano", `${MINHA}/plano-de-estudos`], w: 4, min: 3, render: market.renderStudy },
  dictionary: { title: "Dicionário", about: "Busca de termos do mercado.", group: "Aprender e conversar", needs: [], module: "dicionario", open: ["Abrir o Dicionário", `${COMUNIDADE}dicion%C3%A1rio/`], w: 4, min: 3, render: market.renderDictionary },
  community: { title: "Não lidos na Comunidade", about: "Tópicos novos desde a sua última visita.", group: "Aprender e conversar", needs: ["community"], open: ["Abrir a Comunidade", COMUNIDADE], w: 8, min: 3, render: finance.renderCommunity },
  forum: { title: "Fórum", about: "Os tópicos recentes de um fórum.", group: "Aprender e conversar", needs: ["forum"], pick: { label: "Fórum", options: market.FORUMS }, open: ["Abrir a Comunidade", COMUNIDADE], w: 6, min: 3, render: market.renderForum },
  leaderboard: { title: "Quem mais ajuda", about: "Membros que mais respondem ou resolvem dúvidas.", group: "Aprender e conversar", needs: ["leaderboard"], pick: { label: "Lista", options: market.LEADERS }, open: ["Abrir a Comunidade", COMUNIDADE], w: 4, min: 3, render: market.renderLeaderboard },
  communitynotices: { title: "Avisos da Comunidade", about: "Suas notificações na Comunidade.", group: "Aprender e conversar", needs: ["communitynotices"], open: ["Abrir a Comunidade", COMUNIDADE], w: 4, min: 3, render: market.renderCommunityNotices },
  shortcuts: { title: "Telas mais usadas", about: "Atalhos para as telas da AUVP que você mais abre.", group: "Aprender e conversar", needs: [], w: 4, min: 3, render: market.renderShortcuts },
};

/** Outros jeitos de pedir a mesma coisa, só para a busca. */
const WORDS = {
  month: "quanto posso gastar hoje sobra renda", alerts: "avisos alertas problemas", spending: "quanto gastei despesas ritmo", budget: "meta limite categoria", transactions: "extrato compras lançamentos despesas",
  recurrences: "assinaturas mensalidade fixo", upcoming: "contas a pagar boleto vencimento agenda fatura", cashflow: "fluxo de caixa histórico anual", retrospective: "resumo anual",
  networth: "quanto tenho total saldo dívida", accounts: "banco dinheiro saldo quanto tenho", cards: "cartão de crédito fatura limite", reserve: "reserva de emergência", loans: "dívida financiamento", connections: "banco sincronizar atualizar",
  holdings: "carteira quanto tenho investido rendimento total", "contribution-brief": "aportar investir comprar meta", contribution: "aportar investir comprar meta rebalancear", positions: "carteira CDB tesouro ações FII rentabilidade quanto rendeu lucro", maturities: "CDB tesouro vence renda fixa", portfolio: "carteira nota",
  mine: "cotação carteira ações FII ETF subiu caiu hoje variação bitcoin cripto", payouts: "dividendos JCP rendimentos FII renda passiva receber",
  market: "dólar juros inflação ibovespa ifix bolsa cotação", asset: "cotação ação FII ETF bitcoin cripto HASH11", dividends: "dividendos JCP yield rendimentos", favorites: "acompanhar lista", ranking: "melhores ações FII baratas maiores", seal: "ações boas azulim análise",
  fixedincome: "CDB LCI LCA tesouro direto debênture taxa", mostviewed: "populares", news: "jornal manchetes", videos: "análise resultados", lives: "aula agenda", recordings: "aula assistir", study: "estudar aula", dictionary: "termo significado o que é", community: "tópicos mensagens", forum: "tópicos dúvidas", shortcuts: "links atalhos",
};

/** De qual módulo do servidor vem cada seção: sem ele, o widget não tem o que mostrar. */
const FROM = {
  analitica: ["market", "asset", "dividends", "favorites", "ranking", "seal", "fixedincome", "mostviewed", "news", "marketnotices", "videos", "quotes", "versus", "indicator", "results", "etf"],
  comunidade: ["community", "forum", "leaderboard", "communitynotices"],
  carteira: ["portfolio"],
  minha: ["lives", "recordings", "study", "profile"],
};
export const moduleOf = ({ needs, module }) =>
  module ?? Object.keys(FROM).find((name) => needs.some((section) => FROM[name].includes(section))) ?? (needs.length ? "financas" : undefined);

/** O quadro de dados de um gráfico, já com as escolhas de quem montou. */
export const frameOf = ({ data, options }, input) => SOURCES[data].frame(input, cleanOptions(data, options));

/**
 * O que o quadro precisa saber de um widget. Um gráfico se descreve pela fonte
 * dele; `undefined` quando o tipo não existe mais.
 */
export function cardOf({ type, pick, chart }) {
  if (type === "chart") {
    const source = SOURCES[chart?.data];
    if (!source) return undefined;
    const options = cleanOptions(chart.data, chart.options);
    const title = chart.title ?? source.title(options);
    return {
      title, needs: source.needs, optional: source.optional, chart: true, w: 6, min: 3, tall: [320, 280], heading: source.month && !source.typical && "after",
      past: source.group === "Meu patrimônio" ? `${title} hoje` : undefined,
      ask: source.pick?.(options), render: (input) => draw(source.frame(input, options), chart.type, title),
    };
  }
  const card = CATALOG[type];
  if (!card) return undefined;
  const { titles, options } = card.pick ?? {};
  const label = options?.find(([value]) => value === pick)?.[1];
  // Título com a escolha: "WEGE3" diz mais que "Ativo".
  const title = !card.pick || !pick ? card.title
    : titles?.[pick] ?? { asset: pick, seal: `Selo ${label}`, forum: `Fórum ${label}` }[type] ?? label ?? `${card.title} de ${pick}`;
  const stock = type === "asset" && /^[A-Z]{4}[3-8]$/.test(pick ?? "") && assetUrl(pick, "stock");
  return { ...card, title, ask: card.pick && pick, ...(stock ? { open: ["Abrir na Analítica", stock] } : {}) };
}

/** Tudo o que dá para adicionar: os widgets prontos e um gráfico para cada fonte de dados. */
export const CHARTS = "Gráficos";
export const ENTRIES = [
  // Uma fonte pode aparecer mais de uma vez, já com uma escolha feita (`also`).
  ...Object.entries(SOURCES).flatMap(([data, source]) => [source, ...(source.also ?? [])].map((item) => ({
    key: `chart-${data}${item.key ? `-${item.key}` : ""}`, name: item.name, about: item.about, group: CHARTS, part: source.group, words: `gráfico ${item.words}`,
    make: () => ({ type: "chart", w: 6, chart: { data, type: source.best, options: { ...initialOptions(data), ...(item === source ? {} : item.options) } } }),
  }))),
  ...Object.entries(CATALOG).map(([type, card]) => ({
    key: type, name: card.name ?? card.title, about: card.about, group: card.group, words: WORDS[type] ?? "",
    make: () => { const pick = card.pick?.initial ?? card.pick?.options?.[0][0]; return { type, w: card.w, ...(pick ? { pick } : {}) }; },
  })),
];
export function entryOf({ type, chart }) {
  if (type !== "chart") return ENTRIES.find((entry) => entry.key === type);
  const also = SOURCES[chart.data]?.also?.find((item) => Object.entries(item.options).every(([key, value]) => chart.options?.[key] === value));
  return ENTRIES.find((entry) => entry.key === `chart-${chart.data}${also ? `-${also.key}` : ""}`);
}

/** O painel antes de qualquer mudança. `m` é a ordem no celular, com uma coluna só. */
const at = (type, x, w, m) => ({ id: type, type, x, w, m });
export const MODEL = [
  {
    id: "geral", name: "Visão geral", icon: "overview",
    widgets: [at("month", 1, 8, 1), at("contribution-brief", 1, 8, 4), at("cashflow", 1, 8, 6), at("community", 1, 8, 7), at("networth", 9, 4, 3), at("alerts", 9, 4, 2), at("upcoming", 9, 4, 5), at("lives", 9, 4, 8)],
  },
  {
    id: "gastos", name: "Gastos", icon: "spending",
    widgets: [at("spending", 1, 8, 1), at("cards", 9, 4, 4), at("recurrences", 9, 4, 5), at("budget", 1, 12, 2), at("transactions", 1, 12, 3)],
  },
  {
    id: "investimentos", name: "Investimentos", icon: "invest",
    widgets: [at("holdings", 1, 12, 1), at("contribution", 1, 8, 2), at("reserve", 9, 4, 3), at("maturities", 9, 4, 4), at("positions", 1, 12, 5)],
  },
];

/** Pontos de partida para uma aba vazia. */
const chartOf = (data, type, options) => ({ type: "chart", chart: { data, type, options: { ...initialOptions(data), ...options } } });
const put = (x, w, widget) => ({ ...widget, x, w });
export const STARTERS = [
  { name: "Mercado", icon: "invest", widgets: [put(1, 4, { type: "market" }), put(5, 8, chartOf("quotes", "line", { codes: "BOVA11 IVVB11" })), put(5, 4, { type: "mine" }), put(9, 4, { type: "payouts" }), put(1, 4, { type: "news" })] },
  { name: "Gráficos", icon: "spending", widgets: [put(1, 6, chartOf("cascade", "cascade")), put(7, 6, chartOf("daily", "calendar")), put(1, 6, chartOf("spend", "treemap")), put(7, 6, chartOf("holdings", "donut")), put(1, 12, chartOf("budgets", "stack"))] },
  { name: "Contas", icon: "calendar", widgets: [put(1, 4, { type: "upcoming", pick: "out" }), put(5, 4, { type: "cards" }), put(9, 4, { type: "accounts" }), put(1, 4, { type: "recurrences" }), put(5, 4, { type: "reserve" }), put(9, 4, { type: "connections" })] },
  { name: "Estudos", icon: "book", widgets: [put(1, 4, { type: "study" }), put(5, 4, { type: "lives" }), put(9, 4, { type: "dictionary" }), put(1, 6, { type: "recordings" }), put(7, 6, { type: "videos" })] },
];
