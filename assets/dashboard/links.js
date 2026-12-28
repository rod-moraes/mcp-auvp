// Telas dos sites da AUVP, conferidas em 28/12/2026. Rotas que só existem na
// API (como /dashboard/net-worth) ficam de fora: no navegador dão 404.
const site = (name, base, pages) => ({
  name,
  links: pages.map(([title, path, words = ""]) => ({ title, url: path.startsWith("https:") ? path : base + path, words })),
});

export const SITES = [
  site("Finanças", "https://financas.auvp.com.br", [
    ["Início de Finanças", "/dashboard/home", "resumo painel"],
    ["Transações", "/dashboard/transactions", "extrato gastos lançamentos"],
    ["Orçamento", "/dashboard/budget", "metas limite"],
    ["Faturas", "/dashboard/invoices", "cartão crédito"],
    ["Contas e cartões", "/dashboard/general-accounts", "cartão banco conexão open finance saldo"],
    ["Investimentos", "/dashboard/investments", "corretora posições"],
    ["Dívidas", "/dashboard/debts", "empréstimo financiamento"],
    ["Metas", "/dashboard/goals", "objetivos"],
    ["Tags", "/dashboard/tags", "etiquetas"],
    ["Perfil e configurações", "/settings/profile", "conta"],
    ["Acesso de consultores", "/settings/consultants", "compartilhar"],
    ["Conectar uma IA (MCP)", "/settings/mcp", "agente claude"],
    ["Chaves de API", "/settings/api-keys", "token"],
  ]),
  site("Analítica", "https://analitica.auvp.com.br", [
    ["Início da Analítica", "/", "busca ativo"],
    ["Ações", "/acoes", "bolsa brasil b3"],
    ["FIIs", "/fiis", "fundos imobiliários"],
    ["ETFs", "/etfs", "fundos de índice"],
    ["FI-Agros", "/fiiagros", "agronegócio"],
    ["Stocks", "/stocks", "ações americanas eua"],
    ["REITs", "/reits", "imobiliário eua"],
    ["Renda fixa", "/renda-fixa", "tesouro cdb lci lca"],
    ["Índices", "/indices", "ibov ifix cdi"],
    ["Rankings", "/rankings/acoes", "maiores dividend yield"],
    ["Busca avançada", "/busca-avancada", "filtro screener"],
    ["Comparar ações", "/acoes/comparar", "comparador"],
    ["Agenda de dividendos", "/acoes/agenda-de-dividendos", "proventos"],
    ["Previsão de dividendos", "/acoes/previsao-de-dividendos", "proventos"],
    ["Agenda de resultados", "/agenda-de-resultados", "balanço trimestre"],
    ["Simulador de rentabilidade", "/simulador-de-rentabilidade", "cdi ipca"],
    ["Calculadoras", "/calculadoras", "juros compostos aposentadoria primeiro milhão"],
    ["Notícias", "/noticias", ""],
    ["Vídeos", "/videos", "análises"],
    ["Central de Transparência", "https://transparencia-analitica.auvp.com.br", "indicadores fórmulas"],
  ]),
  site("Minha AUVP", "https://minha.auvp.com.br", [
    ["Início do Minha AUVP", "/", "hub"],
    ["Lives", "/lives", "ao vivo gravadas"],
    ["Plano de estudos", "/plano-de-estudos", "aulas progresso"],
    ["Consultoria e ofertas", "/consultoria", "renda fixa"],
    ["Ecossistema", "/ecossistema", "produtos"],
    ["Perfil", "/perfil", "cadastro"],
    ["Assinaturas", "/perfil/assinaturas", "plano pagamento"],
    ["Informações pessoais", "/perfil/informacoes-pessoais", "cadastro dados"],
  ]),
  site("Ferramentas", "https://ferramentas.auvp.com.br", [
    ["Diagrama do Cerrado", "/carteira", "carteira aporte notas"],
    ["Orçamento doméstico", "/orcamento-domestico", "gastos"],
    ["Ativos, passivos e primeiro milhão", "/ferramentas", "simulador"],
    ["Aulas em Ferramentas", "/aulas", "curso"],
    ["Perguntas frequentes", "/faq", "ajuda"],
  ]),
  site("Comunidade", "https://comunidade.auvp.com.br", [
    ["Início da Comunidade", "/", "fórum"],
    ["Fóruns", "/forums/", "tópicos"],
    ["Busca", "/search/", "pesquisar"],
    ["Notificações", "/notifications/", ""],
    ["Artigos", "/artigos/", "base de conhecimento"],
    ["Lives na Comunidade", "/lives/", ""],
    ["Dicionário do Mercado", "/dicion%C3%A1rio/", "termos glossário"],
  ]),
  site("Outros sites", "", [
    ["Aulas da Escola", "https://www.aulasauvp.com.br/start", "curso"],
    ["Perfil de investidor (PIAR)", "https://piar.auvp.com.br", "suitability risco"],
    ["Conta de investimentos", "https://app.auvp.com.br/login", "capital"],
    ["Certificados", "https://certificado.auvp.com.br/certificados", "diploma"],
    ["Indica AUVP", "https://indica.auvp.com.br", "indicação amigos"],
    ["AUVP Pro", "https://app.auvp.pro", "certificação cpa"],
    ["AUVP Agro", "https://auvpagro.com.br/login", "soja milho boi"],
    ["AUVP News", "https://auvpnews.com.br", "notícias"],
    ["Site da AUVP", "https://www.auvp.com.br", ""],
  ]),
];

const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const EVERY = SITES.flatMap(({ name, links }) => links.map((link) => ({ ...link, site: name })));
/** Acha por nome, site ou assunto, sem ligar para acento. Quem tem a palavra no nome vem antes. */
export function searchLinks(text) {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const has = (value) => words.every((word) => plain(value).includes(word));
  return EVERY.filter((link) => has(`${link.site} ${link.title} ${link.words}`))
    .map((link, order) => ({ link, rank: (has(link.title) ? 0 : has(`${link.site} ${link.title}`) ? 1 : 2) * 1_000 + order }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ link }) => link);
}

const USUAL = ["Transações", "Orçamento", "Faturas", "Diagrama do Cerrado", "Agenda de dividendos", "Fóruns"];
/** As telas que a pessoa mais abre; enquanto não há uso, as mais comuns. */
export function favoriteLinks(visits = {}, count = 6) {
  const usual = USUAL.map((title) => EVERY.find((link) => link.title === title));
  const used = EVERY.filter((link) => visits[link.url] > 0).sort((a, b) => visits[b.url] - visits[a.url]);
  return [...new Set([...used, ...usual])].slice(0, count);
}

const PAGES = { stock: "acoes", fii: "fiis", etf: "etfs" };
/** Página do ativo na Analítica, quando ela existe para esse tipo. */
export const assetUrl = (code, type) =>
  PAGES[type] && /^[A-Z]{4}\d{1,2}$/.test(code) ? `https://analitica.auvp.com.br/${PAGES[type]}/${code}` : undefined;
/** Só telas da lista contam como visita: o resto (notícia, tópico) mudaria todo dia. */
export const isKnownLink = (url) => EVERY.some((link) => link.url === url);
