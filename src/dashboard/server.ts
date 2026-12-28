import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { acceptsPick, type DashboardData, isSectionName } from "./data.js";
import { fileLayout, type LayoutStore } from "./layout.js";

const HOST = "127.0.0.1";
const ASSETS = new URL("../../assets/dashboard/", import.meta.url);
const MAX_LAYOUT_BYTES = 64 * 1024;
const JAVASCRIPT = "text/javascript; charset=utf-8";
const FILES: Record<string, [file: string, type: string]> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", JAVASCRIPT],
  "/insights.js": ["insights.js", JAVASCRIPT],
  "/links.js": ["links.js", JAVASCRIPT],
  "/state.js": ["state.js", JAVASCRIPT],
  "/ui.js": ["ui.js", JAVASCRIPT],
  "/api.js": ["api.js", JAVASCRIPT],
  "/finance.js": ["finance.js", JAVASCRIPT],
  "/market.js": ["market.js", JAVASCRIPT],
  "/widgets.js": ["widgets.js", JAVASCRIPT],
  "/board.js": ["board.js", JAVASCRIPT],
  "/edit.js": ["edit.js", JAVASCRIPT],
  "/search.js": ["search.js", JAVASCRIPT],
  "/grid.js": ["grid.js", JAVASCRIPT],
  "/charts.js": ["charts.js", JAVASCRIPT],
  "/sources.js": ["sources.js", JAVASCRIPT],
  "/catalog.js": ["catalog.js", JAVASCRIPT],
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
 * Página local, só leitura na AUVP: a única escrita é o arquivo de abas e
 * preferências deste computador. Outros programas e sites abertos no navegador
 * alcançam esta porta, por isso toda resposta exige o código de acesso e o
 * `Host` exato (contra DNS rebinding), e a escrita também exige a `Origin`.
 */
export async function startDashboardServer(
  data: DashboardData,
  layout: LayoutStore = fileLayout(),
): Promise<DashboardServer> {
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
    const url = new URL(request.url ?? "/", origin);
    const saving = request.method === "PUT" && url.pathname === "/api/layout";
    if (request.method !== "GET" && !saving) return send(response, 405, "Só leitura.");

    const linkKey = url.pathname === "/" ? url.searchParams.get("k") : null;
    if (!matches(linkKey ?? readCookie(request, cookieName), key)) {
      return send(response, 401, "Link vencido. Peça ao agente para abrir o dashboard de novo.");
    }

    if (saving) {
      const json = request.headers["content-type"]?.startsWith("application/json");
      if (request.headers.origin !== origin || !json) return send(response, 403, "Acesso negado.");
      const body = await readBody(request);
      if (body === undefined) return send(response, 413, "Layout grande demais.");
      const result = await layout.write(body);
      if (result === "invalid") return send(response, 400, "Layout inválido.");
      if (result === "stale") return send(response, 409, "As abas mudaram em outra janela.");
      return send(response, 204, "");
    }
    if (url.pathname === "/api/layout") {
      return sendJson(response, { ...(await layout.read()), modules: data.modules });
    }

    const file = FILES[url.pathname];
    if (file) {
      const [name, type] = file;
      let content: string | Buffer = await readFile(new URL(name, ASSETS));
      if (name === "index.html") {
        // Já sai com o tema escolhido: a página não pisca no tema errado.
        const { theme = "light dark" } = (await layout.read()).prefs ?? {};
        content = String(content).replace('name="color-scheme" content="light dark"', `name="color-scheme" content="${theme}"`);
      }
      return send(response, 200, content, {
        "content-type": type,
        ...(linkKey
          ? { "set-cookie": `${cookieName}=${key}; HttpOnly; SameSite=Strict; Path=/` }
          : {}),
      });
    }

    const section = url.pathname.replace(/^\/api\//, "");
    const month = url.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
    const page = Number(url.searchParams.get("page") ?? 1);
    const pick = url.searchParams.get("pick") ?? undefined;
    if (!url.pathname.startsWith("/api/") || !isSectionName(section)) {
      return send(response, 404, "Não encontrado.");
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Number.isInteger(page) || page < 1 || !acceptsPick(section, pick)) {
      return send(response, 400, "Parâmetro inválido.");
    }
    sendJson(response, await data.get(section, { month, page, pick }, url.searchParams.has("refresh")));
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

function sendJson(response: ServerResponse, value: unknown): void {
  send(response, 200, JSON.stringify(value), { "content-type": "application/json; charset=utf-8" });
}

/** `undefined` quando passa do limite; `null` quando não é JSON. */
async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_LAYOUT_BYTES) return undefined;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    return null;
  }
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
