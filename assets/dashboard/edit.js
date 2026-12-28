/** Modo de edição: mover, alargar, remover, abas, desfazer. O quadro está em board.js. */
import { GAP, board, currentTab, draw, find, flushNow, heightOf, hooks, layout, nodes, ordered, random, saveTabs, sync } from "./board.js";
import { openCatalog, ownCodes } from "./catalog.js";
import { byPosition, dropAt, fitColumn, freeColumn, place, resize, step, stride, swap } from "./grid.js";
import { parseCodes } from "./sources.js";
import { actions, state } from "./state.js";
import { $, afterPress, announce, h, icon, keepFocus, main, narrow } from "./ui.js";
import { CATALOG, MODEL, STARTERS, cardOf, entryOf } from "./widgets.js";

const WIDTHS = [[3, "Um quarto"], [4, "Um terço"], [6, "Metade"], [8, "Dois terços"], [9, "Três quartos"], [12, "Largura toda"]];
const ICONS = [["overview", "Casa"], ["spending", "Cartão"], ["invest", "Gráfico"], ["calendar", "Agenda"], ["book", "Livro"], ["chat", "Conversa"], ["star", "Estrela"]];
export const MOST_WIDGETS = 40;
const past = [];

// ---------- mudar e desfazer ----------
const snapshot = () => JSON.stringify({ tabs: board.tabs, custom: board.custom, previous: board.previous, tab: state.tab });
function remember(before) {
  past.push(before);
  if (past.length > 60) past.shift();
}
/** `field`: a mudança veio de um campo de texto ou de uma lista. */
export function change(edit, said, { field = false } = {}) {
  const before = snapshot();
  edit();
  if (snapshot() === before) return false;
  remember(before);
  board.custom = true;
  if (field) afterPress(sync);
  else sync();
  saveTabs();
  if (said) announce(typeof said === "function" ? said() : said);
  return true;
}
function restore(value) {
  const before = state.tab;
  Object.assign(board, { tabs: value.tabs, custom: value.custom, previous: value.previous });
  state.tab = board.tabs.some((tab) => tab.id === value.tab) ? value.tab : board.tabs[0].id;
  saveTabs();
  if (state.tab === before) sync();
  else location.hash = state.tab;
}
export function undo() {
  const last = past.pop();
  if (!last) return;
  hideToast();
  restore(JSON.parse(last));
  announce("Desfeito");
  // O botão "Desfazer" se desativa no último passo, e o foco cairia no nada.
  setTimeout(() => { if (document.activeElement === document.body) $("bar").querySelector("button")?.focus({ preventScroll: true }); });
}
function backToModel() {
  remember(snapshot());
  restore({ tabs: structuredClone(MODEL), custom: false, previous: board.tabs, tab: state.tab });
  toast("Todas as abas voltaram ao modelo.");
}
function bringBack() {
  remember(snapshot());
  restore({ tabs: board.previous, custom: true, previous: undefined, tab: state.tab });
  announce("Seu painel voltou");
}

let hiding;
function hideToast() { clearTimeout(hiding); $("toast").hidden = true; }
/** O que sumiu da tela pode voltar: diz na hora, com o botão ao lado. */
function toast(text) {
  clearTimeout(hiding);
  $("toast").replaceChildren(h("span", {}, text), h("button", { type: "button", onclick: undo }, "Desfazer"));
  $("toast").hidden = false;
  announce(`${text} Desfazer traz de volta`);
  hiding = setTimeout(hideToast, 10_000);
}

// ---------- mover, alargar, remover ----------
export const nameOf = (widget) => { const card = cardOf(widget); return widget.pick || card.chart ? card.title : entryOf(widget)?.name ?? card.title; };
const spotOf = (widget) => {
  const items = ordered();
  const at = `${items.findIndex((item) => item.id === widget.id) + 1} de ${items.length}`;
  return narrow.matches ? `posição ${at}` : `coluna ${widget.x}, posição ${at}`;
};
const setWidgets = (widgets) => { currentTab().widgets = widgets; };
function move(id, direction) {
  const done = change(() => {
    if (!narrow.matches) {
      const { widgets } = currentTab();
      const moved = step(widgets, id, direction, heightOf);
      if (moved !== widgets) setWidgets(moved);
      return;
    }
    // A ordem do celular é só dele: a do computador não muda.
    const items = ordered();
    const from = items.findIndex((item) => item.id === id);
    const to = from + ({ up: -1, down: 1 }[direction] ?? 0);
    if (to === from || to < 0 || to >= items.length) return;
    items.splice(to, 0, ...items.splice(from, 1));
    items.forEach((item, index) => { find(item.id).m = index; });
  }, () => `${nameOf(find(id))}, ${spotOf(find(id))}`);
  if (!done) announce(`${nameOf(find(id))} já está no limite`);
  nodes.get(id)?.scrollIntoView({ block: "nearest" });
}
const widthName = (w) => WIDTHS.find(([value]) => value === w)?.[1] ?? `${w} de 12`;
const setWidth = (id, w, field) => change(() => setWidgets(resize(currentTab().widgets, id, w, heightOf)), () => `${nameOf(find(id))}, ${widthName(w)}`, { field });
function widen(id, delta) {
  const widget = find(id);
  const sizes = WIDTHS.map(([value]) => value).filter((value) => value >= cardOf(widget).min);
  const next = delta > 0 ? sizes.find((value) => value > widget.w) : sizes.findLast((value) => value < widget.w);
  if (next) setWidth(id, next);
}
function remove(id) {
  const widget = find(id);
  const items = ordered();
  const next = items[items.findIndex((item) => item.id === id) + 1] ?? items.at(-2);
  const name = nameOf(widget);
  change(() => setWidgets(currentTab().widgets.filter((item) => item.id !== id)));
  toast(`${name} saiu da aba.`);
  (nodes.get(next?.id)?.querySelector(".handle") ?? $("bar").querySelector("button"))?.focus({ preventScroll: true });
}
/** Põe um widget novo na coluna mais vazia. Devolve o id dele. */
export function add(made) {
  const widget = { id: `${made.type}-${random()}`, ...made };
  change(() => {
    const { widgets } = currentTab();
    setWidgets([...widgets, { ...widget, x: freeColumn(widgets, widget.w, heightOf) }]);
  }, () => `${nameOf(widget)} adicionado`);
  return widget.id;
}
/** Troca o ativo, o fórum ou o gráfico de um widget que já está na aba. */
export const adjust = (id, made, options) => change(() => { Object.assign(find(id), made); }, () => `${nameOf(find(id))} atualizado`, options);

// ---------- barra de cada widget ----------
/** Recolhido na proporção do tamanho real: o desenho da aba continua o mesmo. */
function shrink(node) {
  const body = node.querySelector(".body");
  // Cortado, um gráfico mostraria só a grade: ele aparece inteiro, em miniatura.
  const whole = Boolean(body.querySelector(".chart"));
  node.classList.toggle("whole", whole);
  body.style.maxHeight = whole ? "" : `${Math.round(Math.min(220, Math.max(72, body.scrollHeight * 0.4)))}px`;
}
function decorate(node, widget) {
  const { id } = widget;
  const card = cardOf(widget);
  const name = nameOf(widget);
  node.querySelector(".body").inert = true;
  shrink(node);
  const button = (symbol, label, onclick) => h("button", { type: "button", class: "icon", "aria-label": `${label}: ${name}`, title: label, "data-key": `${symbol}-${id}`, onclick }, icon(symbol));
  const handle = h("button", {
    type: "button", class: "icon handle", "aria-label": `Mover ${name}. Arraste ou use as setas do teclado; com Shift, as setas mudam a largura`, title: "Arraste, ou clique para usar as setas", "data-key": `handle-${id}`,
    onkeydown: (event) => {
      const direction = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[event.key];
      if (direction) {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey && !narrow.matches && /Left|Right/.test(event.key)) widen(id, direction === "right" ? 1 : -1);
        else move(id, direction);
      }
      if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); remove(id); }
    },
  }, icon("grab"));
  const steps = [button("up", "Subir", () => move(id, "up")), button("down", "Descer", () => move(id, "down"))];
  const sizes = WIDTHS.filter(([value]) => value >= card.min);
  if (!sizes.some(([value]) => value === widget.w)) sizes.push([widget.w, widthName(widget.w)]);
  const tools = h("div", {
    class: "tools", role: "group", "aria-label": name,
    // A faixa inteira arrasta com o mouse; no toque, só a alça, para a página ainda rolar.
    onpointerdown: (event) => { if (event.target.closest(".handle") || (event.pointerType === "mouse" && !event.target.closest("button, select"))) drag(event, id, "move"); },
  },
    handle, h("strong", { title: name }, name),
    narrow.matches ? steps : h("span", { class: "nudge" }, steps,
      button("left", "Para a esquerda", () => move(id, "left")), button("right", "Para a direita", () => move(id, "right")),
      h("select", { "aria-label": `Largura: ${name}`, "data-key": `width-${id}`, onchange: (event) => setWidth(id, Number(event.target.value), true) }, sizes.map(([value, label]) => h("option", { value, selected: value === widget.w }, label)))),
    card.chart && button("tune", "Ajustar gráfico", () => actions.tune(id)),
    button("close", "Remover", () => remove(id)));
  node.prepend(...[tools, !card.chart && card.pick && picker(widget)].filter(Boolean));
  if (!narrow.matches) node.append(h("div", { class: "grip", title: "Arraste para mudar a largura", onpointerdown: (event) => drag(event, id, "resize") }));
}
function undecorate(node) {
  for (const part of node.querySelectorAll(":scope > :is(.tools, .picker, .grip)")) part.remove();
  const body = node.querySelector(".body");
  body.inert = false;
  body.style.maxHeight = "";
  node.classList.remove("whole");
}
/** Escolha do ativo, do ranking ou do fórum. */
function picker(widget) {
  const { pick } = CATALOG[widget.type];
  const set = (value) => adjust(widget.id, { pick: value }, { field: true });
  const key = `pick-${widget.id}`;
  return h("label", { class: "picker" }, pick.label, pick.options
    ? h("select", { "data-key": key, onchange: (event) => set(event.target.value) }, pick.options.map(([value, label]) => h("option", { value, selected: value === widget.pick }, label)))
    : h("input", {
        type: "text", value: widget.pick, placeholder: pick.placeholder, maxlength: 12, autocapitalize: "characters", autocomplete: "off", spellcheck: "false", list: ownCodes(), "data-key": key,
        onchange: (event) => { const code = parseCodes(event.target.value, 1); if (code) set(code); else event.target.value = widget.pick; },
      }));
}

// ---------- arrastar ----------
/** O widget segue a mão e um espaço tracejado mostra onde ele vai cair. */
function drag(event, id, mode) {
  if (event.button) return;
  event.preventDefault();
  const node = nodes.get(id);
  const target = event.currentTarget;
  // `preventDefault` tira o foco automático: sem isto, as setas moveriam outro widget.
  node.querySelector(".handle").focus({ preventScroll: true });
  const tab = currentTab();
  const before = snapshot();
  const { widgets } = tab;
  const box = node.getBoundingClientRect();
  const grab = { x: event.clientX - box.left, y: event.clientY - box.top };
  const heights = new Map(widgets.map((item) => [item.id, heightOf(item)]));
  const known = (item) => heights.get(item.id);
  const own = widgets.find((item) => item.id === id);
  const from = place(widgets, known).get(id).y;
  const floating = mode === "move" && !narrow.matches;
  const { paddingLeft, paddingTop, paddingRight } = getComputedStyle(main);
  const slot = floating ? h("div", { class: "slot", "aria-hidden": "true" }) : undefined;
  board.held = { id, slot, heightOf: known };
  let at = event;
  let moved = false;
  let frame;
  target.setPointerCapture(event.pointerId);

  const lift = () => {
    moved = true;
    node.classList.add("moving");
    document.body.classList.add("busy");
    if (!slot) return;
    slot.style.height = `${known(own) - GAP}px`;
    main.append(slot);
    Object.assign(node.style, { gridArea: "auto", position: "absolute", width: `${box.width}px`, height: `${box.height}px` });
  };
  const follow = () => {
    const outer = main.getBoundingClientRect();
    const [left, top] = [outer.left + parseFloat(paddingLeft), outer.top + parseFloat(paddingTop)];
    const column = (outer.width - parseFloat(paddingLeft) - parseFloat(paddingRight) + GAP) / 12;
    const y = at.clientY - grab.y - top;
    if (narrow.matches) {
      const others = ordered().filter((item) => item.id !== id);
      let sum = 0;
      const index = others.findIndex((item) => { const middle = sum + known(item) / 2; sum += known(item); return middle > y; });
      others.splice(index < 0 ? others.length : index, 0, find(id));
      others.forEach((item, position) => { find(item.id).m = position; });
    } else if (mode === "resize") {
      const wide = (at.clientX - node.getBoundingClientRect().left + GAP / 2) / column;
      const fits = WIDTHS.map(([value]) => value).filter((value) => value >= cardOf(own).min && own.x + value <= 13);
      const w = fits.sort((a, b) => Math.abs(a - wide) - Math.abs(b - wide))[0] ?? own.w;
      tab.widgets = w === own.w ? widgets : dropAt(widgets, { ...own, w }, from, known);
      node.querySelector(".nudge select").value = w;
    } else {
      node.style.left = `${at.clientX - grab.x - outer.left}px`;
      node.style.top = `${at.clientY - grab.y - outer.top}px`;
      const jump = stride(own.w);
      const x = fitColumn(Math.round((at.clientX - grab.x - left) / column / jump) * jump + 1, own.w);
      const beside = Math.abs(y - from) < known(own) / 2 && swap(widgets, id, x, known);
      tab.widgets = beside || dropAt(widgets, { ...own, x }, y, known);
    }
    layout({ slide: true });
  };
  /** Perto da borda, a página anda junto; mas só se a pessoa foi até lá. */
  const roll = () => {
    const gone = at.clientY - event.clientY;
    const edge = $("bar").getBoundingClientRect().bottom;
    const speed = at.clientY < Math.max(110, edge) && gone < -8 ? -12 : at.clientY > innerHeight - 70 && gone > 8 ? 12 : 0;
    if (speed && moved) { scrollBy(0, speed); follow(); }
    frame = requestAnimationFrame(roll);
  };
  const onmove = (next) => {
    at = next;
    // Um clique tremido não é arraste.
    if (!moved && Math.hypot(at.clientX - event.clientX, at.clientY - event.clientY) < 4) return;
    if (!moved) lift();
    follow();
  };
  let done = false;
  const finish = (keepIt) => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    target.removeEventListener("pointermove", onmove);
    removeEventListener("keydown", oncancel, true);
    node.classList.remove("moving");
    document.body.classList.remove("busy");
    slot?.remove();
    Object.assign(node.style, { position: "", width: "", height: "", left: "", top: "" });
    board.held = undefined;
    if (!moved) return;
    if (!keepIt) {
      Object.assign(board, (({ tabs, custom }) => ({ tabs, custom }))(JSON.parse(before)));
      return sync();
    }
    if (!narrow.matches) tab.widgets = byPosition(tab.widgets, known);
    if (snapshot() !== before) {
      remember(before);
      board.custom = true;
      saveTabs();
    }
    sync();
    announce(`${nameOf(find(id))}, ${mode === "resize" ? widthName(find(id).w) : spotOf(find(id))}`);
  };
  const oncancel = (key) => { if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); finish(false); } };
  target.addEventListener("pointermove", onmove);
  target.addEventListener("pointerup", () => finish(true), { once: true });
  target.addEventListener("pointercancel", () => finish(false), { once: true });
  addEventListener("keydown", oncancel, true);
  frame = requestAnimationFrame(roll);
}

// ---------- barra do painel ----------
/** Redesenha uma parte devolvendo o foco ao mesmo controle. */
export function refocus(box, redraw) {
  const old = box.contains(document.activeElement) ? document.activeElement : undefined;
  const { key } = old?.dataset ?? {};
  // Lido antes: ao sair da página, o campo perde a seleção e o que ainda não foi confirmado.
  const typed = ["text", "search"].includes(old?.type) && { value: old.value, from: old.selectionStart, to: old.selectionEnd };
  redraw();
  const next = key && box.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!next) return;
  next.focus({ preventScroll: true });
  if (typed) {
    if (typed.value) next.value = typed.value;
    next.setSelectionRange(typed.from, typed.to);
  }
}
let optionsOpen = false;
function drawBar() {
  const bar = $("bar");
  bar.hidden = !board.editing;
  if (!board.editing) return bar.replaceChildren();
  const { tabs } = board;
  const tab = currentTab();
  const index = tabs.indexOf(tab);
  const small = narrow.matches;
  const shiftTab = (delta) => change(() => { tabs.splice(index + delta, 0, ...tabs.splice(index, 1)); }, () => `Aba ${tab.name}, posição ${index + delta + 1} de ${tabs.length}`);
  const button = (key, label, onclick, props = {}) => h("button", { type: "button", "data-key": key, onclick, ...props }, props["aria-label"] ? icon(label) : label);
  // Vale para todas as abas, por isso não fica junto dos dados desta.
  const whole = board.custom || !board.previous
    ? button("model", "Voltar tudo ao modelo", backToModel, { disabled: !board.custom, title: "Vale para todas as abas" })
    : button("previous", "Recuperar meu painel", bringBack, { title: "As abas de antes de voltar ao modelo" });
  const own = [
    h("label", {}, "Nome", h("input", {
      type: "text", value: tab.name, maxlength: 30, "aria-label": "Nome da aba", "data-key": "tab-name",
      onchange: (event) => {
        const name = event.target.value.trim();
        if (name) change(() => { tab.name = name; }, `Aba renomeada para ${name}`, { field: true });
        else event.target.value = tab.name;
      },
    })),
    h("label", {}, "Ícone", h("select", { "data-key": "tab-icon", "aria-label": "Ícone da aba", onchange: (event) => change(() => { tab.icon = event.target.value; }, undefined, { field: true }) }, ICONS.map(([value, label]) => h("option", { value, selected: value === (tab.icon ?? "star") }, label)))),
    button("tab-left", "left", () => shiftTab(-1), { class: "icon", "aria-label": "Mover a aba para a esquerda", title: "Mover a aba para a esquerda", disabled: index === 0 }),
    button("tab-right", "right", () => shiftTab(1), { class: "icon", "aria-label": "Mover a aba para a direita", title: "Mover a aba para a direita", disabled: index === tabs.length - 1 }),
    h("button", { type: "button", class: "with-icon", "data-key": "tab-new", disabled: tabs.length >= 12, onclick: newTab }, icon("plus"), "Nova aba"),
    !small && h("span", { class: "push" }),
    button("tab-remove", "Excluir aba", removeTab, { disabled: tabs.length === 1 }),
  ];
  const full = tab.widgets.length >= MOST_WIDGETS;
  refocus(bar, () => bar.replaceChildren(
    h("div", { class: "bar-row" },
      h("button", { type: "button", class: "primary with-icon", "data-key": "add", disabled: full, title: full ? "A aba já tem 40 widgets" : false, onclick: () => actions.addWidget() }, icon("plus"), small ? "Adicionar" : "Adicionar widget"),
      button("undo", "Desfazer", undo, { disabled: !past.length }), !small && whole, h("span", { class: "push" }), button("done", "Concluir", toggleEditing)),
    small
      ? h("details", { class: "tab-options", open: optionsOpen, ontoggle: (event) => { optionsOpen = event.target.open; } }, h("summary", { "data-key": "tab-options" }, `Aba: ${tab.name}`), h("div", { class: "bar-row" }, own, whole))
      : h("div", { class: "bar-row" }, h("strong", {}, "Esta aba"), own)));
}
function newTab() {
  const id = `aba-${random()}`;
  change(() => { board.tabs.push({ id, name: "Nova aba", icon: "star", widgets: [] }); state.tab = id; }, "Aba criada. Escreva o nome dela");
  optionsOpen = true;
  location.hash = id;
  drawBar();
  const field = $("bar").querySelector('[data-key="tab-name"]');
  field.focus();
  field.select();
}
function removeTab() {
  const tab = currentTab();
  const index = board.tabs.indexOf(tab);
  const next = board.tabs[index + 1] ?? board.tabs[index - 1];
  change(() => { board.tabs = board.tabs.filter((item) => item !== tab); state.tab = next.id; });
  toast(`Aba ${tab.name} excluída.`);
  location.hash = next.id;
}
/** Aba vazia: um conjunto pronto para não começar do nada. */
function starters() {
  return h("div", { class: "starters" }, h("span", {}, "Ou comece com"), STARTERS.map(({ name, icon: symbol, widgets }) => h("button", {
    type: "button", class: "with-icon", "data-key": `starter-${name}`,
    onclick: () => {
      if (!board.editing) toggleEditing();
      change(() => {
        const tab = currentTab();
        tab.widgets = structuredClone(widgets).map((item) => ({ ...item, id: `${item.type}-${random()}` }));
        if (tab.name === "Nova aba") Object.assign(tab, { name, icon: symbol });
      }, `${name}: ${widgets.length} widgets adicionados`);
    },
  }, icon(symbol), name)));
}

export function toggleEditing() {
  board.editing = !board.editing;
  document.body.classList.toggle("editing", board.editing);
  for (const button of document.querySelectorAll("[data-edit]")) button.setAttribute("aria-pressed", board.editing);
  for (const [id, node] of nodes) {
    if (board.editing) decorate(node, find(id));
    else undecorate(node);
  }
  drawBar();
  hideToast();
  void draw({ keep: true, local: true });
  if (board.editing) $("bar").querySelector("button")?.focus({ preventScroll: true });
  else {
    $(narrow.matches ? "settings" : "edit").focus({ preventScroll: true });
    // Se uma gravação falhou, esta é a hora de tentar de novo.
    void flushNow();
  }
  announce(board.editing ? "Editando o painel" : "Edição concluída");
}

Object.assign(hooks, {
  decorate, undecorate, shrink, starters,
  refresh({ all = false, reset = false } = {}) {
    if (reset) past.length = 0;
    if (all && board.editing) keepFocus(() => { for (const [id, node] of nodes) { undecorate(node); decorate(node, find(id)); } });
    drawBar();
  },
});
Object.assign(actions, {
  tune: (id) => openCatalog({
    widget: find(id),
    done(made) {
      adjust(id, made);
      // O cartão foi refeito: o foco vai para o botão novo, no lugar do que abriu o diálogo.
      const node = nodes.get(id);
      setTimeout(() => (node.querySelector(`.tools [data-key="tune-${id}"]`) ?? node.querySelector(`[data-key="tune-${id}"]`))?.focus({ preventScroll: true }));
    },
  }),
  addWidget() {
    if (!board.editing) toggleEditing();
    openCatalog({
      add, full: () => currentTab().widgets.length >= MOST_WIDGETS,
      closed: (last) => {
        const node = nodes.get(last);
        node?.scrollIntoView({ block: "center" });
        (node?.querySelector(".handle") ?? $("bar").querySelector("button"))?.focus({ preventScroll: true });
      },
    });
  },
});
