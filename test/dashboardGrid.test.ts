import { describe, expect, it } from "vitest";
// @ts-expect-error módulo do navegador, sem tipos
import * as grid from "../assets/dashboard/grid.js";

interface Widget { id: string; x: number; w: number }
const item = (id: string, x: number, w: number): Widget => ({ id, x, w });
const heights: Record<string, number> = { a: 100, b: 300, c: 100, d: 100, wide: 100, novo: 100, oculto: 0 };
const heightOf = ({ id }: Widget) => heights[id]!;
const ids = (list: Widget[]) => list.map(({ id }) => id).join("");
/** Topo de cada um, para ler o desenho. */
const tops = (list: Widget[]) => Object.fromEntries([...grid.place(list, heightOf)].map(([id, spot]: [string, { y: number }]) => [id, spot.y]));

describe("posição dos widgets", () => {
  // a | b
  // c | b
  // d | d
  const board = [item("a", 1, 8), item("c", 1, 8), item("b", 9, 4), item("d", 1, 12)];

  it("sobe cada um até encostar em quem divide coluna com ele", () => {
    expect(tops(board)).toEqual({ a: 0, c: 100, b: 0, d: 300 });
    expect(tops([item("oculto", 1, 12), ...board])).toMatchObject({ oculto: 0, a: 0, d: 300 });
  });

  it("ler de cima para baixo não muda o desenho", () => {
    const read = grid.byPosition(board, heightOf);
    expect(ids(read)).toBe("abcd");
    expect(tops(read)).toEqual(tops(board));
  });

  it("solta acima ou abaixo conforme o meio de quem está no caminho", () => {
    expect(tops(grid.dropAt(board, item("novo", 1, 8), 40, heightOf))).toMatchObject({ novo: 0, a: 100, c: 200, b: 0 });
    expect(tops(grid.dropAt(board, item("novo", 1, 8), 60, heightOf))).toMatchObject({ a: 0, novo: 100, c: 200, b: 0 });
    expect(tops(grid.dropAt(board, item("novo", 9, 4), 999, heightOf))).toMatchObject({ b: 0, d: 300, novo: 400 });
  });

  it("um largo no meio não desarruma quem ficou acima", () => {
    // O meio de b (150) está abaixo do ponto solto: b desce, a fica.
    expect(tops(grid.dropAt(board, item("wide", 1, 12), 120, heightOf))).toEqual({ a: 0, wide: 100, b: 200, c: 200, d: 500 });
  });

  it("alinha topos quase iguais, em vez de deixar um degrau", () => {
    heights.quase = 116;
    expect(tops([item("a", 1, 6), item("quase", 7, 6), item("c", 1, 6), item("d", 7, 6)])).toEqual({ a: 0, quase: 0, c: 100, d: 116 });
    expect(tops([item("a", 1, 6), item("quase", 7, 6), item("d", 7, 6), item("c", 1, 6)])).toMatchObject({ d: 116, c: 116 });
  });

  it("vizinhos do mesmo tamanho trocam de lugar sem mexer nos outros", () => {
    const row = [item("a", 1, 4), item("c", 5, 4), item("b", 9, 4)];
    const swapped = grid.swap(row, "a", 5, heightOf);
    expect(Object.fromEntries(swapped.map(({ id, x }: Widget) => [id, x]))).toEqual({ a: 5, c: 1, b: 9 });
    expect(new Set(Object.values(tops(swapped)))).toEqual(new Set([0]));
    expect(grid.step(row, "a", "right", heightOf)).toEqual(swapped);
    expect(grid.swap(row, "a", 1, heightOf)).toBeUndefined();
    expect(grid.swap(board, "b", 1, heightOf)).toBeUndefined();
  });

  it("anda um passo e para na borda", () => {
    expect(tops(grid.step(board, "c", "up", heightOf))).toMatchObject({ c: 0, a: 100 });
    expect(tops(grid.step(board, "a", "down", heightOf))).toMatchObject({ c: 0, a: 100 });
    expect(grid.step(board, "a", "up", heightOf)).toBe(board);
    expect(grid.step(board, "b", "right", heightOf)).toBe(board);
    expect(grid.step(board, "b", "left", heightOf).find(({ id }: Widget) => id === "b")).toMatchObject({ x: 5, w: 4 });
  });

  it("alargar nunca passa da grade", () => {
    expect(grid.resize(board, "b", 8, heightOf).find(({ id }: Widget) => id === "b")).toMatchObject({ x: 5, w: 8 });
    expect(grid.resize(board, "b", 4, heightOf)).toBe(board);
    expect(grid.fitColumn(11, 6)).toBe(7);
  });

  it("widget novo entra na coluna mais vazia", () => {
    expect(grid.freeColumn([item("a", 1, 4), item("b", 9, 4)], 4, heightOf)).toBe(5);
    expect(grid.freeColumn([item("a", 1, 4), item("c", 5, 4), item("b", 9, 4)], 4, heightOf)).toBe(1);
    expect(grid.freeColumn([], 12, heightOf)).toBe(1);
    // Metade cai em uma das metades, nunca montada sobre as duas.
    expect([3, 4, 6, 8, 9, 12].map(grid.stride)).toEqual([3, 4, 6, 4, 3, 4]);
  });
});
