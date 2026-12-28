/** Formatos, elementos, tabela e gráfico. Textos vêm da AUVP: entram como texto, nunca como HTML. */
import { page, state } from "./state.js";

export const $ = (id) => document.getElementById(id);
export const main = $("main");
export const narrow = matchMedia("(width < 960px)");
const SVG = "http://www.w3.org/2000/svg";
export const listOf = new Intl.ListFormat("pt-BR", { type: "conjunction" });
export const capital = (text) => text.replace(/^./, (letter) => letter.toUpperCase());
export const clock = (value) => new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

// ---------- formatos ----------
export const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
export const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
/** Número do eixo com as casas que o passo pede: 0,25 não pode virar 0,3. */
export function axisText(value, step = 1) {
  if (Math.abs(value) >= 1000) return compact.format(value).replace("-", "−");
  const places = String(Number(step.toFixed(6))).split(".")[1]?.length ?? 0;
  return value.toLocaleString("pt-BR", { minimumFractionDigits: places, maximumFractionDigits: places }).replace("-", "−");
}
export const known = (value) => typeof value === "number" && Number.isFinite(value);
export const money = (value, currency = "BRL") => {
  if (!known(value)) return "—";
  if (state.hidden) return "••••";
  const format = currency === "BRL" ? brl : new Intl.NumberFormat("pt-BR", { style: "currency", currency });
  return format.format(value).replace("-", "−");
};
/** Em coluna, sempre as mesmas casas: as vírgulas se alinham. */
export const aligned = (value, places) => (known(value) ? value.toLocaleString("pt-BR", { minimumFractionDigits: places, maximumFractionDigits: places }) : "—");
export const percent = (value) => (known(value) ? `${decimal.format(Math.round(value * 10) / 10)}%` : "—");
export const day = (value, options = { day: "2-digit", month: "2-digit" }) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T12:00:00Z`).toLocaleDateString("pt-BR", {
        timeZone: "UTC",
        ...options,
      })
    : "—";
export const fullDay = (value) => day(value, { day: "2-digit", month: "2-digit", year: "numeric" });
export const monthName = (month, style = "long") =>
  day(`${month}-01`, { month: style, ...(style === "long" ? { year: "numeric" } : {}) }).replace(".", "");
export const plural = (count, one, many) => `${count.toLocaleString("pt-BR")} ${count === 1 ? one : many}`;
export const total = (items, pick) => items.reduce((sum, item) => sum + (pick(item) || 0), 0);

// ---------- DOM ----------
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== undefined && child !== null && child !== false));
  return node;
}
export function s(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
export function sized(node, property, value) {
  node.style[property] = value;
  return node;
}
export const away = (url, ...children) => h("a", { href: url, target: "_blank", rel: "noopener noreferrer", "aria-description": "abre em outra aba" }, ...children);
/** Só links da AUVP, e os vídeos dela no YouTube, viram links. */
export function link(url, text) {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol === "https:" && (hostname.endsWith(".auvp.com.br") || hostname === "www.youtube.com")) {
      return away(url, text);
    }
  } catch {
    // Endereço inválido: mostra só o texto.
  }
  return h("span", {}, text);
}
export const empty = (text) => h("p", { class: "state" }, text);

export const icon = (name) => s("svg", { "aria-hidden": "true" }, s("use", { href: `#i-${name}` }));

export function table(columns, items, { caption, sort, onsort, kind = "" } = {}) {
  return h(
    "div",
    { class: `scroll ${kind}`, role: "region", tabindex: 0, "aria-label": caption },
    h(
      "table",
      // O celular muda o display da tabela, e isso apaga os papéis nativos.
      { role: "table", "aria-label": caption },
      h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, columns.map((column) => {
        const active = sort && column.key && sort.key === column.key;
        return h("th", { role: "columnheader", class: column.num && "num", scope: "col", "aria-sort": active && (sort.down ? "descending" : "ascending") },
          column.key
            ? h("button", { type: "button", "data-key": `sort-${caption}-${column.key}`, onclick: () => onsort(column.key) }, column.label)
            : column.label);
      }))),
      h("tbody", { role: "rowgroup" }, items.map((item) => h("tr", { role: "row" }, columns.map((column) => {
        const content = column.cell(item);
        const type = [column.num && "num", column.main && "main", String(content) === "—" && "none"].filter(Boolean).join(" ");
        return h("td", { role: column.main ? "rowheader" : "cell", class: type || false, "data-label": column.label }, h("div", {}, content));
      })))),
    ),
  );
}
/** Primeiro clique: texto e datas futuras crescem, valores caem. */
export const nextSort = (sort, key, ascending = []) =>
  ({ key, down: sort.key === key ? !sort.down : !ascending.includes(key) });
export function sorted(items, pick, down) {
  const missing = (value) => value === undefined || value === null || Number.isNaN(value);
  return [...items].sort((a, b) => {
    const [x, y] = [pick(a), pick(b)];
    if (missing(x) || missing(y)) return Number(missing(x)) - Number(missing(y));
    return (typeof x === "string" ? x.localeCompare(y, "pt-BR", { numeric: true }) : x - y) * (down ? -1 : 1);
  });
}
export const list = (items) =>
  h("ul", { class: "list", role: "list" }, items.map(({ name, note, value }) =>
    h("li", {}, h("span", { class: "name" }, name, note && h("small", {}, note)), h("span", { class: "num" }, value ?? "")),
  ));


export const tooltip = $("tooltip");
export function showTip(target, title, lines, hint) {
  tooltip.replaceChildren(
    h("div", {}, title),
    ...lines.map(({ kind, value, label }) =>
      h("div", { class: "line" }, h("i", { class: kind }), h("strong", {}, value), h("span", {}, label)),
    ),
    ...(hint ? [h("div", { class: "hint" }, hint)] : []),
  );
  tooltip.hidden = false;
  const box = target.getBoundingClientRect();
  const { width, height } = tooltip.getBoundingClientRect();
  const left = Math.min(Math.max(8, box.left + box.width / 2 - width / 2), innerWidth - width - 8);
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${Math.max(document.querySelector(".top").getBoundingClientRect().bottom + 4, box.top - height - 8)}px`;
}
export const hideTip = () => { tooltip.hidden = true; };

// ---------- gráficos ----------
export function niceStep(max, parts) {
  const raw = max / parts;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((step) => step >= raw);
}

/**
 * Base dos gráficos: eixo, rótulos, dica e escolha. `paint` desenha as marcas.
 * Uma parada de Tab só; as setas andam entre os pontos e Enter escolhe.
 * `open`: o eixo é público (preço de ativo) e aparece mesmo com os valores ocultos.
 * `min`: preço não começa em zero; dinheiro da pessoa, sempre. `tick` escreve o eixo.
 */
export function chart(points, { caption, height = 220, min = 0, max, paint, lines, onpick, pickLabel, fromEnd, open, tick: mark = axisText }) {
  const holder = sized(h("div", { class: "chart" }), "minHeight", `${height}px`);
  let active = Math.max(0, points.findIndex((point) => point.selected));
  // No toque não há "passar o mouse": o primeiro mostra a dica, o segundo abre.
  let touched;
  const canPick = (point) => Boolean(onpick) && !point.idle;
  const draw = () => {
    const width = holder.clientWidth;
    if (width < 120) return;
    const masked = state.hidden && !open;
    const bottom = 26;
    const plot = height - bottom - 8;
    const range = Math.max(open ? 0.01 : 1, max - min);
    const step = niceStep(range, 3);
    const floor = Math.floor(min / step) * step;
    const top = Math.ceil((min + range) / step) * step;
    const left = masked ? 0 : Math.max(52, 12 + 7.2 * Math.max(...[floor, top].map((tick) => mark(tick, step).length)));
    const y = (value) => 8 + plot - ((Math.max(floor, value) - floor) / (top - floor)) * plot;
    const band = (width - left) / points.length;
    const x = (index) => left + band * (index + 0.5);
    const half = Math.max(...points.map((point) => point.label.length)) * 3.9;
    // O rótulo da ponta encosta na borda em vez de passar dela, e o vizinho precisa caber mesmo assim.
    const every = Math.ceil(Math.max(44, 2 * half + 8 + Math.max(0, half - band / 2)) / band);
    const svg = s("svg", { viewBox: `0 0 ${width} ${height}`, height, role: "group", "aria-label": caption });

    for (let tick = floor; tick <= top + step / 2; tick += step) {
      svg.append(s("line", { class: "grid", x1: left, x2: width, y1: y(tick), y2: y(tick) }));
      if (!masked) svg.append(s("text", { x: left - 8, y: y(tick) + 4, "text-anchor": "end" }, mark(tick, step)));
    }
    const chosen = points.findIndex((point) => point.selected);
    if (chosen >= 0) svg.prepend(s("rect", { class: "selected", x: x(chosen) - band / 2, y: 0, width: band, height, rx: 6 }));
    paint(svg, { x, y, band, width, left });
    points.forEach((point, index) => {
      if ((fromEnd ? points.length - 1 - index : index) % every === 0) {
        svg.append(s("text", { x: Math.min(width - half, x(index)), y: height - 6, "text-anchor": "middle" }, point.label));
      }
      const rows = lines(point);
      const hit = s("rect", {
        class: `band${canPick(point) ? " pick" : ""}`, x: x(index) - band / 2, y: 0, width: band, height, tabindex: index === active ? 0 : -1,
        role: canPick(point) ? "button" : "img", "aria-current": point.selected ? "true" : "false", "data-key": `${caption}-${index}`,
        "aria-label": `${point.title}: ${rows.map((line) => `${line.label} ${line.value}`).join(", ")}${canPick(point) ? `. ${pickLabel}` : ""}`,
      });
      for (const event of ["pointerenter", "focus"]) hit.addEventListener(event, () => showTip(hit, point.title, rows, canPick(point) && pickLabel));
      for (const event of ["pointerleave", "blur"]) hit.addEventListener(event, hideTip);
      hit.addEventListener("click", (event) => {
        if (event.pointerType === "touch" && touched !== point) {
          touched = point;
          showTip(hit, point.title, rows, canPick(point) && "Toque de novo para abrir");
        } else if (canPick(point)) onpick(point);
      });
      svg.append(hit);
    });
    svg.addEventListener("keydown", (event) => {
      const hits = [...svg.querySelectorAll(".band")];
      const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (move) {
        hits[active].setAttribute("tabindex", -1);
        active = Math.min(points.length - 1, Math.max(0, active + move));
        hits[active].setAttribute("tabindex", 0);
        hits[active].focus();
      } else if ((event.key === "Enter" || event.key === " ") && canPick(points[active])) onpick(points[active]);
      else return;
      event.preventDefault();
    });
    holder.replaceChildren(svg);
    const target = page.pendingFocus && svg.querySelector(`[data-key="${CSS.escape(page.pendingFocus)}"]`);
    if (target) {
      page.pendingFocus = undefined;
      target.focus({ preventScroll: true });
    }
  };
  new ResizeObserver(draw).observe(holder);
  return holder;
}
export const legend = (items) =>
  h("div", { class: "legend" }, items.map(({ name, kind }) => h("span", {}, h("i", { class: kind }), name)));
export const asTable = (columns, points, caption) =>
  h("details", {}, h("summary", {}, "Ver em tabela"), table(columns, points, { caption }));

export const sum = (label, value, note) =>
  h("div", { class: "tile" }, h("dt", {}, label), h("dd", {}, value, note && h("small", {}, note)));

export function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------- foco e avisos ----------
/** Redesenhar troca os elementos: devolve o foco a quem o tinha. */
export function keepFocus(redraw) {
  const key = document.activeElement?.dataset?.key;
  redraw();
  if (key && document.activeElement?.dataset?.key !== key) {
    const target = main.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (target) target.focus({ preventScroll: true });
    else page.pendingFocus = key;
  }
}
/** Leva o foco ao título, para o teclado e o leitor seguirem dali. */
export function focusTitle(card) {
  const title = card?.querySelector("h2");
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
let speaking;
/** Conta ao leitor de tela o que mudou, depois de uma pausa. */
export function announce(text) {
  clearTimeout(speaking);
  // Com um diálogo aberto, o resto da página não é lido: o aviso sai de dentro dele.
  speaking = setTimeout(() => { (document.querySelector("dialog[open] [role=status].live") ?? $("live")).textContent = text; }, 600);
}
/** Clique que veio do teclado: só ele precisa que o foco seja levado adiante. */
export const byKeyboard = (event) => event.detail === 0;

/**
 * Sair de um campo dispara `change` com o botão do mouse ainda apertado. Se a tela
 * fosse redesenhada ali, o botão clicado sumiria antes do clique: espera soltar.
 */
let pressed = false;
let waiting;
export const afterPress = (redraw) => { if (pressed) waiting = redraw; else redraw(); };
globalThis.addEventListener?.("pointerdown", () => { pressed = true; }, true);
for (const name of ["pointerup", "pointercancel"]) {
  globalThis.addEventListener?.(name, () => setTimeout(() => {
    pressed = false;
    const redraw = waiting;
    waiting = undefined;
    redraw?.();
  }), true);
}
