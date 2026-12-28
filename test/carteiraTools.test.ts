import { describe, expect, it } from "vitest";
import { fakeApi } from "./helpers/fake-api.js";

const questions = [
  ...["q1", "q2", "q3"].map((id) => ({ _id: id, diagram: "diagrama-do-cerrado" })),
  { _id: "f1", diagram: "investimentos-imobiliarios" },
];
const user = {
  _id: "user-1", name: "Pessoa", email: "secreto@example.com", costs: [{ _id: "c" }],
  assets: [
    { _id: "a1", name: "PETR4", type: "acoes_nacionais", value: 300, strength: -1, updatedBy: "user-1" },
    { _id: "a2", name: "BTC", type: "criptomoedas", value: 100, amount: 2 },
    { _id: "a3", name: "CDB", type: "rendafixa", value: 150.5, amount: 1 },
  ],
  investimentGoals: [{ type: "acoes_nacionais", value: 60 }, { type: "rendafixa", value: 40 }],
  diagramQuestions: questions,
};
const routes = { "GET /auth/me": user, "GET /config": { dollarQuote: 5 } };

describe("Carteira", () => {
  it("compara cada classe com a meta e não expõe dados pessoais", async () => {
    const { data, text } = await fakeApi(routes).run("auvp_carteira_get_portfolio");
    expect(data.total).toBe(550.5);
    expect(data.classes).toEqual([
      { type: "acoes_nacionais", goalPercent: 60, currentPercent: 54.5, value: 300 },
      { type: "rendafixa", goalPercent: 40, currentPercent: 27.34, value: 150.5 },
      { type: "criptomoedas", goalPercent: 0, currentPercent: 18.17, value: 100 },
    ]);
    expect(data.assets[0]).toEqual({ _id: "a1", name: "PETR4", type: "acoes_nacionais", value: 300, strength: -1 });
    expect(data.questions).toBeUndefined();
    expect(text).not.toMatch(/secreto|Pessoa|"costs"/);
  });

  it("calcula a nota como SIM menos NÃO, inclusive negativa", async () => {
    const api = fakeApi({ ...routes, "PATCH /users/assets/a1/diagram": {} });
    const { data } = await api.run("auvp_carteira_answer_diagram", { assetId: "a1", yesQuestionIds: ["q1"] });
    expect(data.strength).toBe(-1);
    expect(api.calls.at(-1)!.body).toEqual({ responses: ["q1"], strength: -1 });
  });

  it.each([
    [{ assetId: "a1", yesQuestionIds: ["f1"] }, "não são desta classe"],
    [{ assetId: "a2", yesQuestionIds: [] }, "não têm perguntas"],
    [{ assetId: "zz", yesQuestionIds: [] }, "não encontrado"],
  ])("não grava respostas inconsistentes: %j", async (args, message) => {
    const api = fakeApi(routes);
    expect((await api.run("auvp_carteira_answer_diagram", args)).text).toContain(message);
    expect(api.calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("aceita nota negativa e envia só o que mudou", async () => {
    const api = fakeApi({ ...routes, "PATCH /users/assets/a1": {} });
    await api.run("auvp_carteira_update_asset", { assetId: "a1", strength: -11 });
    expect(api.calls.at(-1)!.body).toEqual({ strength: -11, updatedBy: "user-1" });
  });

  it("registra quantidade em ações e cripto e reais em renda fixa", async () => {
    const api = fakeApi({
      ...routes,
      "PATCH /users/assets/a2/sell-input": {},
      "PATCH /users/assets/a3/input": {},
      "PATCH /users/assets/a3": {},
    });
    const move = (args: object) => api.run("auvp_carteira_record_movement", args);
    await move({ assetId: "a2", kind: "sale", quantity: 0.5 });
    expect(api.calls.at(-1)).toMatchObject({ body: { value: 0.5 } });
    await move({ assetId: "a3", kind: "contribution", reais: 50 });
    expect(api.calls.at(-1)!.url.pathname).toBe("/users/assets/a3/input");
    await move({ assetId: "a3", kind: "sale", reais: 50.25 });
    expect(api.calls.at(-1)).toMatchObject({ body: { value: 100.25, updatedBy: "user-1" } });

    const writes = api.calls.filter((call) => call.method !== "GET").length;
    expect((await move({ assetId: "a2", kind: "sale", quantity: 9 })).text).toContain("maior que a posição");
    expect((await move({ assetId: "a2", kind: "contribution", reais: 100 })).text).toContain("informe quantity");
    expect((await move({ assetId: "a3", kind: "sale", quantity: 1 })).text).toContain("informe reais");
    expect(api.calls.filter((call) => call.method !== "GET")).toHaveLength(writes);
  });

  it.each(["", "?type=acoes_nacionais", "../x"])("nunca apaga sem um id válido: %j", async (assetId) => {
    const api = fakeApi(routes);
    expect((await api.run("auvp_carteira_delete_asset", { assetId })).isError).toBe(true);
    expect(api.calls).toEqual([]);
  });

  it("recusa metas que não somam 100", async () => {
    const api = fakeApi(routes);
    const result = await api.run("auvp_carteira_update_investment_goals", { goals: [{ type: "reits", value: 50 }] });
    expect(result.text).toContain("somar 100");
  });

  it("baixa o mapa de países uma vez só", async () => {
    const api = fakeApi({
      "GET /dados/paises_dados_completos_final.csv":
        "País,Country,Principal Índice,ETFs Americanos,S&P,Moody's,Fitch,Nível de Risco,Empresa,Ticker,Setor,GeoJSON name\nBrasil,Brazil,Ibovespa,EWZ,BB-,Ba2,BB,bb,Petrobras,PETR4,Energia,Brazil\n",
    });
    const { data } = await api.run("auvp_carteira_search_country_ratings", { query: "petr4" });
    await api.run("auvp_carteira_search_country_ratings", { query: "brasil" });
    expect(data.countries[0].ratings.sp).toBe("BB-");
    expect(api.calls).toHaveLength(1);
  });
});
