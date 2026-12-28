/**
 * Tipos de gráfico. Nenhum sabe de onde vem o dado: todos recebem um quadro
 * (`frame`) feito em sources.js, e cada tipo diz se serve para ele (`fits`).
 *
 * Quadros, por `shape`:
 * - `time`: linhas em ordem ({ label, title, <série>: número }) e `series`
 *   ([{ key, name, color }]); `stack` se as séries somam um todo.
 * - `parts`: linhas { name, value, goal?, note?, pick? }; `whole` se elas somam
 *   um todo que faz sentido repartir.
 * - `days`: linhas { date, value }, um dia cada.
 * - `steps`: linhas { name, value, total? }: um total e o que tira ou põe nele.
 * - `points`: linhas { name, x, y, own? } e os eixos `x` e `y` ({ name, unit }).
 *
 * `unit` é money, price, percent, change ou number; `open` marca dado público,
 * que aparece mesmo com os valores ocultos.
 */
import { state } from "./state.js";
import {
  aligned, asTable, axisText, capital, chart, compact, day, empty, fullDay, h, hideTip, known, legend, money, narrow, niceStep, s, showTip, sized, table, total,
} from "./ui.js";

export const format = (unit, value, places) => {
  if (!known(value)) return "—";
  if (unit === "money") return money(value);
  if (unit === "big") return `R$ ${compact.format(value)}`.replace("-", "−");
  const text = aligned(Math.abs(value), places ?? (unit === "price" || unit === "number" ? 2 : 1));
  const sign = value < 0 ? "−" : unit === "change" && value > 0 ? "+" : "";
  return `${sign}${unit === "price" ? "R$ " : ""}${text}${unit === "percent" || unit === "change" ? "%" : ""}`;
};
const axis = (unit) => (value, step) => `${axisText(value, step)}${unit === "percent" || unit === "change" ? "%" : ""}`;
const show = (frame, value) => format(frame.unit, value, frame.places);
const color = (item) => `k${item.color ?? 1}`;
const values = (frame) => frame.rows.flatMap((row) => frame.series.map((item) => row[item.key])).filter(known);
const height = () => (narrow.matches ? 200 : 260);

/** Partes demais viram ruído: as menores se juntam. `keep` conta com "Outros". */
export function fold(rows, keep) {
  const own = rows.filter((row) => row.value > 0).sort((a, b) => b.value - a.value);
  if (own.length <= keep) return own;
  const rest = own.slice(keep - 1);
  return [...own.slice(0, keep - 1), { name: "Outros", value: total(rest, (row) => row.value), note: `${rest.length} itens`, color: 0 }];
}
/** Resto e "sem nome" são sempre neutros, em qualquer gráfico. */
const LEFTOVER = new Set(["Outros", "Outros setores", "Demais ativos", "Sem orçamento", "Sem categoria", "Sem nome"]);
/** A mesma parte fica com a mesma cor, mesmo que troque de posição de um mês para o outro. */
const slots = new Map();
/** Azul é investido e laranja é gasto: `first` é a cor do assunto, e a do outro só entra por último. */
export function paintParts(group, rows, first = 1) {
  const known = slots.get(group) ?? slots.set(group, new Map()).get(group);
  const wanted = new Set(rows.map((row) => known.get(row.name)).filter(Boolean));
  // Duas partes que nunca apareceram juntas podem ter guardado a mesma cor: no mesmo gráfico, só uma fica com ela.
  const taken = new Set();
  return rows.map((row) => {
    if (row.color !== undefined) return row;
    if (LEFTOVER.has(row.name)) return { ...row, color: 0 };
    let slot = known.get(row.name);
    if (!slot || taken.has(slot)) {
      const free = [first, 3, 4, 5, 6, first === 1 ? 2 : 1].filter((item) => !taken.has(item));
      slot = free.find((item) => !wanted.has(item)) ?? free[0] ?? 0;
      if (slot) known.set(row.name, slot);
    }
    taken.add(slot);
    return { ...row, color: slot };
  });
}

// ---------- ao longo do tempo ----------
/** Só a ponta do dado é arredondada; a base fica reta. */
function column(x, width, from, to) {
  const size = Math.abs(from - to);
  const r = Math.min(4, width / 2, size);
  const way = to < from ? 1 : -1;
  return `M${x} ${from}V${to + r * way}Q${x} ${to} ${x + r} ${to}H${x + width - r}Q${x + width} ${to} ${x + width} ${to + r * way}V${from}Z`;
}
const inOrder = (frame) => frame.shape === "time" && frame.rows.length > 1;
/** Séries longas têm mais pontos que pixels: basta um a cada tanto, e sempre o último. */
const thin = (rows, most = 260) => {
  const every = Math.ceil(rows.length / most);
  return every === 1 ? rows : rows.filter((_, index) => (rows.length - 1 - index) % every === 0);
};

function axes(frame, caption, { paint, min = 0, max, unit = frame.unit, rows = frame.rows, cell }) {
  const own = values(frame);
  const zero = (svg, { y, left, width }) => min < 0 && svg.append(s("line", { class: "zero", x1: left, x2: width, y1: y(0), y2: y(0) }));
  return [
    frame.series.length > 1 && legend(frame.series.map((item) => ({ kind: color(item), name: item.name }))),
    chart(rows, {
      caption, height: height(), min, max: max ?? Math.max(...own, 0), open: frame.open, tick: axis(unit), fromEnd: true,
      onpick: frame.pick, pickLabel: frame.pickLabel,
      lines: (row) => frame.series.map((item) => ({ kind: color(item), label: item.name, value: cell ? cell(row, item) : show(frame, row[item.key]) })),
      paint(svg, scale) { zero(svg, scale); paint(svg, scale, rows); },
    }),
    details(frame, caption),
  ];
}
function columns(frame, caption) {
  const count = frame.series.length;
  return axes(frame, caption, {
    min: Math.min(0, ...values(frame)),
    paint(svg, { x, y, band }, rows) {
      const wide = Math.max(1.5, Math.min(count === 1 ? 48 : 28, (band * 0.62 - 2 * (count - 1)) / count));
      const start = (wide * count + 2 * (count - 1)) / 2;
      rows.forEach((row, index) => frame.series.forEach((item, position) => {
        const value = row[item.key];
        if (!known(value) || !value) return;
        // Um valor pequeno ainda precisa aparecer.
        const to = value > 0 ? Math.min(y(value), y(0) - 1.5) : Math.max(y(value), y(0) + 1.5);
        svg.append(s("path", { class: `fill ${color(item)}${row.partial ? " partial" : ""}`, d: column(x(index) - start + position * (wide + 2), wide, y(0), to) }));
      }));
    },
  });
}
function stacked(share) {
  return (frame, caption) => {
    const whole = (row) => total(frame.series, (item) => Math.max(0, row[item.key] || 0));
    const part = (row, item) => (share ? (Math.max(0, row[item.key] || 0) / (whole(row) || 1)) * 100 : Math.max(0, row[item.key] || 0));
    return axes(frame, caption, {
      max: share ? 100 : Math.max(...frame.rows.map(whole)), unit: share ? "percent" : frame.unit,
      cell: (row, item) => (share ? `${format("percent", part(row, item))}, ${show(frame, row[item.key])}` : show(frame, row[item.key])),
      paint(svg, { x, y, band }, rows) {
        const wide = Math.min(56, band * 0.62);
        rows.forEach((row, index) => {
          let base = 0;
          for (const item of frame.series) {
            const value = part(row, item);
            if (!value) continue;
            const from = y(base) - (base ? 2 : 0);
            const size = Math.max(1, from - y(base + value));
            svg.append(s("rect", { class: `fill ${color(item)}${row.partial ? " partial" : ""}`, x: x(index) - wide / 2, y: from - size, width: wide, height: size, rx: Math.min(2, size / 2) }));
            base += value;
          }
        });
      },
    });
  };
}
/** Falha de dado abre um buraco na linha, em vez de ligar pontos que não existem. */
function path(rows, key, x, y) {
  let pen = false;
  return rows.map((row, index) => {
    if (!known(row[key])) { pen = false; return ""; }
    const step = `${pen ? "L" : "M"}${x(index).toFixed(1)} ${y(row[key]).toFixed(1)}`;
    pen = true;
    return step;
  }).join("");
}
function lined(area) {
  return (frame, caption) => {
    const own = values(frame);
    // Preço e percentual não precisam do zero para serem lidos; dinheiro da pessoa, sim.
    const free = frame.unit === "price" || frame.unit === "number";
    return axes(frame, caption, {
      rows: thin(frame.rows), min: free && !area ? Math.min(...own) : Math.min(0, ...own),
      paint(svg, { x, y }, rows) {
        for (const item of frame.series) {
          const line = path(rows, item.key, x, y);
          const last = rows.findLastIndex((row) => known(row[item.key]));
          if (last < 0) continue;
          const first = rows.findIndex((row) => known(row[item.key]));
          if (area) svg.append(s("path", { class: `wash ${color(item)}`, d: `${line}L${x(last)} ${y(0)}L${x(first)} ${y(0)}Z` }));
          svg.append(s("path", { class: `line ${color(item)}`, d: line }), s("circle", { class: `dot ${color(item)}`, cx: x(last), cy: y(rows[last][item.key]), r: 4.5 }));
        }
      },
    });
  };
}
/** Cor mais forte, valor maior. O texto continua legível: a mistura para em 60%. */
const heatOf = (node, share) => sized(node, "backgroundColor", share > 0 ? `color-mix(in oklab, var(--heat) ${Math.round(8 + share * 52)}%, var(--surface))` : "transparent");
const short = (frame, value) => (!known(value) || !value ? "" : state.hidden && !frame.open ? "••" : frame.unit === "money" || Math.abs(value) >= 1000 ? (Math.abs(value) >= 1000 ? compact.format(value) : aligned(value, 0)) : aligned(value, 1));
function heat(frame, caption) {
  const top = Math.max(...values(frame)) || 1;
  const box = h("div", { class: `scroll heat k${frame.color ?? 1}`, role: "region", tabindex: 0, "aria-label": caption },
      h("table", { "aria-label": caption },
        h("thead", {}, h("tr", {}, h("td", {}), frame.rows.map((row) => h("th", { scope: "col" }, row.label)))),
        h("tbody", {}, frame.series.map((item) => h("tr", {}, h("th", { scope: "row" }, item.name), frame.rows.map((row) => {
          const value = row[item.key];
          const cell = heatOf(h("td", {}, short(frame, value)), (value || 0) / top);
          return tipped(cell, row.title, [{ kind: "none", label: item.name, value: show(frame, value) }]);
        }))))));
  // Se não couber, começa no mais recente.
  let placed = false;
  new ResizeObserver(() => { if (!placed && box.clientWidth) { placed = true; box.scrollLeft = box.scrollWidth; } }).observe(box);
  return [
    box,
    details(frame, caption),
  ];
}

// ---------- partes ----------
const tipped = (node, title, lines, hint) => {
  // Só o que já recebe foco escuta foco: num SVG, o ouvinte sozinho cria uma parada de Tab sem nome.
  const keyboard = node.matches("button, [tabindex]");
  for (const name of ["pointerenter", ...(keyboard ? ["focus"] : [])]) node.addEventListener(name, () => showTip(node, title, lines, hint));
  for (const name of ["pointerleave", ...(keyboard ? ["blur"] : [])]) node.addEventListener(name, hideTip);
  return node;
};
const shareOf = (value, whole) => format("percent", (value / whole) * 100, value / whole < 0.0995 ? 1 : 0);
const wholeOf = (rows) => total(rows, (row) => Math.max(0, row.value || 0));
const named = (frame, row) => (row.pick && frame.pick
  ? h("button", { type: "button", class: "quiet", "data-key": `part-${row.name}`, title: frame.pickLabel, onclick: () => frame.pick(row) }, row.name)
  : h("span", {}, row.name));

function bars(frame, caption) {
  const signed = frame.rows.some((row) => row.value < 0);
  const rows = signed ? [...frame.rows].sort((a, b) => b.value - a.value) : frame.ordered ? frame.rows : [...frame.rows].sort((a, b) => b.value - a.value);
  const most = 10;
  const shown = rows.slice(0, rows.length === most + 1 ? most + 1 : most);
  const rest = rows.slice(shown.length);
  const top = Math.max(...rows.map((row) => Math.max(Math.abs(row.value || 0), row.goal || 0))) || 1;
  const whole = frame.whole && wholeOf(rows);
  const goals = rows.some((row) => known(row.goal));
  return [
    goals && legend([{ kind: `k${frame.color ?? 1}`, name: frame.valueName ?? "Hoje" }, { kind: "goal", name: frame.goalName ?? "Limite" }]),
    h("ul", { class: `bars${signed ? " signed" : ""}`, role: "list", "aria-label": caption }, shown.map((row) => {
      const size = `${(Math.abs(row.value || 0) / top) * (signed ? 50 : 100)}%`;
      const bar = sized(h("i", { class: `fill k${row.color ?? (signed ? (row.value < 0 ? "bad" : 1) : frame.color ?? 1)}` }), "width", size);
      if (signed) sized(bar, row.value < 0 ? "right" : "left", "50%");
      // Com limite ou alvo, a nota da linha já diz a parte dele: outra porcentagem confundiria.
      const note = [row.note, !goals && whole && frame.unit !== "percent" && shareOf(row.value, whole)].filter(Boolean).join(", ");
      return h("li", {}, h("div", { class: "name" }, named(frame, row), note && h("small", {}, note)),
        h("div", { class: "rail", "aria-hidden": "true" }, row.value !== 0 && bar, known(row.goal) && sized(h("b", {}), "left", `${signed ? 50 + (row.goal / top) * 50 : (row.goal / top) * 100}%`)),
        h("span", { class: "num" }, show(frame, row.value)));
    })),
    rest.length > 0 && h("p", { class: "muted" }, `Mais ${rest.length} ${rest.length === 1 ? "item" : "itens"}${frame.whole ? `, ${show(frame, wholeOf(rest))}` : ""}, na tabela.`),
    details(frame, caption),
  ];
}
/** Nome, valor e parte de cada cor: a barra e a rosca não dependem só da cor. */
const key = (frame, rows, whole) =>
  h("ul", { class: `parts-key${frame.unit === "percent" ? " three" : ""}`, role: "list" }, rows.map((row) => h("li", {},
    h("i", { class: `k${row.color}` }), h("div", { class: "name" }, named(frame, row)), h("span", { class: "num" }, show(frame, row.value)), frame.unit !== "percent" && h("small", { class: "num" }, shareOf(row.value, whole)))));
function strip(frame, caption) {
  const rows = paintParts(frame.group, fold(frame.rows, 6), frame.color);
  const whole = wholeOf(rows);
  return [
    h("div", { class: "strip", "aria-hidden": "true" }, rows.map((row) => tipped(
      sized(h("div", { class: `fill k${row.color}` }), "flexGrow", row.value / whole), row.name, [{ kind: `k${row.color}`, label: shareOf(row.value, whole), value: show(frame, row.value) }]))),
    key(frame, rows, whole),
    details(frame, caption),
  ];
}
function donut(frame, caption) {
  const rows = paintParts(frame.group, fold(frame.rows, 6), frame.color);
  const whole = wholeOf(rows);
  const svg = s("svg", { viewBox: "0 0 200 200", role: "img", "aria-label": `${caption}: ${rows.map((row) => `${row.name} ${shareOf(row.value, whole)}`).join(", ")}` });
  const round = 2 * Math.PI * 78;
  let turn = 0;
  for (const row of rows) {
    const size = (row.value / whole) * round;
    svg.append(tipped(s("circle", {
      class: `arc k${row.color}`, cx: 100, cy: 100, r: 78, transform: "rotate(-90 100 100)",
      "stroke-dasharray": `${Math.max(1, size - (rows.length > 1 ? 2 : 0))} ${round}`, "stroke-dashoffset": -turn,
    }), row.name, [{ kind: `k${row.color}`, label: shareOf(row.value, whole), value: show(frame, row.value) }]));
    turn += size;
  }
  const middle = frame.unit === "money" ? (state.hidden ? "••••" : `R$ ${compact.format(whole)}`) : show(frame, whole);
  svg.append(s("text", { class: "middle", x: 100, y: 107, "text-anchor": "middle" }, middle));
  return [h("div", { class: "donut" }, svg, key(frame, rows, whole)), details(frame, caption)];
}

/** Retângulos perto do quadrado: enche a menor lado a lado até a proporção piorar. */
export function squarify(sizes, width, tall) {
  const whole = sizes.reduce((sum, value) => sum + value, 0);
  const areas = sizes.map((value) => (value / whole) * width * tall);
  const out = [];
  let [x, y, w, t] = [0, 0, width, tall];
  const worst = (row, side) => { const sum = row.reduce((a, b) => a + b, 0); return Math.max(...row.map((area) => Math.max((side ** 2 * area) / sum ** 2, sum ** 2 / (side ** 2 * area)))); };
  for (let index = 0; index < areas.length;) {
    const side = Math.min(w, t);
    const row = [areas[index]];
    while (index + row.length < areas.length && worst([...row, areas[index + row.length]], side) <= worst(row, side)) row.push(areas[index + row.length]);
    const thick = row.reduce((a, b) => a + b, 0) / side;
    let at = 0;
    for (const area of row) {
      const long = area / thick;
      out.push(w >= t ? { x, y: y + at, w: thick, h: long } : { x: x + at, y, w: long, h: thick });
      at += long;
    }
    if (w >= t) { x += thick; w -= thick; } else { y += thick; t -= thick; }
    index += row.length;
  }
  return out;
}
function treemap(frame, caption) {
  const whole = wholeOf(frame.rows);
  const tall = narrow.matches ? 300 : 280;
  const box = sized(h("div", { class: `treemap k${frame.color ?? 1}`, role: "group", "aria-label": caption }), "height", `${tall}px`);
  let last = 0;
  new ResizeObserver(() => {
    const width = box.clientWidth;
    if (!width || width === last) return;
    last = width;
    // Bloco sem nome não informa: junta os menores até todos caberem.
    let rows;
    let spots;
    for (let keep = 14; keep >= 4; keep -= 1) {
      rows = fold(frame.rows, keep);
      spots = squarify(rows.map((row) => row.value), width, tall);
      if (spots.every((spot) => spot.w >= 66 && spot.h >= 32)) break;
    }
    const top = Math.max(...rows.filter((row) => !LEFTOVER.has(row.name)).map((row) => row.value));
    box.replaceChildren(...spots.map((spot, index) => {
      const row = rows[index];
      const value = show(frame, row.value);
      const share = shareOf(row.value, whole);
      const lines = [{ kind: "none", label: frame.unit === "percent" ? "" : share, value }];
      const fits = (text) => text.length * 7.6 < spot.w - 18;
      const inside = [
        spot.w >= 58 && spot.h >= 30 && h("span", { lang: "pt-BR", class: spot.h < 64 && "one" }, row.name),
        spot.h >= 48 && (fits(value) ? h("small", {}, value) : fits(share) && h("small", {}, share)),
      ];
      const label = `${row.name}: ${value}${frame.unit === "percent" ? "" : `, ${share}`}`;
      const act = row.pick && frame.pick;
      const tile = act
        ? h("button", { type: "button", "aria-label": `${label}. ${frame.pickLabel}`, onclick: () => frame.pick(row) }, inside)
        : h("div", { role: "img", "aria-label": label }, inside);
      Object.assign(tile.style, {
        left: `${spot.x}px`, top: `${spot.y}px`, width: `${Math.max(1, spot.w - 2)}px`, height: `${Math.max(1, spot.h - 2)}px`,
        backgroundColor: LEFTOVER.has(row.name) ? "var(--track)" : `color-mix(in oklab, var(--c) ${Math.round(18 + 34 * (row.value / top))}%, var(--surface))`,
      });
      return tipped(tile, row.name, lines, act && frame.pickLabel);
    }));
  }).observe(box);
  return [box, details(frame, caption)];
}

// ---------- dias ----------
function calendar(frame, caption) {
  const spent = frame.rows.map((row) => row.value || 0).filter(Boolean).sort((a, b) => a - b);
  // Um aluguel deixaria os outros dias todos iguais: a escala para em três vezes o dia comum, e o que passa salta.
  const usual = spent.length ? Math.min(spent.at(-1), 3 * spent[Math.floor(spent.length / 2)]) : 1;
  const first = new Date(`${frame.rows[0].date}T12:00:00Z`).getUTCDay();
  return [
    h("div", { class: "calendar k2", role: "group", "aria-label": caption },
      ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((name) => h("span", { class: "weekday", "aria-hidden": "true" }, name)),
      Array.from({ length: first }, () => h("span", {})),
      frame.rows.map((row) => {
        const value = show(frame, row.value || 0);
        const cell = heatOf(h("button", {
          type: "button", "data-key": `day-${row.date}`, disabled: !row.value, "aria-label": `${fullDay(row.date)}: ${value}${row.value ? `. ${frame.pickLabel}` : ""}`, onclick: () => frame.pick(row),
        }, h("span", {}, String(Number(row.date.slice(8)))), h("small", {}, short(frame, row.value))), row.value > usual ? 1 : (0.6 * (row.value || 0)) / usual);
        return tipped(cell, capital(day(row.date, { weekday: "long", day: "2-digit", month: "2-digit" })), [{ kind: "none", label: "neste dia", value }], row.value ? frame.pickLabel : undefined);
      })),
    details(frame, caption),
  ];
}
/** Dias viram uma série comum, no dia ou somando. */
const asTime = (frame, running) => {
  let sum = 0;
  return {
    ...frame, shape: "time", series: [{ key: "value", name: running ? "acumulado" : "neste dia", color: 2 }],
    rows: frame.rows.map((row) => ({ ...row, label: String(Number(row.date.slice(8))), title: fullDay(row.date), value: running ? (sum += row.value || 0) : row.value || 0, idle: !row.value })),
  };
};

// ---------- passos ----------
function cascade(frame, caption) {
  let at = 0;
  const rows = frame.rows.map((row) => {
    const from = row.total ? 0 : at;
    at = row.total ? row.value : at + row.value;
    return { ...row, from: Math.min(from, at), to: Math.max(from, at) };
  });
  const low = Math.min(0, ...rows.map((row) => row.from));
  const span = Math.max(...rows.map((row) => row.to)) - low || 1;
  return [
    h("ul", { class: "bars cascade", role: "list", "aria-label": caption }, rows.map((row) => {
      const bar = h("i", { class: `fill k${row.color ?? (row.total ? 0 : 2)}` });
      Object.assign(bar.style, { left: `${((row.from - low) / span) * 100}%`, width: `${Math.max(0.4, ((row.to - row.from) / span) * 100)}%` });
      return h("li", { class: row.total && "total" }, h("div", { class: "name" }, named(frame, row), row.note && h("small", {}, row.note)), h("div", { class: "rail", "aria-hidden": "true" }, bar), h("span", { class: "num" }, show(frame, row.value)));
    })),
    details(frame, caption),
  ];
}

// ---------- dispersão ----------
/** Um ativo fora da curva espremeria todos os outros: fica de fora, e o gráfico conta. */
export function trim(rows) {
  const limit = (key) => {
    const own = rows.map((row) => row[key]).sort((a, b) => a - b);
    const at = (share) => own[Math.min(own.length - 1, Math.floor(share * own.length))];
    const room = (at(0.75) - at(0.25)) * 3;
    return [at(0.25) - room, at(0.75) + room];
  };
  if (rows.length < 8) return rows;
  const [x, y] = [limit("x"), limit("y")];
  return rows.filter((row) => row.own || (row.x >= x[0] && row.x <= x[1] && row.y >= y[0] && row.y <= y[1]));
}
function scatter(frame, caption) {
  const rows = trim(frame.rows);
  const away = frame.rows.length - rows.length;
  const tall = narrow.matches ? 260 : 320;
  const holder = sized(h("div", { class: "chart" }), "minHeight", `${tall}px`);
  const some = rows.some((row) => row.own) && rows.some((row) => !row.own);
  const scale = (key) => {
    const own = rows.map((row) => row[key]);
    const [min, max] = [Math.min(0, ...own), Math.max(...own)];
    const step = niceStep(max - min || 1, 4);
    return { step, from: Math.floor(min / step) * step, to: Math.ceil(max / step) * step };
  };
  // As setas começam pelos ativos da pessoa.
  let active = Math.max(0, some ? rows.filter((row) => !row.own).length : 0);
  new ResizeObserver(() => {
    const width = holder.clientWidth;
    if (width < 120) return;
    const [ax, ay] = [scale("x"), scale("y")];
    const x = (value) => 44 + ((value - ax.from) / (ax.to - ax.from)) * (width - 60);
    const y = (value) => tall - 44 - ((value - ay.from) / (ay.to - ay.from)) * (tall - 64);
    const svg = s("svg", { viewBox: `0 0 ${width} ${tall}`, height: tall, role: "group", "aria-label": caption });
    for (let tick = ay.from; tick <= ay.to + ay.step / 2; tick += ay.step) svg.append(s("line", { class: "grid", x1: 44, x2: width, y1: y(tick), y2: y(tick) }), s("text", { x: 36, y: y(tick) + 4, "text-anchor": "end" }, axis(frame.y.unit)(tick, ay.step)));
    for (let tick = ax.from; tick <= ax.to + ax.step / 2; tick += ax.step) svg.append(s("text", { x: x(tick), y: tall - 24, "text-anchor": "middle" }, axis(frame.x.unit)(tick, ax.step)));
    svg.append(s("text", { class: "axis", x: width, y: tall - 4, "text-anchor": "end" }, frame.x.name), s("text", { class: "axis", x: 0, y: 10 }, frame.y.name));
    const boxes = [];
    // Primeiro os outros: os da pessoa ficam por cima.
    const drawn = [...rows].sort((a, b) => Number(Boolean(a.own)) - Number(Boolean(b.own)));
    drawn.forEach((row) => svg.append(s("circle", { class: `dot ${some && !row.own ? "k0" : "k1"}`, cx: x(row.x), cy: y(row.y), r: 5 })));
    for (const row of [...drawn].reverse()) {
      if (some && !row.own) continue;
      // Nome só onde cabe sem cobrir outro.
      const wide = row.name.length * 8;
      const left = x(row.x) + 9 + wide > width ? x(row.x) - 9 - wide : x(row.x) + 9;
      const spot = { x: left, y: y(row.y) - 8, w: wide, h: 16 };
      if (boxes.some((box) => spot.x < box.x + box.w && box.x < spot.x + spot.w && spot.y < box.y + box.h && box.y < spot.y + spot.h)) continue;
      boxes.push(spot);
      const before = left < x(row.x);
      svg.append(s("text", { class: "tag", x: before ? x(row.x) - 9 : left, y: y(row.y) + 4, ...(before ? { "text-anchor": "end" } : {}) }, row.name));
    }
    const hits = drawn.map((row, index) => {
      const lines = [{ kind: "none", label: frame.x.name, value: format(frame.x.unit, row.x) }, { kind: "none", label: frame.y.name, value: format(frame.y.unit, row.y) }];
      return tipped(s("circle", { class: "band", cx: x(row.x), cy: y(row.y), r: 12, tabindex: index === active ? 0 : -1, role: "img", "aria-label": `${row.name}: ${lines.map((line) => `${line.label} ${line.value}`).join(", ")}` }), row.name, lines);
    });
    svg.append(...hits);
    svg.addEventListener("keydown", (event) => {
      const move = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      if (!move) return;
      event.preventDefault();
      event.stopPropagation();
      hits[active].setAttribute("tabindex", -1);
      active = Math.min(hits.length - 1, Math.max(0, active + move));
      hits[active].setAttribute("tabindex", 0);
      hits[active].focus();
    });
    holder.replaceChildren(svg);
  }).observe(holder);
  return [
    some && legend([{ kind: "k1", name: "Seus ativos" }, { kind: "k0", name: "Outros" }]),
    holder,
    away > 0 && h("p", { class: "muted" }, `${away} ${away === 1 ? "ativo com valor muito fora do comum não cabe" : "ativos com valores muito fora do comum não cabem"} no gráfico; ${away === 1 ? "está" : "estão"} na tabela.`),
    details(frame, caption),
  ];
}

// ---------- tabela ----------
function columnsOf(frame) {
  const cell = (key, unit = frame.unit) => (row) => format(unit, row[key], frame.places);
  if (frame.shape === "time") {
    return [
      { label: frame.label ?? "Mês", main: true, cell: (row) => row.title }, ...frame.series.map((item) => ({ label: item.name, num: true, cell: cell(item.key) })),
      ...(frame.stack && several(frame) ? [{ label: frame.whole ?? "Total", num: true, cell: (row) => show(frame, total(frame.series, (item) => row[item.key])) }] : []),
    ];
  }
  if (frame.shape === "days") return [{ label: "Dia", main: true, cell: (row) => fullDay(row.date) }, { label: "No dia", num: true, cell: cell("value") }];
  if (frame.shape === "points") return [{ label: "Ativo", main: true, cell: (row) => row.name }, ...["x", "y"].map((key) => ({ label: frame[key].name, num: true, cell: cell(key, frame[key].unit) }))];
  const whole = frame.whole && frame.unit !== "percent" && wholeOf(frame.rows);
  return [
    { label: frame.label ?? "Item", main: true, cell: (row) => row.name },
    ...(whole ? [{ label: "Parte", num: true, cell: (row) => shareOf(row.value, whole) }] : []),
    ...(frame.rows.some((row) => known(row.goal)) ? [{ label: frame.goalName ?? "Limite", num: true, cell: cell("goal") }] : []),
    // Por último: no estreito, a última coluna é a que fica em destaque.
    { label: frame.valueName ?? "Valor", num: true, cell: cell("value") },
  ];
}
const newestFirst = (frame) => (frame.shape === "time" && !frame.ordered ? [...frame.rows].reverse() : frame.rows);
/** Centenas de linhas rolam dentro do cartão, em vez de esticar a página. */
const long = (node, frame) => { if (frame.rows.length > 14) node.querySelector(".scroll").classList.add("tall"); return node; };
const details = (frame, caption) => long(asTable(columnsOf(frame), newestFirst(frame), caption), frame);
function rowsOf(frame, caption) {
  const columns = columnsOf(frame);
  // Até três colunas cabem como tabela mesmo no estreito. Sem um total, nenhuma série merece destaque.
  const kind = columns.length <= 3 ? "" : several(frame) && !frame.stack ? "positions even" : "positions";
  return [long(h("div", {}, table(columns, newestFirst(frame), { caption, kind })), frame)];
}

const several = (frame) => frame.series?.length > 1;
const divided = (frame) => frame.shape === "parts" && frame.whole && frame.rows.filter((row) => row.value > 0).length > 1;
export const TYPES = {
  columns: { name: "Colunas", fits: (frame) => (inOrder(frame) && frame.rows.length <= 40 && frame.rows.length * frame.series.length <= 60) || frame.shape === "days", render: (frame, caption) => columns(frame.shape === "days" ? asTime(frame) : frame, caption) },
  stack: { name: "Empilhadas", fits: (frame) => inOrder(frame) && frame.stack && several(frame), render: stacked(false) },
  // Com sobra negativa não há um todo de 100%: o mês estourado pareceria completo.
  share: { name: "Empilhadas 100%", fits: (frame) => inOrder(frame) && frame.stack && several(frame) && values(frame).every((value) => value >= 0), render: stacked(true) },
  line: { name: "Linhas", fits: (frame) => inOrder(frame) && !frame.ordered, render: lined(false) },
  area: { name: "Área", fits: (frame) => inOrder(frame) && !frame.ordered && !several(frame), render: lined(true) },
  running: { name: "Acumulado", fits: (frame) => frame.shape === "days", render: (frame, caption) => lined(true)(asTime(frame, true), caption) },
  calendar: { name: "Calendário", fits: (frame) => frame.shape === "days", render: calendar },
  heat: { name: "Mapa de calor", fits: (frame) => inOrder(frame) && several(frame) && frame.rows.length <= 24 && values(frame).every((value) => value >= 0), render: heat },
  bars: { name: "Barras", fits: (frame) => frame.shape === "parts", render: bars },
  strip: { name: "Barra dividida", fits: divided, render: strip },
  donut: { name: "Rosca (pizza)", fits: divided, render: donut },
  treemap: { name: "Blocos", fits: (frame) => divided(frame) && frame.rows.filter((row) => row.value > 0).length > 2, render: treemap },
  cascade: { name: "Cascata", fits: (frame) => frame.shape === "steps", render: cascade },
  scatter: { name: "Dispersão", fits: (frame) => frame.shape === "points" && frame.rows.length > 1, render: scatter },
  table: { name: "Tabela", fits: () => true, render: rowsOf },
};
export const typesFor = (frame) => Object.keys(TYPES).filter((type) => TYPES[type].fits(frame));

/** Desenha o quadro no tipo pedido; se ele deixou de servir, no primeiro que serve. */
export function draw(frame, type, caption) {
  if (!frame?.rows?.length) return empty(frame?.none ?? "Sem dados para este gráfico.");
  const fit = TYPES[type]?.fits(frame) ? type : typesFor(frame)[0];
  return [...TYPES[fit].render(frame, caption), frame.note && h("p", { class: "muted" }, frame.note)].filter(Boolean);
}
