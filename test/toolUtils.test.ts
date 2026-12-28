import { describe, expect, it } from "vitest";
import { AuvpApiError } from "../src/core/errors.js";
import { formatToolError } from "../src/mcp/tool-utils.js";

describe("formatToolError", () => {
  it("inclui dica de plano para 403", () => {
    const error = new AuvpApiError(
      'AUVP API returned HTTP 403 for https://financas-api.auvp.com.br/budgets/summary. Body: {"message":"Insufficient permissions"}',
      {
        status: 403,
        url: "https://financas-api.auvp.com.br/budgets/summary",
        responseBody: '{"message":"Insufficient permissions"}',
      },
    );

    expect(formatToolError(error)).toContain("O plano ou a permissão atual não alcança");
  });

  it("formata erros de validação 400 da API", () => {
    const error = new AuvpApiError(
      'AUVP API returned HTTP 400 for https://financas-api.auvp.com.br/transactions/manual. Body: {"message":["accountId must be a number"],"error":"Bad Request"}',
      {
        status: 400,
        url: "https://financas-api.auvp.com.br/transactions/manual",
        responseBody:
          '{"message":["accountId must be a number"],"error":"Bad Request"}',
      },
    );

    expect(formatToolError(error)).toContain(
      "Validação da API: accountId must be a number",
    );
  });
});
