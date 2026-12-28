import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { type DashboardData, isSectionName } from "./data.js";

const HOST = "127.0.0.1";
const ASSETS = new URL("../../assets/dashboard/", import.meta.url);
const FILES: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
};
const SECURITY_HEADERS = {
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "cross-origin-resource-policy": "same-origin",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

export interface DashboardServer {
  url: string;
  close(): Promise<void>;
}

/**
 * Página local, só leitura. Outros programas e sites abertos no navegador
 * alcançam esta porta, por isso toda resposta exige o código de acesso e o
 * `Host` exato (contra DNS rebinding).
 */
export async function startDashboardServer(data: DashboardData): Promise<DashboardServer> {
  const key = randomBytes(24).toString("base64url");
  let origin = "";
  let cookieName = "";

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      console.error("[mcp-auvp] Dashboard:", error instanceof Error ? error.message : error);
      if (!response.headersSent) send(response, 500, "Erro interno.");
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.headers.host !== new URL(origin).host) return send(response, 403, "Acesso negado.");
    if (request.method !== "GET") return send(response, 405, "Só leitura.");

    const url = new URL(request.url ?? "/", origin);
    const linkKey = url.pathname === "/" ? url.searchParams.get("k") : null;
    if (!matches(linkKey ?? readCookie(request, cookieName), key)) {
      return send(response, 401, "Link vencido. Peça ao agente para abrir o dashboard de novo.");
    }

    const file = FILES[url.pathname];
    if (file) {
      const [name, type] = file;
      return send(response, 200, await readFile(new URL(name, ASSETS)), {
        "content-type": type,
        ...(linkKey
          ? { "set-cookie": `${cookieName}=${key}; HttpOnly; SameSite=Strict; Path=/` }
          : {}),
      });
    }

    const section = url.pathname.replace(/^\/api\//, "");
    const month = url.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
    const page = Number(url.searchParams.get("page") ?? 1);
    if (!url.pathname.startsWith("/api/") || !isSectionName(section)) {
      return send(response, 404, "Não encontrado.");
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Number.isInteger(page) || page < 1) {
      return send(response, 400, "Parâmetro inválido.");
    }
    const result = await data.get(section, { month, page }, url.searchParams.has("refresh"));
    send(response, 200, JSON.stringify(result), {
      "content-type": "application/json; charset=utf-8",
    });
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, HOST, resolve);
  });
  // O painel não segura o processo: ele termina junto com o servidor MCP.
  server.unref();
  server.on("connection", (socket) => socket.unref());

  const { port } = server.address() as AddressInfo;
  origin = `http://${HOST}:${port}`;
  // Cookies ignoram a porta; o nome separa painéis de servidores diferentes.
  cookieName = `auvp_dashboard_${port}`;
  return {
    url: `${origin}/?k=${key}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

function send(
  response: ServerResponse,
  status: number,
  body: string | Buffer,
  headers: Record<string, string> = {},
): void {
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    ...SECURITY_HEADERS,
    ...headers,
  });
  response.end(body);
}

function readCookie(request: IncomingMessage, name: string): string | undefined {
  return request.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function matches(value: string | null | undefined, key: string): boolean {
  const given = Buffer.from(value ?? "");
  const expected = Buffer.from(key);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
