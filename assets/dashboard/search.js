/** Busca do catálogo, sem DOM: acha pelo jeito de falar, não só pelo nome exato. */
const SKIP = new Set("a o as os um uma de do da dos das em no na nos nas e ou que com por para pra meu minha meus minhas eu me quero ver".split(" "));
export const plain = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** "Cartões" e "cartão", "ações" e "ação" são a mesma palavra. */
const stem = (word) => word.replace(/oes$/, "ao").replace(/ais$/, "al").replace(/([^s])s$/, "$1");
const words = (text) => plain(text).split(/[^a-z0-9/&]+/).filter(Boolean).map(stem);

/**
 * `entries` têm `name`, `about`, `group` e `words`. Devolve quem tem todas as
 * palavras, com o nome valendo mais; se ninguém tem, quem tem alguma (`close`).
 * No empate, o widget pronto vem antes do gráfico (que tem `part`).
 */
export function searchEntries(entries, text) {
  const typed = words(text);
  const asked = typed.filter((word) => !SKIP.has(word));
  const wanted = asked.length ? asked : typed;
  if (!wanted.length) return { found: entries, close: false };
  const starts = (list, word) => list.some((item) => item.startsWith(word));
  const scored = entries.map((entry, index) => {
    const fields = [[words(entry.name), 4], [words(entry.words), 3], [words(entry.group), 2], [words(entry.about), 1]];
    const points = wanted.map((word) => fields.find(([list]) => starts(list, word))?.[1] ?? 0);
    return { entry, index, hits: points.filter(Boolean).length, points: points.reduce((sum, value) => sum + value, 0) };
  }).filter((item) => item.hits);
  const every = scored.filter((item) => item.hits === wanted.length);
  const list = every.length ? every : scored;
  return { found: list.sort((a, b) => b.hits - a.hits || b.points - a.points || Number(Boolean(a.entry.part)) - Number(Boolean(b.entry.part)) || a.index - b.index).map((item) => item.entry), close: !every.length };
}
/** Códigos de ativo digitados na busca: "wege3" ou "wege3 itub4". Vazio se houver outra palavra. */
export function tickersIn(text) {
  const parts = String(text ?? "").toUpperCase().split(/[\s,;]+/).filter(Boolean);
  return parts.length && parts.every((part) => /^[A-Z]{4}\d{1,2}$/.test(part)) ? [...new Set(parts)].slice(0, 4) : [];
}
const TYPES = [["pizza", "donut"], ["rosca", "donut"], ["bloco", "treemap"], ["calendario", "calendar"], ["cascata", "cascade"], ["calor", "heat"], ["linha", "line"], ["coluna", "columns"], ["barra", "bars"], ["dispersao", "scatter"], ["acumulado", "running"], ["empilhad", "stack"], ["area", "area"], ["tabela", "table"]];
/** Quem busca "pizza" quer o gráfico já em pizza. */
export const typeIn = (text) => { const own = words(text); return TYPES.find(([name]) => own.some((word) => word.startsWith(name)))?.[1]; };
