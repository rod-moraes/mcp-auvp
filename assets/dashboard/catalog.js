/** Catálogo com prévia ao vivo, que também é o montador de gráficos. */
import { load, recall } from "./api.js";
import { MODULE_NAMES, build, currentTab, fill, isOn } from "./board.js";
import { TYPES, typesFor } from "./charts.js";
import { searchEntries, tickersIn, typeIn } from "./search.js";
import { SOURCES, cleanOptions, initialOptions, parseCodes } from "./sources.js";
import { $, afterPress, announce, empty, h, icon, narrow, plural } from "./ui.js";
import { CATALOG, CHARTS, ENTRIES, cardOf, entryOf, frameOf, moduleOf } from "./widgets.js";

const GROUPS = [...new Set(ENTRIES.map((entry) => entry.group))];
/** Fontes que aceitam um código, para quem digita "WEGE3" na busca. */
const BY_CODE = ["asset", "chart-quotes", "chart-versus", "dividends", "chart-indicator", "chart-results", "chart-etf"];
/** Destas, as que aceitam mais de um. */
const BY_CODES = ["chart-quotes", "chart-indicator"];

/** Sugere os ativos que a pessoa já tem. Devolve o id da lista. */
export function ownCodes() {
  const box = $("own-codes");
  const show = (result) => {
    const codes = [...new Set((result?.data?.positions ?? []).map((item) => item.code).filter((code) => /^[A-Z]{4}\d{1,2}$/.test(code ?? "")))].sort();
    if (codes.length !== box.children.length) box.replaceChildren(...codes.map((code) => h("option", { value: code })));
  };
  const known = recall("investments");
  if (known) show(known);
  else if (isOn(CATALOG.positions)) void load("investments").then(show);
  return box.id;
}

/**
 * Para adicionar: `add(made)`, `full()` e `closed(último id)`. Para ajustar um
 * gráfico que já existe: `widget` e `done(made)`.
 */
export function openCatalog({ add, full = () => false, closed, widget, done }) {
  const dialog = $("catalog");
  const tuning = Boolean(widget);
  let entry = tuning ? entryOf(widget) : undefined;
  let draft = tuning ? structuredClone(widget) : undefined;
  let group = "";
  let last;
  let turn = 0;
  let pause;
  /** Os códigos que estavam na busca quando o item foi escolhido. */
  let chosenFor = "";
  dialog.className = tuning ? "tuning" : "";
  dialog.setAttribute("aria-label", tuning ? "Ajustar gráfico" : "Adicionar widget");

  const chips = h("div", { class: "subjects", role: "group", "aria-label": "Assunto" });
  const listing = h("div", { class: "catalog-list" });
  const detail = h("div", { class: "catalog-detail" });
  const search = h("input", { type: "search", placeholder: "Buscar: dividendos, cartão, WEGE3", "aria-label": "Buscar widget", oninput: () => drawList(true) });
  const cancel = h("button", { type: "button", class: "icon", "aria-label": "Fechar", title: "Fechar", onclick: () => dialog.close() }, icon("close"));

  // ---------- lista ----------
  /** Quantos iguais a este já estão na aba. */
  const here = (item) => currentTab().widgets.filter((other) => entryOf(other) === item).length;
  const cardFor = (item) => cardOf(item.make());
  /** O código digitado na busca já vai no widget. */
  function madeOf(item) {
    const made = item.make();
    const codes = tickersIn(search.value);
    // O quadro confere se o tipo serve para o dado; se não, fica o melhor da fonte.
    if (made.chart && typeIn(search.value)) made.chart.type = typeIn(search.value);
    if (!codes.length || !BY_CODE.includes(item.key)) return made;
    if (made.chart) made.chart.options.codes = codes.slice(0, BY_CODES.includes(item.key) ? 4 : 1).join(" ");
    else made.pick = codes[0];
    return made;
  }
  function quickAdd(item, own = entry === item && draft && ["", chosenFor].includes(tickersIn(search.value).join(" "))) {
    last = add(own ? withoutPlace(draft) : madeOf(item));
    drawList();
    drawActions();
  }
  function drawList(typed) {
    const codes = tickersIn(search.value);
    const code = codes.join(", ");
    const byCode = (codes.length > 1 ? BY_CODES : BY_CODE).filter((key) => key !== "chart-etf" || code.endsWith("11"));
    const pool = group ? ENTRIES.filter((item) => item.group === group) : ENTRIES;
    const { found, close } = code ? { found: byCode.map((key) => ENTRIES.find((item) => item.key === key)), close: false } : searchEntries(pool, search.value);
    const searching = Boolean(search.value.trim());
    const key = dialog.contains(document.activeElement) && document.activeElement.dataset.key;
    chips.replaceChildren(...["", ...GROUPS].map((name) => h("button", {
      type: "button", "aria-pressed": String(name === group), "data-key": `group-${name}`, onclick: () => { group = name; drawList(); listing.scrollTop = 0; },
    }, name || "Todos", h("small", {}, ` ${name ? ENTRIES.filter((item) => item.group === name).length : ENTRIES.length}`))));
    const row = (item) => {
      const off = !isOn(cardFor(item));
      const count = here(item);
      const note = off ? `Precisa do módulo ${MODULE_NAMES[moduleOf(cardFor(item))]}, desligado neste servidor.` : item.about;
      return h("li", { class: item === entry && "chosen" },
        h("button", { type: "button", class: "entry", "aria-pressed": String(item === entry), "data-key": `see-${item.key}`, disabled: off, onclick: () => choose(item) },
          h("strong", {}, code ? `${item.name}: ${code}` : item.name), count > 0 && h("span", { class: "count with-icon" }, icon("check"), count > 1 ? `${count} nesta aba` : "Nesta aba"), h("small", {}, note)),
        h("button", { type: "button", class: "icon", "data-key": `add-${item.key}`, "aria-label": `Adicionar ${item.name}`, title: "Adicionar", disabled: off || full(), onclick: () => quickAdd(item) }, icon("plus")));
    };
    const rows = (items) => h("ul", { role: "list" }, items.map(row));
    const parts = (items, by) => [...new Set(items.map(by))].map((name) => h("section", {}, h("h3", {}, name), rows(items.filter((item) => by(item) === name))));
    listing.replaceChildren(...(!found.length ? [empty(`Nada com “${search.value.trim()}”. Tente orçamento, cartão, dividendos ou o código de um ativo.`)]
      : searching ? [close && h("p", { class: "muted" }, `Nada com “${search.value.trim()}” inteiro. Parecidos:`), rows(found)].filter(Boolean)
        : group === CHARTS ? parts(found, (item) => item.part)
          : parts(found, (item) => (item.part ? `${CHARTS}: ${item.part.toLowerCase()}` : item.group))));
    if (key) dialog.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    if (typed) announce(plural(found.length, "widget", "widgets"));
  }

  // ---------- prévia e escolhas ----------
  const withoutPlace = ({ id: _id, x: _x, m: _m, ...made }) => structuredClone(made);
  const types = h("div", { class: "types", role: "radiogroup", "aria-label": "Tipo de gráfico" });
  const options = h("div", { class: "options" });
  const preview = h("div", { class: "preview" });
  const buttons = h("div", { class: "catalog-actions" });
  const live = h("p", { class: "hidden live", role: "status" });

  function choose(item) {
    entry = item;
    draft = madeOf(item);
    chosenFor = tickersIn(search.value).join(" ");
    clearTimeout(pause);
    // A prévia do item anterior não pode ficar sob o nome deste.
    preview.replaceChildren();
    types.replaceChildren();
    drawList();
    drawDetail();
    dialog.classList.add("seeing");
    if (narrow.matches) detail.querySelector("button")?.focus();
  }
  function drawDetail() {
    if (!entry) {
      detail.replaceChildren(h("div", { class: "catalog-empty" }, h("p", {}, "Escolha um item para ver com os seus dados."), h("p", { class: "muted" }, "Ou use o + para adicionar direto.")));
      return;
    }
    const card = cardOf(draft);
    detail.replaceChildren(...[
      h("div", { class: "detail-head" },
        !tuning && h("button", { type: "button", class: "icon back", "aria-label": "Voltar à lista", onclick: () => { dialog.classList.remove("seeing"); listing.querySelector(".chosen .entry")?.focus(); } }, icon("left")),
        h("h2", {}, tuning ? "Ajustar gráfico" : entry.name), tuning && cancel),
      !tuning && h("p", { class: "muted" }, entry.about),
      options, card.chart && types, preview, buttons,
    ].filter(Boolean));
    drawOptions();
    drawActions();
    void drawPreview();
  }
  function drawOptions() {
    const field = (label, ...control) => h("label", {}, label, ...control);
    const select = (key, label, choices, value, onchange) => field(label, h("select", { "data-key": `option-${key}`, onchange: (event) => onchange(event.target.value) }, choices.map(([choice, name]) => h("option", { value: choice, selected: choice === value }, name))));
    /** O que a pessoa digita vale na hora; só a prévia espera uma pausa. O campo é corrigido quando ela sai dele. */
    const typing = (take) => (event) => {
      clearTimeout(pause);
      if (take(event.target.value)) pause = setTimeout(() => void drawPreview(), 450);
    };
    const codes = (key, label, value, most, onchange, take, hint = h("small", {})) => field(label, h("input", {
      type: "text", value, list: ownCodes(), autocapitalize: "characters", autocomplete: "off", spellcheck: "false", maxlength: 55, "data-key": `option-${key}`,
      placeholder: most > 1 ? "WEGE3 ITUB4, separados por espaço" : "Código, como BOVA11", oninput: typing((text) => { const parsed = parseCodes(text, most); if (parsed) take(parsed); return parsed; }),
      onchange: (event) => {
        const typed = event.target.value.toUpperCase().split(/[\s,;/]+/).filter(Boolean);
        const parsed = parseCodes(event.target.value, most);
        const lost = typed.filter((code) => !parsed?.split(" ").includes(code));
        // Código que some sem explicação parece defeito.
        hint.textContent = !parsed ? "Digite um código, como BOVA11." : lost.length ? `Ficou de fora: ${lost.join(", ")}.${typed.length > most ? ` O máximo é ${most}.` : ""}` : "";
        if (hint.textContent) announce(hint.textContent);
        if (parsed) { value = parsed; onchange(parsed); }
        event.target.value = value;
      },
    }), hint);
    const made = [];
    if (draft.chart) {
      const { data } = draft.chart;
      const chosen = cleanOptions(data, draft.chart.options);
      draft.chart.options = chosen;
      if (tuning) {
        const groups = [...new Set(Object.values(SOURCES).map((source) => source.group))];
        made.push(field("Dados", h("select", { "data-key": "option-data", onchange: (event) => { const { title } = draft.chart; draft.chart = { data: event.target.value, type: SOURCES[event.target.value].best, options: initialOptions(event.target.value), ...(title ? { title } : {}) }; entry = entryOf(draft); drawDetail(); options.querySelector('[data-key="option-data"]').focus(); } },
          groups.map((name) => h("optgroup", { label: name }, Object.entries(SOURCES).filter(([, source]) => source.group === name).map(([key, source]) => h("option", { value: key, selected: key === data }, source.name)))))));
      }
      const set = (key) => (value) => { draft.chart.options = { ...draft.chart.options, [key]: value }; redraw(); };
      for (const item of SOURCES[data].options) {
        made.push(item.codes ? codes(item.key, item.label, chosen[item.key], item.codes, set(item.key), (value) => { draft.chart.options = { ...draft.chart.options, [item.key]: value }; }) : select(item.key, item.label, item.choices, chosen[item.key], set(item.key)));
      }
      made.push(field("Título", h("input", {
        type: "text", value: draft.chart.title ?? "", maxlength: 60, placeholder: plainTitle(), "data-key": "option-title",
        oninput: typing((text) => { if (text.trim()) draft.chart.title = text.trim(); else delete draft.chart.title; return true; }),
      })));
    } else if (cardOf(draft).pick) {
      const { pick } = CATALOG[draft.type];
      const set = (value) => { draft.pick = value; redraw(); };
      made.push(pick.options ? select("pick", pick.label, pick.options, draft.pick, set) : codes("pick", pick.label, draft.pick, 1, set, (value) => { draft.pick = value; }));
    }
    options.hidden = !made.length;
    options.replaceChildren(...made);
  }
  /** Os campos ficam onde estão: refazê-los levaria embora o foco e o clique seguinte. */
  function redraw() {
    const title = options.querySelector('[data-key="option-title"]');
    if (title) title.placeholder = plainTitle();
    void drawPreview();
  }
  const plainTitle = () => cardOf({ ...draft, chart: { ...draft.chart, title: undefined } }).title;
  /** Só os tipos que servem para o dado escolhido; o quadro muda com as opções. */
  function drawTypes(frame) {
    const fits = frame?.rows?.length ? typesFor(frame) : [draft.chart.type];
    if (!fits.includes(draft.chart.type)) draft.chart.type = fits.includes(SOURCES[draft.chart.data].best) ? SOURCES[draft.chart.data].best : fits[0];
    const set = (type) => { draft.chart.type = type; void drawPreview(); };
    const mark = () => {
      for (const button of types.children) {
        const own = button.dataset.type === draft.chart.type;
        button.setAttribute("aria-checked", own);
        button.tabIndex = own ? 0 : -1;
        if (own) types.scrollLeft = button.offsetLeft - types.offsetLeft - 16;
      }
    };
    if ([...types.children].map((button) => button.dataset.type).join() === fits.join()) return mark();
    afterPress(() => {
      const focused = types.contains(document.activeElement);
      types.replaceChildren(...fits.map((type) => h("button", {
        type: "button", role: "radio", "data-type": type, onclick: () => set(type),
        onkeydown: (event) => {
          const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
          if (!step) return;
          event.preventDefault();
          const next = fits[(fits.indexOf(type) + step + fits.length) % fits.length];
          set(next);
          types.querySelector(`[data-type="${next}"]`)?.focus({ preventScroll: true });
        },
      }, icon(`t-${type}`), TYPES[type].name)));
      mark();
      if (focused) types.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
    });
  }
  async function drawPreview() {
    const own = ++turn;
    const alive = () => own === turn && dialog.open;
    const card = cardOf(draft);
    const make = () => { const node = build({ ...draft, id: "preview" }); node.querySelector(".quiet-icon")?.remove(); node.inert = true; return node; };
    const node = make();
    // Troca só quando o novo está pronto: a prévia não pisca a cada opção.
    if (preview.firstChild) preview.setAttribute("aria-busy", "true");
    else preview.append(make());
    if (draft.chart) {
      const names = [...card.needs, ...(card.optional ?? [])];
      const ask = { pick: card.ask };
      const known = names.map((name) => recall(name, ask));
      const results = known.every(Boolean) ? known : await Promise.all(names.map((name) => load(name, ask)));
      if (!alive()) return;
      const input = Object.fromEntries(names.map((name, index) => [name, results[index].data]));
      let frame;
      try { frame = card.needs.every((name) => input[name]) ? frameOf(draft.chart, input) : undefined; } catch (error) { console.error(error); }
      drawTypes(frame);
    }
    await fill({ ...draft, id: "preview" }, node, { preview: alive });
    if (!alive()) return;
    preview.replaceChildren(node);
    preview.removeAttribute("aria-busy");
  }
  function drawActions() {
    if (!entry) return;
    if (tuning) {
      buttons.replaceChildren(
        h("button", { type: "button", class: "primary", "data-key": "tune-save", onclick: () => { done({ chart: draft.chart }); dialog.close(); } }, "Salvar gráfico"),
        h("button", { type: "button", onclick: () => dialog.close() }, "Cancelar"));
      return;
    }
    const count = here(entry);
    const focused = buttons.contains(document.activeElement);
    buttons.replaceChildren(
      h("button", { type: "button", class: "primary with-icon", "data-key": "add-chosen", disabled: full(), onclick: () => quickAdd(entry, true) }, icon("plus"), count ? "Adicionar outro" : "Adicionar a esta aba"),
      h("span", { class: "muted" }, full() ? "A aba já tem 40 widgets." : count > 1 ? `${count} nesta aba` : count ? "Já está nesta aba" : ""));
    if (focused) buttons.querySelector("button").focus();
  }

  if (tuning) dialog.replaceChildren(detail, live);
  else {
    dialog.replaceChildren(
      h("div", { class: "catalog-side" }, h("div", { class: "links-head" }, h("h2", {}, "Adicionar widget"), search), chips, listing),
      detail, cancel, live);
    cancel.classList.add("catalog-close");
    drawList();
  }
  // Aberto antes de desenhar: a prévia se descarta quando o diálogo está fechado.
  if (!dialog.open) dialog.showModal();
  drawDetail();
  dialog.classList.toggle("seeing", tuning);
  dialog.onclick = (event) => { if (event.target === dialog) dialog.close(); };
  dialog.onclose = () => { turn += 1; clearTimeout(pause); dialog.replaceChildren(); closed?.(last); };
  // No celular, abrir o teclado de cara esconderia a lista.
  if (!tuning && matchMedia("(pointer: fine)").matches) search.focus();
  if (tuning) detail.querySelector("select, input")?.focus();
}
