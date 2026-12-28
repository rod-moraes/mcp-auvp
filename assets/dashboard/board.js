/** O quadro: abas, posição dos widgets, desenho e gravação. A edição fica em edit.js. */
import { MONTHLY, forgetPages, load, readLayout, recall, writeLayout } from "./api.js";
import { place } from "./grid.js";
import { NO_FILTER, actions, isNow, page, shift, state } from "./state.js";
import {
  $, announce, away, capital, clock, empty, focusTitle, h, hideTip, icon, keepFocus, listOf, main, monthName, narrow, sized,
} from "./ui.js";
import { CATALOG, MODEL, cardOf, moduleOf } from "./widgets.js";

export const GAP = 20;
/** Altura de uma linha da grade: pequena, para cada widget ocupar só o que precisa. */
const UNIT = 4;
export const MODULE_NAMES = { financas: "Finanças", analitica: "Analítica", comunidade: "Comunidade", carteira: "Carteira", minha: "Minha AUVP", dicionario: "Dicionário" };

export const board = {
  tabs: structuredClone(MODEL),
  /** Enquanto a pessoa não muda nada, vale o modelo, que pode melhorar com o tempo. */
  custom: false,
  /** As abas de antes de voltar ao modelo. */
  previous: undefined,
  modules: [],
  editing: false,
  /** Widget na mão da pessoa: quem ocupa o lugar dele na grade é `slot`. */
  held: undefined,
};
/** O que a edição acrescenta ao desenho; preenchido por edit.js. */
export const hooks = { decorate() {}, undecorate() {}, shrink() {}, refresh() {} };
export const nodes = new Map();

export const currentTab = () => board.tabs.find((tab) => tab.id === state.tab) ?? board.tabs[0];
export const find = (id) => currentTab().widgets.find((item) => item.id === id);
export const random = () => Math.random().toString(36).slice(2, 8).padEnd(6, "0");
export const isOn = (card) => { const name = moduleOf(card); return !name || board.modules.includes(name); };
/** No computador vale a ordem da lista; no celular, a ordem própria de lá. */
export function ordered(tab = currentTab()) {
  const items = tab.widgets.filter(cardOf);
  if (!narrow.matches) return items;
  const rank = new Map(items.map((item, index) => [item.id, item.m ?? 1000 + index]));
  return [...items].sort((a, b) => rank.get(a.id) - rank.get(b.id));
}

// ---------- gravar ----------
let timer;
let unsaved = {};
let revision;
/** A última que o servidor confirmou: se uma gravação falha, a próxima parte dela. */
let confirmed;
/** Preferência grava só preferência: uma janela antiga não leva as abas dela junto. */
async function flush() {
  clearTimeout(timer);
  timer = undefined;
  const sending = unsaved;
  if (!sending.tabs && !sending.prefs) return;
  unsaved = {};
  const change = {};
  if (sending.prefs) change.prefs = { theme: state.theme, hidden: state.hidden, shortcuts: state.shortcuts, etfAsStock: state.etfAsStock, visits: state.visits };
  if (sending.tabs) {
    const next = random();
    Object.assign(change, { tabs: board.custom ? board.tabs : null, revision: next, ...(revision ? { base: revision } : {}) });
    revision = next;
  }
  const status = await writeLayout(change);
  if (status === 204) {
    if (sending.tabs) confirmed = change.revision;
    if (!unsaved.tabs && !unsaved.prefs) $("unsaved").replaceChildren();
    return;
  }
  revision = confirmed;
  if (status === 409) return reload();
  unsaved = { ...sending, ...unsaved };
  $("unsaved").replaceChildren(problem(status ? "O arquivo do painel não aceitou a mudança." : "O servidor MCP não respondeu.", undefined, "Mudanças não salvas", () => void flush()));
}
function save(what) {
  unsaved = { ...unsaved, ...what };
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}
export const savePrefs = () => save({ prefs: true });
export const saveTabs = () => save({ tabs: true });
export const flushNow = () => (unsaved.tabs || unsaved.prefs ? flush() : undefined);
addEventListener("pagehide", () => void flushNow());

/** Outra janela mudou as abas: fica com as dela, que são as mais novas. */
async function reload() {
  const saved = await readLayout().catch(() => undefined);
  if (!saved) return;
  adopt(saved);
  state.tab = currentTab().id;
  nodes.clear();
  hooks.refresh({ reset: true });
  await draw();
  $("unsaved").replaceChildren(h("div", { class: "problem", role: "alert" }, icon("info"), h("div", {},
    h("strong", {}, "O painel mudou em outra janela"), h("p", {}, "Esta janela agora mostra a versão mais nova. Se você tinha acabado de mudar algo aqui, faça de novo."),
    h("button", { type: "button", onclick: () => $("unsaved").replaceChildren() }, "Entendi"))));
}
function adopt(saved) {
  board.modules = saved.modules ?? [];
  board.custom = Boolean(saved.tabs?.length);
  board.tabs = board.custom ? saved.tabs : structuredClone(MODEL);
  board.previous = saved.previous;
  revision = confirmed = saved.revision;
}
/** Abas salvas neste computador; sem elas, o modelo. */
export const start = adopt;

// ---------- posição ----------
/** Sempre múltipla da linha da grade, para nada somar meio passo. */
export const heightOf = (widget) => { const node = nodes.get(widget.id); return node && !node.hidden ? Math.ceil((node.offsetHeight + GAP) / UNIT) * UNIT : 0; };
export function layout({ slide = false } = {}) {
  const { held } = board;
  const items = ordered().filter((item) => nodes.has(item.id));
  const calm = !slide || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const before = calm ? undefined : new Map(items.map((item) => [item.id, nodes.get(item.id).getBoundingClientRect()]));
  // Só quem abre a página fica direto no fundo, sem caixa.
  const first = items.find((item) => !nodes.get(item.id).hidden && (narrow.matches || item.x === 1));
  for (const item of items) if (cardOf(item).kind === "lead") nodes.get(item.id).classList.toggle("lead", item === first && !board.editing);
  if (narrow.matches) {
    items.forEach((item, index) => { const { style } = nodes.get(item.id); style.gridArea = ""; style.order = index; });
  } else {
    const spots = place(items, held ? held.heightOf : heightOf);
    for (const item of items) {
      const { y, height } = spots.get(item.id);
      const { style } = held?.id === item.id && held.slot ? held.slot : nodes.get(item.id);
      style.order = "";
      style.gridArea = `${y / UNIT + 1} / ${item.x} / span ${Math.max(1, height / UNIT)} / span ${item.w}`;
    }
  }
  if (calm) return;
  for (const item of items) {
    if (held?.id === item.id) continue;
    const node = nodes.get(item.id);
    const [was, now] = [before.get(item.id), node.getBoundingClientRect()];
    const [x, y] = [was.left - now.left, was.top - now.top];
    if (x || y) node.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: 160, easing: "ease-out" });
  }
}
const sizes = new ResizeObserver(() => { if (!board.held) layout(); });
narrow.addEventListener("change", () => sync());
/** O topo muda de altura com muitas abas: quem gruda embaixo dele precisa saber. */
new ResizeObserver(([entry]) => document.documentElement.style.setProperty("--topo", `${Math.round(entry.target.offsetHeight)}px`)).observe(document.querySelector(".top"));

// ---------- cartões ----------
/** Do tamanho do que vem, para a página não pular quando chegar. */
const skeleton = (tall) => {
  const node = h("div", { class: "skeleton" }, h("span", { class: "hidden" }, "Carregando…"), h("i"), h("i"), h("i"));
  return tall ? sized(node, "minHeight", `${tall[narrow.matches ? 1 : 0]}px`) : node;
};
/** O que obriga a refazer o cartão: outro ativo, outro gráfico. Mudar de lugar, não. */
const madeOf = ({ type, pick, chart }) => JSON.stringify([type, pick, chart]);
export function build(widget) {
  const card = cardOf(widget);
  const node = h("section", { class: ["card", card.kind, card.heading === "month" && "of-month"].filter(Boolean).join(" "), "data-card": widget.type, "data-id": widget.id },
    h("div", { class: "head" }, h("h2", {}, card.title),
      card.open && away(card.open[1], h("span", { class: "goes" }, card.open[0]), h("span", { class: "hidden" }, `: ${card.title}`), icon("out")),
      card.chart && h("button", { type: "button", class: "icon quiet-icon", "aria-label": `Ajustar gráfico: ${card.title}`, title: "Ajustar gráfico", "data-key": `tune-${widget.id}`, onclick: () => actions.tune(widget.id) }, icon("tune"))),
    card.sub && h("p", { class: "sub" }, card.sub), h("div", { class: "body" }, skeleton(card.tall)));
  return node;
}

let updated = [];
let failures = [];
let stale = [];
const problem = (message, titles, title = "Não deu para carregar", retry = () => draw({ keep: true })) =>
  h("div", { class: "problem", role: "alert" }, icon("critical"), h("div", {},
    h("strong", {}, titles ? `${title}: ${listOf.format(titles)}` : title),
    h("p", {}, message),
    h("button", { type: "button", onclick: retry }, "Tentar de novo")));
/** A mesma falha em vários cartões vira um aviso só, no topo. */
function gatherFailures() {
  const same = failures.filter((item) => item.message === failures[0]?.message);
  $("notice").replaceChildren();
  if (stale.length) {
    $("notice").replaceChildren(problem(`${stale[0].stale} Os números na tela são das ${clock(stale.map((item) => item.updatedAt).sort()[0])}.`, undefined, "Não deu para atualizar"));
  }
  if (same.length < 2) return;
  for (const { node } of same) node.hidden = !board.editing;
  $("notice").replaceChildren(problem(same[0].message, same.map((item) => item.title)));
}

/** Preenche um widget: primeiro com o que já se sabe, depois com a resposta nova. */
export async function fill(widget, node, { current = page.view, refresh = false, keep = false, local = false, preview } = {}) {
  const card = cardOf(widget);
  const shown = board.editing || Boolean(preview);
  /** Resposta atrasada: a tela, ou a prévia, já é outra. */
  const gone = () => (preview ? !preview() : current !== page.view || nodes.get(widget.id) !== node);
  const body = node.querySelector(".body");
  const heading = node.querySelector("h2");
  // Na edição, o que está escondido também precisa aparecer para ser movido.
  const absent = (why) => { node.hidden = !shown; node.setAttribute("aria-busy", "false"); body.replaceChildren(empty(why)); };
  heading.textContent = card.heading === "month" ? capital(monthName(state.month))
    : card.heading === "suffix" ? `${card.title} de ${monthName(state.month)}`
      : card.heading === "after" ? `${card.title}, ${monthName(state.month)}`
        : (!isNow() && card.past) || card.title;
  if (!isOn(card)) return absent(`Precisa do módulo ${MODULE_NAMES[moduleOf(card)]}, que está desligado neste servidor.`);
  if (card.onlyNow && !isNow()) return absent("Só aparece no mês atual.");
  const names = [...card.needs, ...(card.optional ?? [])];
  // Sem dados da AUVP (uma busca, atalhos): redesenhar só apagaria o que a pessoa digitou.
  if (!names.length && keep && node.dataset.ready) return;
  const options = { refresh, pick: card.ask, ...(card.now ? { month: state.currentMonth } : {}) };

  function show(results) {
    node.setAttribute("aria-busy", "false");
    body.style.minHeight = "";
    const needed = results.slice(0, card.needs.length);
    if (needed.some((result) => result.status === "off")) return absent("Módulo desligado neste servidor.");
    const failed = needed.find((result) => result.status === "error");
    if (failed) {
      node.hidden = false;
      body.replaceChildren(problem(failed.message));
      if (!preview) failures.push({ node, title: heading.textContent, message: failed.message });
      return;
    }
    try {
      const input = { pick: widget.pick, missing: names.filter((_, position) => results[position].status === "error") };
      names.forEach((name, position) => { input[name] = results[position].data; });
      const made = card.render(input);
      if (made === undefined) return absent("Nada para mostrar agora.");
      node.hidden = false;
      // O que a pessoa abriu continua aberto.
      const open = [...body.querySelectorAll("details")].map((item) => item.open);
      keepFocus(() => body.replaceChildren(...[made].flat().filter(Boolean)));
      [...body.querySelectorAll("details")].forEach((item, position) => { if (open[position]) item.open = true; });
      node.dataset.ready = "1";
      if (board.editing && !preview) hooks.shrink(node);
    } catch (error) {
      console.error(error);
      body.replaceChildren(empty("A AUVP devolveu dados em um formato inesperado."));
    }
  }

  const last = names.map((name) => recall(name, options));
  const known = last.every(Boolean);
  if (known) show(last);
  let results = last;
  if (!known || (!local && names.length)) {
    let waiting;
    if (!known) {
      node.setAttribute("aria-busy", "true");
      // O número de um mês sob o nome de outro engana: se demorar, sai da tela.
      if (keep) waiting = setTimeout(() => {
        if (gone()) return;
        body.style.minHeight = `${body.offsetHeight}px`;
        body.replaceChildren(skeleton());
      }, 150);
    }
    results = await Promise.all(names.map((name) => load(name, options)));
    clearTimeout(waiting);
    if (gone()) return;
    if (!known || results.some((result, position) => result.updatedAt !== last[position].updatedAt)) show(results);
  }
  if (preview) return;
  updated.push(...results.map((result) => result.updatedAt).filter(Boolean));
  stale.push(...results.filter((result) => result.stale));
}

// ---------- desenho ----------
/** Deixa na tela exatamente os widgets da aba, na ordem certa. Devolve os novos. */
function mount() {
  const items = ordered();
  for (const [id, node] of nodes) {
    const item = items.find((other) => other.id === id);
    if (item && node.dataset.made === madeOf(item)) continue;
    sizes.unobserve(node);
    nodes.delete(id);
  }
  const fresh = items.filter((item) => !nodes.has(item.id));
  for (const item of fresh) {
    const node = build(item);
    node.dataset.made = madeOf(item);
    nodes.set(item.id, node);
    if (board.editing) hooks.decorate(node, item);
    sizes.observe(node);
  }
  const focused = main.contains(document.activeElement) ? document.activeElement : undefined;
  main.replaceChildren(...(items.length ? items.map((item) => nodes.get(item.id)) : [blank()]));
  if (focused?.isConnected) focused.focus({ preventScroll: true });
  layout();
  return fresh;
}
const blank = () => h("div", { class: "blank" }, h("h2", {}, "Esta aba está vazia"), h("p", { class: "state" }, "Escolha widgets e gráficos, e arraste cada um para o lugar que preferir."),
  h("button", { type: "button", class: "primary with-icon", "data-key": "blank-add", onclick: () => actions.addWidget() }, icon("plus"), "Adicionar widget"), hooks.starters?.());

export function drawControls() {
  state.monthly = currentTab().widgets.map(cardOf).filter(Boolean)
    .some((card) => !card.now && [...card.needs, ...(card.optional ?? [])].some((name) => MONTHLY.has(name)));
  const oldest = shift(state.currentMonth, -35);
  $("month").value = state.month;
  $("previous").disabled = state.month <= oldest;
  $("next").disabled = state.month >= state.currentMonth;
  $("month-control").hidden = !state.monthly;
  $("hide").setAttribute("aria-pressed", state.hidden);
  $("hide").querySelector("use").setAttribute("href", state.hidden ? "#i-eye-off" : "#i-eye");
  $("hide").title = state.hidden ? "Mostrar valores" : "Ocultar valores";
  const tab = currentTab();
  document.title = `${tab.name} | Painel AUVP`;
  const focused = document.activeElement?.closest("#tabs a")?.hash;
  $("tabs").replaceChildren(...board.tabs.map((item) => h("a", { href: `#${item.id}`, "aria-current": item === tab && "page" }, icon(item.icon ?? "star"), h("span", {}, item.name))));
  if (focused) [...$("tabs").children].find((item) => item.hash === focused)?.focus({ preventScroll: true });
  fitTop();
}
/** Abas que não cabem ao lado dos botões ganham uma linha só delas. */
function fitTop() {
  const top = document.querySelector(".top");
  // Mede sempre com o seletor de mês: se não, o topo pularia entre abas com e sem ele.
  const month = $("month-control");
  const { hidden } = month;
  month.hidden = false;
  top.classList.remove("two");
  top.classList.toggle("two", $("tabs").scrollWidth > $("tabs").clientWidth + 1);
  month.hidden = hidden;
  const [box, tab] = [$("tabs"), $("tabs").querySelector("[aria-current]")];
  // Só a faixa de abas anda: `scrollIntoView` mexeria também na página.
  if (tab) box.scrollLeft = tab.offsetLeft - box.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2;
}
addEventListener("resize", fitTop);

/**
 * `keep` aproveita os cartões da tela; `local` redesenha só com o que já está na
 * página, sem esperar a rede: ocultar valores precisa ser na hora.
 */
export function draw({ refresh = false, keep = false, local = false } = {}) {
  const current = ++page.view;
  hideTip();
  updated = [];
  failures = [];
  stale = [];
  page.applyFilter = undefined;
  page.pendingFocus = undefined;
  drawControls();
  if (refresh) forgetPages();
  if (!keep) {
    const inside = main.contains(document.activeElement) && document.activeElement !== main;
    $("notice").replaceChildren();
    for (const node of nodes.values()) sizes.unobserve(node);
    nodes.clear();
    mount();
    if (inside && !state.jump) focusTitle(main.querySelector(".card"));
  }

  hooks.refresh();
  $("refresh").disabled = true;
  const filled = Promise.all(ordered().map((widget) => fill(widget, nodes.get(widget.id), { current, refresh, keep, local })));
  layout();
  return filled.then(() => {
    if (current !== page.view) return;
    $("refresh").disabled = false;
    gatherFailures();
    layout();
    if (state.jump) { const type = state.jump; state.jump = false; showWidget(type); }
    const oldest = updated.sort()[0];
    $("footer").textContent = `${oldest ? `Consultado na AUVP às ${clock(oldest)}. ` : ""}Painel local, só leitura. Não é recomendação de investimento.`;
  });
}
/** Depois de uma edição: acerta a tela sem recarregar o que não mudou. */
export function sync() {
  const before = state.monthly;
  const fresh = mount();
  drawControls();
  for (const widget of fresh) void fill(widget, nodes.get(widget.id)).then(layout);
  hooks.refresh({ all: true });
  // Sem nenhum widget de mês, a aba volta a falar de hoje.
  if (before !== state.monthly && state.month !== state.currentMonth) void draw({ keep: true });
}

// ---------- ir de um widget a outro ----------
const has = (tab, type) => isOn(CATALOG[type]) && tab.widgets.some((item) => item.type === type);
const whereIs = (type) => (has(currentTab(), type) ? currentTab() : board.tabs.find((tab) => has(tab, type)))?.id;
function showWidget(type) {
  const node = main.querySelector(`[data-card="${type}"]`);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  node?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  focusTitle(node);
}
function goToWidget(type) {
  const id = whereIs(type);
  if (!id) return;
  if (id === state.tab) return showWidget(type);
  state.jump = type;
  location.hash = id;
}
function explore(filter) {
  // Sem a lista em nenhuma aba, a de Finanças serve.
  if (!whereIs("transactions")) return void open(CATALOG.transactions.open[1], "_blank", "noopener,noreferrer");
  state.filter = { ...NO_FILTER, ...filter };
  if (whereIs("transactions") === state.tab) page.applyFilter?.();
  goToWidget("transactions");
}
function goTo(month) {
  if (month === state.month || month > state.currentMonth || month < shift(state.currentMonth, -35)) return;
  state.month = month;
  // O dia escolhido não existe no outro mês.
  state.filter.date = "";
  void draw({ keep: true }).then(() => {
    if (state.month === month) announce(`${capital(monthName(month))}. ${main.querySelector(".verdict")?.textContent ?? ""}`);
  });
}
Object.assign(actions, { draw, explore, goTo, goToWidget, whereIs, savePrefs });
export const tabFromHash = () => (board.tabs.some((tab) => tab.id === location.hash.slice(1)) ? location.hash.slice(1) : board.tabs[0].id);
export const tabAt = (index) => board.tabs[index]?.id;
