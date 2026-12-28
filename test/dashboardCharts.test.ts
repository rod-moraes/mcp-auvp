import { beforeAll, describe, expect, it, vi } from "vitest";

/* eslint-disable @typescript-eslint/no-explicit-any */
let charts: any;
let sources: any;
let widgets: any;
let search: any;
let state: any;

beforeAll(async () => {
  // Os módulos só tocam na página ao desenhar; ao carregar, procuram dois elementos.
  vi.stubGlobal("document", { getElementById: () => null });
  vi.stubGlobal("addEventListener", () => undefined);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
  const load = (name: string) => import(`../assets/dashboard/${name}.js`);
  [charts, sources, widgets, search, { state }] = await Promise.all(["charts", "sources", "widgets", "search", "state"].map(load));
  Object.assign(state, { month: "2026-12", currentMonth: "2026-12" });
});

const frame = (data: string, input: object, options = {}) => sources.SOURCES[data].frame(input, sources.cleanOptions(data, options));

describe("tipos de gráfico", () => {
  const parts = (count: number) => ({ shape: "parts", whole: true, unit: "money", rows: Array.from({ length: count }, (_, index) => ({ name: `p${index}`, value: index + 1 })) });

  it("só oferece os que servem para o dado", () => {
    const time = (series: number, extra = {}) => ({ shape: "time", unit: "money", rows: [{ a: 1, b: 2 }, { a: 2, b: 1 }], series: [{ key: "a" }, { key: "b" }].slice(0, series), ...extra });
    expect(charts.typesFor(time(1))).toEqual(["columns", "line", "area", "table"]);
    expect(charts.typesFor(time(2))).toEqual(["columns", "line", "heat", "table"]);
    expect(charts.typesFor(time(2, { stack: true }))).toEqual(["columns", "stack", "share", "line", "heat", "table"]);
    // Dia da semana não é uma linha do tempo: ligar sábado a domingo não quer dizer nada.
    expect(charts.typesFor(time(1, { ordered: true }))).toEqual(["columns", "table"]);
    expect(charts.typesFor(parts(4))).toEqual(["bars", "strip", "donut", "treemap", "table"]);
    expect(charts.typesFor({ ...parts(4), whole: false })).toEqual(["bars", "table"]);
    expect(charts.typesFor(parts(1))).toEqual(["bars", "table"]);
  });

  it("não oferece 100% quando falta dinheiro, nem colunas finas demais", () => {
    const rows = (count: number) => Array.from({ length: count }, () => ({ a: 1, b: -1 }));
    expect(charts.typesFor({ shape: "time", unit: "money", stack: true, rows: rows(3), series: [{ key: "a" }, { key: "b" }] })).toEqual(["columns", "stack", "line", "table"]);
    expect(charts.typesFor({ shape: "time", unit: "money", rows: rows(31), series: [{ key: "a" }, { key: "b" }] })).not.toContain("columns");
  });

  it("junta o que sobra sem perder valor", () => {
    const folded = charts.fold(parts(10).rows, 6);
    expect(folded).toHaveLength(6);
    expect(folded.at(-1)).toMatchObject({ name: "Outros", value: 1 + 2 + 3 + 4 + 5 });
    expect(folded.reduce((sum: number, row: { value: number }) => sum + row.value, 0)).toBe(55);
    expect(charts.fold(parts(6).rows, 6).map((row: { name: string }) => row.name)).not.toContain("Outros");
  });

  it("cada parte mantém a cor quando a ordem muda", () => {
    const colors = (names: string[]) => Object.fromEntries(charts.paintParts("teste", names.map((name) => ({ name }))).map((row: { name: string; color: number }) => [row.name, row.color]));
    const before = colors(["Mercado", "Lazer", "Saúde"]);
    const after = colors(["Saúde", "Viagem", "Mercado"]);
    expect(after).toMatchObject({ Saúde: before.Saúde, Mercado: before.Mercado });
    expect(new Set(Object.values(after)).size).toBe(3);
    // Partes que se revezam entre os meses podem herdar a mesma cor, mas nunca no mesmo gráfico.
    for (const names of [["f", "b", "c", "d", "e"], ["a", "g", "c", "d", "e"], ["f", "g", "a", "b", "c"]]) {
      expect(new Set(Object.values(colors(names))).size).toBe(names.length);
    }
    // Num quadro de investimento, laranja (gasto) não aparece; e o que não tem nome é neutro.
    expect(Object.values(colors(["a", "b", "c", "d"]))).not.toContain(2);
    expect(colors(["Sem orçamento", "Outros"])).toEqual({ "Sem orçamento": 0, Outros: 0 });
  });

  it("os blocos enchem a área, na proporção de cada valor", () => {
    const sizes = [60, 25, 10, 5];
    const spots = charts.squarify(sizes, 400, 250);
    spots.forEach((spot: { x: number; y: number; w: number; h: number }, index: number) => {
      expect((spot.w * spot.h) / 100_000).toBeCloseTo(sizes[index]! / 100);
      expect(spot.x + spot.w).toBeLessThanOrEqual(400.001);
      expect(spot.y + spot.h).toBeLessThanOrEqual(250.001);
    });
  });

  it("deixa fora da dispersão só o que espremeria os outros, nunca um ativo da pessoa", () => {
    const rows = Array.from({ length: 12 }, (_, index) => ({ name: `a${index}`, x: 1 + index / 10, y: 5 + (index % 4) }));
    const wild = { name: "fora", x: 900, y: 5 };
    expect(charts.trim([...rows, wild])).toHaveLength(12);
    expect(charts.trim([...rows, { ...wild, own: true }])).toHaveLength(13);
  });
});

describe("dados dos gráficos", () => {
  it("toda fonte começa em um tipo que existe e com escolhas válidas", () => {
    for (const [key, source] of Object.entries<any>(sources.SOURCES)) {
      expect(charts.TYPES[source.best], key).toBeDefined();
      const options = sources.initialOptions(key);
      expect(sources.cleanOptions(key, options), key).toEqual(options);
      expect(source.title(options), key).toBeTruthy();
    }
  });

  it("escolha desconhecida volta ao padrão", () => {
    expect(sources.cleanOptions("quotes", { codes: "wege3, itub4;itub4 a", span: "9y", x: "1" })).toEqual({ codes: "WEGE3 ITUB4", span: "1y" });
    expect(sources.cleanOptions("quotes", { codes: "???" })).toEqual({ codes: "BOVA11 IVVB11", span: "1y" });
  });

  it("a cascata parte da renda e fecha na sobra", () => {
    const { rows } = frame("cascade", {
      summary: { current: { income: 1000, expenses: 600, invested: 150 } },
      budget: { budgets: [{ name: "Fixos", amountSpent: 500 }, { name: "Metas", kind: "SAVINGS", amountSpent: 150 }] },
    });
    expect(rows.map(({ name, value }: { name: string; value: number }) => [name, value])).toEqual([["Renda até agora", 1000], ["Fixos", -500], ["Sem orçamento", -100], ["Investido", -150], ["Sobra", 250]]);
    expect(rows.slice(0, -1).reduce((sum: number, row: { value: number }) => sum + row.value, 0)).toBe(rows.at(-1).value);
  });

  it("mais orçamentos do que cores: a soma do mês continua inteira", () => {
    const budgets = Array.from({ length: 8 }, (_, index) => ({ name: `o${index}`, amountSpent: 100 }));
    const { rows, series } = frame("budgets", { budgethistory: { months: [{ month: "2026-12", budgets }] }, history: { months: [{ reference_month: "2026-12", expense: 850 }] } });
    expect(series.map((item: { name: string }) => item.name)).toEqual(["o0", "o1", "o2", "o3", "o4", "Outros orçamentos", "Sem orçamento"]);
    expect(series.reduce((sum: number, item: { key: string }) => sum + rows[0][item.key], 0)).toBe(850);
  });

  it("a porcentagem do orçamento é do limite, não do total gasto", () => {
    const { rows } = frame("budget", { budget: { budgets: [{ name: "Fixos", amountSpent: 90, amountToSpent: 100 }, { name: "Prazeres", amountSpent: 110, amountToSpent: 100 }] } });
    expect(rows.map((row: { note: string }) => row.note.replace(/\s/g, " "))).toEqual(["90% do limite de R$ 100,00", "passou: 110% do limite de R$ 100,00"]);
  });

  it("um aluguel não muda o dia comum da semana", () => {
    const { rows } = frame("weekday", { daily: { days: [{ date: "2026-12-05", total: 2000 }, { date: "2026-12-12", total: 90 }, { date: "2026-12-19", total: 110 }], previous: [] } });
    expect(rows.at(-1)).toMatchObject({ title: "Sábado", value: 110 });
    expect(rows[0].value).toBe(0);
  });

  it("o patrimônio fecha, com ou sem o total pronto da AUVP", () => {
    const close = (networth: object) => { const { rows } = frame("wealth", { networth }); expect(rows.slice(0, -1).reduce((sum: number, row: { value: number }) => sum + row.value, 0)).toBeCloseTo(rows.at(-1).value); return rows.map((row: { name: string }) => row.name); };
    expect(close({ netWorth: 1130, assets: { total: 1250, investments: 1000, accounts: 200, reserves: 50 }, liabilities: { total: 120, creditCards: 20, loans: 100 } })).toEqual(["Investimentos", "Contas", "Reservas e outros saldos", "Cartões", "Empréstimos e outras dívidas", "Patrimônio líquido"]);
    expect(close({ netWorth: 1180, assets: { investments: 1000, accounts: 200 }, liabilities: { creditCards: 20 } })).toEqual(["Investimentos", "Contas", "Cartões", "Patrimônio líquido"]);
  });

  it("avisa quando parte do gasto do mês tem data de outro", () => {
    const daily = { days: [{ date: "2026-12-01", total: 60 }] };
    expect(frame("daily", { daily, summary: { current: { expenses: 100 } } }).note).toMatch(/40,00 contam neste mês/);
    expect(frame("daily", { daily, summary: { current: { expenses: 60 } } }).note).toBeUndefined();
  });

  it("compara ativos a partir do primeiro dia em que todos existem", () => {
    const { rows, unit, series } = frame("quotes", { quotes: { series: [
      { code: "WEGE3", points: [{ date: "2026-01-02", close: 50 }, { date: "2026-01-05", close: 100 }, { date: "2026-01-06", close: 110 }] },
      { code: "ITUB4", points: [{ date: "2026-01-05", close: 20 }, { date: "2026-01-06", close: 15 }] },
    ] } }, { codes: "WEGE3 ITUB4" });
    expect(unit).toBe("change");
    expect(series.map((item: { name: string }) => item.name)).toEqual(["WEGE3", "ITUB4"]);
    expect(rows).toHaveLength(2);
    expect([rows[0].v0, rows[0].v1]).toEqual([0, 0]);
    expect(rows[1].v0).toBeCloseTo(10);
    expect(rows[1].v1).toBeCloseTo(-25);
  });

  it("feriado em um país só não abre buraco na comparação", () => {
    const { rows } = frame("quotes", { quotes: { series: [
      { code: "WEGE3", points: [{ date: "2026-01-02", close: 100 }, { date: "2026-01-05", close: 100 }, { date: "2026-01-06", close: 120 }] },
      { code: "IVVB11", points: [{ date: "2026-01-02", close: 10 }, { date: "2026-01-06", close: 11 }] },
    ] } }, { codes: "WEGE3 IVVB11" });
    expect(rows.map((row: { v1: number }) => Math.round(row.v1))).toEqual([0, 0, 10]);
  });
});

describe("catálogo", () => {
  it("todo item vira um widget que o quadro sabe desenhar", () => {
    const keys = widgets.ENTRIES.map((entry: { key: string }) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const entry of widgets.ENTRIES) {
      const made = entry.make();
      const card = widgets.cardOf(made);
      expect(card.title, entry.key).toBeTruthy();
      expect(card.render, entry.key).toBeTypeOf("function");
      expect(made.w, entry.key).toBeGreaterThanOrEqual(card.min);
      expect(widgets.entryOf(made), entry.key).toBe(entry);
    }
    for (const { widgets: list } of [...widgets.MODEL, ...widgets.STARTERS]) {
      for (const widget of list) {
        expect(widgets.cardOf(widget), widget.type).toBeDefined();
        expect(widget.x + widget.w).toBeLessThanOrEqual(13);
      }
    }
    expect(widgets.cardOf({ type: "nao-existe" })).toBeUndefined();
    expect(widgets.cardOf({ type: "chart", chart: { data: "nao-existe" } })).toBeUndefined();
  });

  it("acha pelo jeito de falar", () => {
    const top = (text: string, count = 6) => search.searchEntries(widgets.ENTRIES, text).found.slice(0, count).map((entry: { key: string }) => entry.key);
    const cases: Array<[string, string]> = [
      ["cartão", "cards"], ["contas a pagar", "upcoming"], ["quanto tenho", "networth"], ["quanto posso gastar hoje", "month"], ["bitcoin", "asset"], ["avisos", "alerts"],
      ["aporte", "chart-flow-invested"], ["rebalancear", "chart-allocation"], ["quanto rendeu", "chart-returns"], ["gastos por mês", "chart-flow-spent"], ["meus dividendos", "payouts"], ["CDB", "positions"], ["fii", "mine"], ["boleto", "upcoming"], ["pizza", "chart-holdings"], ["ibovespa", "market"], ["reserva de emergência", "reserve"],
    ];
    for (const [text, key] of cases) expect(top(text), text).toContain(key);
    expect(search.searchEntries(widgets.ENTRIES, "zzz").found).toEqual([]);
    expect(search.searchEntries(widgets.ENTRIES, "dividendos marcianos")).toMatchObject({ close: true });
    expect(search.searchEntries(widgets.ENTRIES, " ").found).toHaveLength(widgets.ENTRIES.length);
    expect([" wege3 ", "wege3, itub4", "cartão", "wege3 cartão", ""].map(search.tickersIn)).toEqual([["WEGE3"], ["WEGE3", "ITUB4"], [], [], []]);
    expect(["pizza", "gráfico de linhas", "mapa de calor", "cartão"].map(search.typeIn)).toEqual(["donut", "line", "heat", undefined]);
  });
});
