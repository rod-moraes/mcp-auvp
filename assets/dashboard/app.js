/** Partida, controles do topo e atalhos. Os widgets estão em widgets.js; o quadro, em board.js. */
import { load, readLayout } from "./api.js";
import { board, draw, savePrefs as save, start, tabAt, tabFromHash } from "./board.js";
import { toggleEditing, undo } from "./edit.js";
import { SITES, favoriteLinks, isKnownLink, searchLinks } from "./links.js";
import { NO_FILTER, actions, shift, state, todayIso } from "./state.js";
import { $, announce, away, capital, empty, h, hideTip, main, monthName } from "./ui.js";

// ---------- controles ----------
$("previous").onclick = () => actions.goTo(shift(state.month, -1));
$("next").onclick = () => actions.goTo(shift(state.month, 1));
$("month").onchange = (event) => actions.goTo(event.target.value);
$("refresh").onclick = () => draw({ refresh: true, keep: true });
$("hide").onclick = () => {
  state.hidden = !state.hidden;
  save();
  draw({ keep: true, local: true });
  announce(state.hidden ? "Valores ocultos" : "Valores visíveis");
};
$("edit").onclick = toggleEditing;
$("edit-phone").onclick = () => { $("preferences").hidePopover(); toggleEditing(); };

const scheme = document.querySelector('meta[name="color-scheme"]');
for (const option of document.getElementsByName("theme")) {
  option.onchange = () => { state.theme = scheme.content = option.value; save(); };
}
$("shortcuts").onchange = (event) => { state.shortcuts = event.target.checked; save(); };

addEventListener("keydown", (event) => {
  // Com um diálogo aberto, as letras são dele.
  if (event.defaultPrevented || event.altKey || document.querySelector("dialog[open]")) return;
  const typing = event.target.closest("input, select, textarea, dialog");
  // Numa lista ou caixa de marcar não há texto a desfazer: Cmd+Z é do painel.
  const writing = event.target.closest('input:not([type="checkbox"]), textarea, dialog');
  if ((event.ctrlKey || event.metaKey) && event.key === "z" && !event.shiftKey && board.editing && !writing) {
    event.preventDefault();
    return undo();
  }
  if (!state.shortcuts || event.ctrlKey || event.metaKey) return;
  // Setas e letras continuam servindo a campos, listas e tabelas que rolam.
  if (typing || event.target.closest("[popover], .scroll")) return;
  const key = event.key.toLowerCase();
  const tab = /^[1-9]$/.test(key) && tabAt(Number(key) - 1);
  const search = main.querySelector('input[type="search"]');
  if (tab) location.hash = tab;
  else if (key === "arrowleft" && state.monthly) $("previous").click();
  else if (key === "arrowright" && state.monthly) $("next").click();
  else if (key === "l") {
    links.showPopover();
    // Já, e não no evento: senão as primeiras letras viram atalhos.
    $("links-search").focus();
  }
  else if (key === "o") $("hide").click();
  else if (key === "r") $("refresh").click();
  else if (key === "e") toggleEditing();
  else if (key === "/" && search) search.focus();
  else return;
  event.preventDefault();
});

// ---------- telas da AUVP ----------
const links = $("links");
function drawLinks() {
  const text = $("links-search").value.trim();
  const group = (name, pages, kind = "") => h("section", { class: kind }, h("h3", {}, name),
    h("ul", { role: "list" }, pages.map(({ title, url, site: from }) => h("li", {}, away(url, title, kind === "found-links" && h("small", {}, from))))));
  const found = text ? searchLinks(text) : [];
  $("links-list").replaceChildren(...(!text
    ? [group("Mais usadas", favoriteLinks(state.visits), "favorites"), h("div", { class: "sites" }, SITES.map(({ name, links: pages }) => group(name, pages)))]
    : found.length ? [group("Resultado", found, "found-links")] : [empty("Nenhuma tela com esse nome.")]));
  if (text) announce(found.length ? `${found.length} ${found.length === 1 ? "tela" : "telas"}. Enter abre ${found[0].title}` : "Nenhuma tela com esse nome");
}
$("links-search").oninput = drawLinks;
$("links-search").onkeydown = (event) => {
  // O navegador usaria o primeiro Esc só para apagar o texto.
  if (event.key === "Escape") links.hidePopover();
  if (event.key !== "Enter") return;
  event.preventDefault();
  links.querySelector("#links-list a")?.click();
};
links.addEventListener("toggle", (event) => {
  if (event.newState !== "open") {
    // Limpa ao fechar: ao abrir, apagaria o que já foi digitado.
    $("links-search").value = "";
    drawLinks();
    return;
  }
  // No celular, abrir o teclado de cara esconderia a lista.
  if (matchMedia("(pointer: fine)").matches) $("links-search").focus();
});
// Conta o uso em qualquer lugar da página: é isso que ordena "Mais usadas".
document.addEventListener("click", (event) => {
  const chosen = event.target.closest?.('a[target="_blank"]');
  if (!chosen) return;
  if (isKnownLink(chosen.href)) {
    state.visits[chosen.href] = (state.visits[chosen.href] ?? 0) + 1;
    save();
  }
  if (links.contains(chosen)) links.hidePopover();
});

addEventListener("hashchange", () => {
  state.tab = tabFromHash();
  // Ainda sem o mês: a primeira carga já desenha a aba certa.
  if (!state.month) return;
  if (state.jump !== "transactions") state.filter = { ...NO_FILTER };
  draw();
  scrollTo(0, 0);
});
addEventListener("scroll", hideTip, { passive: true });
addEventListener("pointerdown", hideTip);
addEventListener("keydown", (event) => { if (event.key === "Escape") hideTip(); });

// ---------- partida ----------
// O código de acesso já virou cookie: sai da barra de endereço e do histórico.
history.replaceState(null, "", `/${location.hash}`);
const saved = await readLayout().catch((error) => ({ failed: error.message }));
Object.assign(state, { theme: scheme.content }, saved.prefs);
// O servidor já manda a página no tema salvo; isto cobre quem recarrega logo depois de trocar.
scheme.content = state.theme;
for (const option of document.getElementsByName("theme")) option.checked = option.value === state.theme;
$("shortcuts").checked = state.shortcuts;
start(saved);
drawLinks();
state.tab = tabFromHash();
const period = await load("period");
const reference = String(period.data?.currentMonth ?? "").slice(0, 7);
state.currentMonth = /^\d{4}-\d{2}$/.test(reference) ? reference : todayIso().slice(0, 7);
state.month = state.currentMonth;
$("month").replaceChildren(...Array.from({ length: 36 }, (_, index) => {
  const month = shift(state.currentMonth, -index);
  return h("option", { value: month }, capital(monthName(month)));
}));
draw();
