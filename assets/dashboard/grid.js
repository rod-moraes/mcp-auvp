/**
 * Contas de posição do quadro, sem DOM. Um widget guarda só a coluna onde começa
 * (`x`) e quantas ocupa (`w`); a altura vem do conteúdo. A ordem da lista decide
 * quem fica em cima: cada um sobe até encostar no anterior que divide coluna com ele.
 */
export const COLUMNS = 12;
export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w;

/** Topos mais perto que isto parecem desalinhados por engano: o de cima desce até o outro. */
const SNAP = 32;

/** Onde cada widget fica. `heightOf` devolve 0 para o que está escondido. */
export function place(widgets, heightOf) {
  const bottoms = Array(COLUMNS).fill(0);
  const spots = new Map();
  for (const widget of widgets) {
    const [from, to] = [widget.x - 1, widget.x - 1 + widget.w];
    const height = heightOf(widget);
    let y = Math.max(...bottoms.slice(from, to));
    if (height) {
      const near = [...spots.values()].filter((spot) => spot.height && spot.y > y && spot.y - y <= SNAP).map((spot) => spot.y);
      if (near.length) y = Math.min(...near);
    }
    spots.set(widget.id, { y, height });
    if (height) bottoms.fill(y + height, from, to);
  }
  return spots;
}

/** De cima para baixo e da esquerda para a direita: a ordem em que se lê. */
export function byPosition(widgets, heightOf) {
  const spots = place(widgets, heightOf);
  return [...widgets].sort((a, b) => spots.get(a.id).y - spots.get(b.id).y || a.x - b.x);
}

const middle = ({ y, height }) => y + height / 2;

/** Põe `moved` na altura `top`: fica abaixo de quem tem o meio acima dela. */
export function dropAt(widgets, moved, top, heightOf) {
  const others = byPosition(widgets.filter((item) => item.id !== moved.id), heightOf);
  const spots = place(others, heightOf);
  const [before, after] = [[], []];
  for (const item of others) {
    // Quem estava apoiado em alguém que desceu desce junto.
    const down = (overlaps(item, moved) && middle(spots.get(item.id)) > top) || after.some((above) => overlaps(above, item));
    (down ? after : before).push(item);
  }
  return [...before, moved, ...after];
}

/** Troca de lugar com o vizinho do mesmo tamanho, sem mexer em mais ninguém. */
export function swap(widgets, id, x, heightOf) {
  const spots = place(widgets, heightOf);
  const own = widgets.find((item) => item.id === id);
  const spot = spots.get(id);
  const other = widgets.find((item) => {
    const its = spots.get(item.id);
    return item.x === x && x !== own.x && item.w === own.w && its.height && Math.abs(its.y - spot.y) < Math.min(its.height, spot.height) / 2;
  });
  return other && widgets.map((item) => (item === own ? { ...other, x: own.x } : item === other ? { ...own, x } : item));
}

/** De quanto em quanto um widget anda para os lados, para cair em colunas que combinam. */
export const stride = (w) => (w === 6 ? 6 : w % 4 === 0 ? 4 : 3);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const fitColumn = (x, w) => clamp(x, 1, COLUMNS + 1 - w);

/** Move um passo por botão ou teclado. Devolve a mesma lista quando não há para onde ir. */
export function step(widgets, id, direction, heightOf) {
  const widget = widgets.find((item) => item.id === id);
  const spots = place(widgets, heightOf);
  const own = spots.get(id);
  if (direction === "left" || direction === "right") {
    const x = fitColumn(widget.x + (direction === "left" ? -1 : 1) * stride(widget.w), widget.w);
    return x === widget.x ? widgets : swap(widgets, id, x, heightOf) ?? dropAt(widgets, { ...widget, x }, own.y, heightOf);
  }
  const up = direction === "up";
  const [near] = widgets
    .filter((item) => item.id !== id && overlaps(item, widget) && spots.get(item.id).height && (up ? spots.get(item.id).y < own.y : spots.get(item.id).y > own.y))
    .sort((a, b) => (spots.get(a.id).y - spots.get(b.id).y) * (up ? -1 : 1));
  if (!near) return widgets;
  const alone = place(byPosition(widgets.filter((item) => item.id !== id), heightOf), heightOf).get(near.id);
  return dropAt(widgets, widget, middle(alone) - (up ? 1 : 0), heightOf);
}

/** Muda a largura sem sair da grade. */
export function resize(widgets, id, w, heightOf) {
  const widget = widgets.find((item) => item.id === id);
  if (widget.w === w) return widgets;
  return dropAt(widgets, { ...widget, w, x: fitColumn(widget.x, w) }, place(widgets, heightOf).get(id).y, heightOf);
}

/** Coluna mais baixa onde um widget novo cabe, para não abrir buraco. */
export function freeColumn(widgets, w, heightOf) {
  const spots = place(widgets, heightOf);
  const bottom = (x) => Math.max(0, ...widgets.filter((item) => overlaps(item, { x, w })).map((item) => spots.get(item.id).y + spots.get(item.id).height));
  let best = 1;
  for (let x = 1; x + w <= COLUMNS + 1; x += stride(w)) if (bottom(x) < bottom(best)) best = x;
  return best;
}
