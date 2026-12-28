import { spawn } from "node:child_process";
import { z } from "zod";
import type { AuvpFinancasClient } from "../core/http-client.js";
import type { AuvpModule } from "../mcp/modules.js";
import { defineTool, type ToolDefinition, type ToolResult } from "../mcp/tool-utils.js";
import { DashboardData } from "./data.js";
import { type DashboardServer, startDashboardServer } from "./server.js";

type CallReadTool = (
  client: AuvpFinancasClient,
  name: string,
  args: Record<string, unknown>,
) => Promise<ToolResult>;

const openSchema = z
  .object({
    openBrowser: z.boolean().default(true).describe("false: só devolve o endereço"),
  })
  .strict();

const running = new WeakMap<AuvpFinancasClient, Promise<DashboardServer>>();

export function createDashboardToolDefinitions(
  modules: readonly AuvpModule[],
  callReadTool: CallReadTool,
): ToolDefinition[] {
  // Sem Finanças, quase todos os blocos ficariam vazios.
  if (!modules.includes("financas")) return [];
  return [
    defineTool(
      "auvp_open_dashboard",
      "Abre no navegador um painel local, só leitura, com o mês, os gastos, os investimentos e o mercado do usuário, em abas, widgets e gráficos que ele monta na própria página. Use quando ele pedir um painel ou dashboard. Os dados não passam por esta conversa.",
      openSchema,
      async (client, args) => {
        let server = running.get(client);
        if (!server) {
          server = startDashboardServer(
            new DashboardData((name, input) => callReadTool(client, name, input), modules),
          );
          running.set(client, server);
          server.catch(() => running.delete(client));
        }
        const { url } = await server;
        const opened = args.openBrowser && process.env.AUVP_DASHBOARD_OPEN !== "0"
          ? await openInBrowser(url)
          : false;
        return {
          url,
          opened,
          note: "O endereço só abre neste computador e enquanto este servidor MCP estiver ligado.",
        };
      },
    ),
  ];
}

function openInBrowser(url: string): Promise<boolean> {
  const [command, args]: [string, string[]] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
        : ["xdg-open", [url]];
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.once("error", () => resolve(false));
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
}
