import { expect, it } from "vitest";
import { fakeApi } from "./helpers/fake-api.js";

it("nunca devolve os dados cadastrais da Minha AUVP", async () => {
  const api = fakeApi({
    "GET /api/profile": {
      status: "ok",
      data: {
        identity: { email: "secreto@example.com", cpfMasked: "***.123", phone: "1199" },
        member: { plan: "Pro" },
        financial: { netWorth: 10, transactions: [{ description: "PIX" }], investorProfile: "arrojado" },
        escola: { atividades: [{ id: "1" }, { id: "2" }], turma: "56" },
        campoNovo: { cpf: "123" },
      },
    },
  });
  api.client.setMinhaCookieHeader("hub_session=x");
  const { data, text } = await api.run("auvp_minha_get_overview");
  expect(data.financial).toEqual({ netWorth: 10, investorProfile: "arrojado" });
  expect(data.school).toEqual({ turma: "56", activitiesSeen: 2 });
  expect(text).not.toMatch(/secreto|cpf|1199|PIX/i);
  expect(api.calls[0]!.headers.cookie).toBeUndefined();
});

it("envia a sessão do hub só para o hub", async () => {
  const api = fakeApi({ "GET /api/lives/calendar": {}, "GET /loans": {} });
  api.client.setMinhaCookieHeader("hub_session=x");
  await api.client.getMinha("/api/lives/calendar");
  await api.client.get("/loans");
  expect(api.calls[0]!.headers.cookie).toBe("hub_session=x");
  expect(api.calls[1]!.headers.cookie).toBeUndefined();
});
