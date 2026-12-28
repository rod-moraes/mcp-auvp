import { describe, expect, it } from "vitest";
import { getMaxResponseChars, serializePayload } from "../src/mcp/payload.js";

describe("serializePayload", () => {
  it("não indenta nem altera respostas pequenas", () => {
    expect(serializePayload({ a: [1, 2] })).toBe('{"a":[1,2]}');
  });

  it("corta a lista grande, mantém JSON válido e avisa", () => {
    const rows = Array.from({ length: 2_000 }, (_, id) => ({ id, text: "x".repeat(40) }));
    const text = serializePayload({ total: 2_000, rows }, 10_000);
    const parsed = JSON.parse(text);
    expect(text.length).toBeLessThanOrEqual(10_000);
    expect(parsed.dados.total).toBe(2_000);
    expect(parsed.dados.rows[0].id).toBe(0);
    expect(parsed.dados.rows.length).toBeGreaterThan(50);
    expect(parsed.cortes["dados.rows"]).toEqual({
      total: 2_000,
      mostrados: parsed.dados.rows.length,
    });
  });

  it("corta textos enormes e listas aninhadas", () => {
    const text = serializePayload({ html: "a".repeat(100_000), g: { l: [1, 2, 3] } }, 5_000);
    expect(text.length).toBeLessThanOrEqual(5_000);
    expect(JSON.parse(text).dados.g.l).toEqual([1, 2, 3]);
    const nested = [{ posts: Array.from({ length: 900 }, () => "y".repeat(50)) }];
    expect(serializePayload(nested, 5_000).length).toBeLessThanOrEqual(5_000);
  });

  it("nunca esvazia a lista: corta o texto do item que sobrou", () => {
    const posts = [{ content: "a".repeat(70_000) }, { content: "b".repeat(70_000) }];
    const text = serializePayload({ posts }, 60_000);
    const { dados } = JSON.parse(text);
    expect(text.length).toBeLessThanOrEqual(60_000);
    expect(dados.posts).toHaveLength(1);
    expect(dados.posts[0].content.length).toBeGreaterThan(20_000);
  });

  it("aceita um limite próprio e ignora valores inválidos", () => {
    expect(getMaxResponseChars({ AUVP_MAX_RESPONSE_CHARS: "20000" })).toBe(20_000);
    expect(getMaxResponseChars({ AUVP_MAX_RESPONSE_CHARS: "abc" })).toBe(60_000);
    expect(getMaxResponseChars({ AUVP_MAX_RESPONSE_CHARS: "5" })).toBe(60_000);
  });
});
