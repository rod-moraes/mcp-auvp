import { AuvpFinancasClient } from "../../src/core/http-client.js";
import { callAuvpTool } from "../../src/mcp/registry.js";

export interface RecordedCall {
  method: string;
  url: URL;
  body: unknown;
  headers: Record<string, string>;
}

type Reply = unknown | Response | ((call: RecordedCall) => unknown);

/** Cliente de verdade com a rede simulada; a chave é "MÉTODO /caminho". */
export function fakeApi(routes: Record<string, Reply>, options: { financasApiKey?: string } = {}) {
  const calls: RecordedCall[] = [];
  const client = new AuvpFinancasClient({
    ...options,
    retryDelayMs: 0,
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      const call: RecordedCall = {
        method: init?.method ?? "GET",
        url,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        headers: init?.headers as Record<string, string>,
      };
      calls.push(call);
      const route = routes[`${call.method} ${url.pathname}`];
      const reply = typeof route === "function" ? route(call) : route;
      if (reply instanceof Response) return reply.clone();
      if (reply === undefined) return new Response('{"message":"Not Found"}', { status: 404 });
      return new Response(typeof reply === "string" ? reply : JSON.stringify(reply));
    },
  });

  return {
    client,
    calls,
    async run(name: string, args: unknown = {}, readOnly = false) {
      const result = await callAuvpTool(client, name, args, undefined, readOnly);
      const [content] = result.content;
      const text = content?.type === "text" ? content.text : "";
      return {
        isError: result.isError ?? false,
        text,
        // Testes leem campos soltos de JSON; o formato é conferido nas asserções.
        data: (result.isError ? undefined : JSON.parse(text)) as any,
      };
    },
  };
}
