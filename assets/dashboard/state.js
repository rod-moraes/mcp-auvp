/** O que a página inteira compartilha. Sem DOM, para qualquer módulo importar. */
export const NO_FILTER = { text: "", budget: "", account: "", date: "", kind: "" };
export const state = {
  month: undefined,
  currentMonth: undefined,
  hidden: false,
  shortcuts: true,
  etfAsStock: false,
  /** Quantas vezes cada tela da AUVP foi aberta. */
  visits: {},
  /** Aba aberta e se ela tem algum widget que muda com o mês. */
  tab: "",
  monthly: false,
  sort: {},
  transactionSort: { key: "date", down: true },
  filter: { ...NO_FILTER },
  /** Depois de carregar a aba, leva a este widget. */
  jump: false,
  /** Vazio até a pessoa digitar: o painel sugere o que está livre. */
  contribution: undefined,
  withMaturity: false,
};
/** O que muda a cada desenho da tela. */
export const page = {
  /** Aumenta a cada troca, para descartar respostas atrasadas. */
  view: 0,
  /** Aplica `state.filter` na lista de transações que está na tela. */
  applyFilter: undefined,
  /** O gráfico só é desenhado depois de medir a tela: guarda o foco até lá. */
  pendingFocus: undefined,
};
/** O que os widgets pedem ao quadro. Ele preenche; assim ninguém importa em círculo. */
export const actions = {};

export const todayIso = () => new Date().toLocaleDateString("en-CA");
export const shift = (month, delta) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
};
/** Aba sem mês fala sempre de agora. */
export const isNow = () => !state.monthly || state.month === state.currentMonth;
