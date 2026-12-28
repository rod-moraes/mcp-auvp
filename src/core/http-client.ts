import {
  ANALITICA_BROWSER_UA,
  xsrfHeaderFromCookie,
} from "../analitica/cookies.js";
import type { QueryParams } from "./query.js";
import { appendQueryParams } from "./query.js";
import { AuvpApiError } from "./errors.js";
import type { StringHeaders } from "./config.js";
import { loadConfigFromEnv } from "./config.js";

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface AuvpFinancasClientOptions {
  apiBaseUrl?: string;
  origin?: string;
  analiticaBaseUrl?: string;
  analiticaOrigin?: string;
  comunidadeBaseUrl?: string;
  comunidadeOrigin?: string;
  carteiraBaseUrl?: string;
  carteiraOrigin?: string;
  dicionarioBaseUrl?: string;
  minhaBaseUrl?: string;
  financasApiKey?: string;
  /** Espera antes de repetir uma leitura que falhou de forma passageira. */
  retryDelayMs?: number;
  timeoutMs?: number;
  extraHeaders?: StringHeaders;
  fetchImpl?: FetchLike;
}

interface RequestOptions {
  query?: QueryParams;
  body?: unknown;
  baseUrl?: URL;
  origin?: string;
  accept?: string;
  responseType?: "json" | "text";
  extraHeaders?: StringHeaders;
  timeoutMs?: number;
  authTarget?: AuthTarget;
  /** Repete a chamada sem o cookie salvo (rotas públicas com sessão vencida). */
  anonymous?: boolean;
}

type AuthTarget =
  | "financas"
  | "analitica"
  | "comunidade"
  | "carteira"
  | "minha"
  | "none";

const TRANSIENT_STATUS = new Set([502, 503, 504]);

export class AuvpFinancasClient {
  private readonly apiBaseUrl: URL;
  private readonly origin: string;
  private readonly analiticaBaseUrl: URL;
  private readonly analiticaOrigin: string;
  private readonly comunidadeBaseUrl: URL;
  private readonly comunidadeOrigin: string;
  private readonly carteiraBaseUrl: URL;
  private readonly carteiraOrigin: string;
  private readonly dicionarioBaseUrl: URL;
  private readonly minhaBaseUrl: URL;
  private readonly minhaOrigin: string;
  private readonly financasApiKey?: string;
  private readonly retryDelayMs: number;
  private readonly cache = new Map<string, { expiresAt: number; value: Promise<unknown> }>();
  private readonly timeoutMs: number;
  private readonly extraHeaders: StringHeaders;
  private readonly fetchImpl: FetchLike;
  private bearerToken?: string;
  private analiticaCookieHeader?: string;
  private comunidadeCookieHeader?: string;
  private carteiraToken?: string;
  private minhaCookieHeader?: string;

  constructor(options: AuvpFinancasClientOptions = {}) {
    const envConfig = loadConfigFromEnv();

    this.apiBaseUrl = new URL(options.apiBaseUrl ?? envConfig.apiBaseUrl);
    this.origin = options.origin ?? envConfig.origin;
    this.analiticaBaseUrl = new URL(
      options.analiticaBaseUrl ?? envConfig.analiticaBaseUrl,
    );
    this.analiticaOrigin =
      options.analiticaOrigin ?? envConfig.analiticaOrigin;
    this.comunidadeBaseUrl = new URL(
      options.comunidadeBaseUrl ?? envConfig.comunidadeBaseUrl,
    );
    this.comunidadeOrigin =
      options.comunidadeOrigin ?? envConfig.comunidadeOrigin;
    this.carteiraBaseUrl = new URL(
      options.carteiraBaseUrl ?? envConfig.carteiraBaseUrl,
    );
    this.carteiraOrigin = options.carteiraOrigin ?? envConfig.carteiraOrigin;
    this.dicionarioBaseUrl = new URL(
      options.dicionarioBaseUrl ?? envConfig.dicionarioBaseUrl,
    );
    this.minhaBaseUrl = new URL(options.minhaBaseUrl ?? envConfig.minhaBaseUrl);
    this.minhaOrigin = envConfig.minhaOrigin;
    this.financasApiKey = options.financasApiKey ?? envConfig.financasApiKey;
    this.retryDelayMs = options.retryDelayMs ?? 400;
    this.timeoutMs = options.timeoutMs ?? envConfig.timeoutMs;
    this.extraHeaders = options.extraHeaders ?? envConfig.extraHeaders;
    this.fetchImpl = options.fetchImpl ?? fetch;

  }

  async get(path: string, query?: QueryParams): Promise<unknown> {
    return this.request("GET", path, { query });
  }

  async post(path: string, body: unknown, query?: QueryParams): Promise<unknown> {
    return this.request("POST", path, { body, query });
  }

  async patch(path: string, body: unknown): Promise<unknown> {
    return this.request("PATCH", path, { body });
  }

  async delete(path: string, query?: QueryParams): Promise<unknown> {
    return this.request("DELETE", path, { query });
  }

  /** Guarda em memória dados de referência iguais para todos os usuários. */
  async cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value as Promise<T>;
    }
    const value = load();
    this.cache.set(key, { expiresAt: Date.now() + ttlMs, value });
    value.catch(() => this.cache.delete(key));
    return value;
  }

  async getMinha(path: string, query?: QueryParams): Promise<unknown> {
    return this.request("GET", path, {
      query,
      baseUrl: this.minhaBaseUrl,
      origin: this.minhaOrigin,
      authTarget: "minha",
    });
  }

  async getAnalitica(
    path: string,
    query?: QueryParams,
    options: Pick<RequestOptions, "timeoutMs"> = {},
  ): Promise<unknown> {
    return this.request("GET", path, {
      query,
      timeoutMs: options.timeoutMs,
      baseUrl: this.analiticaBaseUrl,
      origin: this.analiticaOrigin,
    });
  }

  async postAnalitica(
    path: string,
    body: unknown,
    query?: QueryParams,
  ): Promise<unknown> {
    return this.request("POST", path, {
      query,
      body,
      baseUrl: this.analiticaBaseUrl,
      origin: this.analiticaOrigin,
    });
  }

  async getAnaliticaText(
    path: string,
    query?: QueryParams,
    options: Pick<RequestOptions, "timeoutMs"> = {},
  ): Promise<string> {
    return this.request("GET", path, {
      query,
      baseUrl: this.analiticaBaseUrl,
      origin: this.analiticaOrigin,
      accept: "text/x-component, text/html, */*",
      responseType: "text",
      timeoutMs: options.timeoutMs,
    }) as Promise<string>;
  }

  async getComunidade(path: string, query?: QueryParams): Promise<unknown> {
    return this.request("GET", path, {
      query,
      baseUrl: this.comunidadeBaseUrl,
      origin: this.comunidadeOrigin,
      accept: "*/*",
      extraHeaders: {
        "x-requested-with": "XMLHttpRequest",
      },
    });
  }

  async getComunidadeText(path: string, query?: QueryParams): Promise<string> {
    return this.request("GET", path, {
      query,
      baseUrl: this.comunidadeBaseUrl,
      origin: this.comunidadeOrigin,
      accept: "text/html,application/xhtml+xml,*/*",
      responseType: "text",
    }) as Promise<string>;
  }

  async getComunidadeAjaxText(
    path: string,
    query?: QueryParams,
  ): Promise<string> {
    return this.request("GET", path, {
      query,
      baseUrl: this.comunidadeBaseUrl,
      origin: this.comunidadeOrigin,
      accept: "*/*",
      responseType: "text",
      extraHeaders: {
        "x-requested-with": "XMLHttpRequest",
      },
    }) as Promise<string>;
  }

  async getCarteira(path: string, query?: QueryParams): Promise<unknown> {
    return this.request("GET", path, {
      query,
      baseUrl: this.carteiraBaseUrl,
      origin: this.carteiraOrigin,
      authTarget: "carteira",
    });
  }

  async postCarteira(path: string, body: unknown): Promise<unknown> {
    return this.request("POST", path, {
      body,
      baseUrl: this.carteiraBaseUrl,
      origin: this.carteiraOrigin,
      authTarget: "carteira",
    });
  }

  async patchCarteira(path: string, body: unknown): Promise<unknown> {
    return this.request("PATCH", path, {
      body,
      baseUrl: this.carteiraBaseUrl,
      origin: this.carteiraOrigin,
      authTarget: "carteira",
    });
  }

  async deleteCarteira(path: string, query?: QueryParams): Promise<unknown> {
    return this.request("DELETE", path, {
      query,
      baseUrl: this.carteiraBaseUrl,
      origin: this.carteiraOrigin,
      authTarget: "carteira",
    });
  }

  async getDicionario(path: string, query?: QueryParams): Promise<unknown> {
    return this.request("GET", path, {
      query,
      baseUrl: this.dicionarioBaseUrl,
      origin: this.comunidadeOrigin,
      authTarget: "none",
      extraHeaders: {
        referer: `${this.comunidadeOrigin}/dicion%C3%A1rio/`,
      },
    });
  }

  async getCarteiraPageText(path: string): Promise<string> {
    return this.request("GET", path, {
      baseUrl: new URL(this.carteiraOrigin),
      origin: this.carteiraOrigin,
      authTarget: "none",
      accept: "text/csv,text/plain,*/*",
      responseType: "text",
    }) as Promise<string>;
  }

  setBearerToken(token: string): void {
    this.bearerToken = token;
  }

  getBearerToken(): string | undefined {
    return this.bearerToken;
  }

  setAnaliticaCookieHeader(cookieHeader: string): void {
    this.analiticaCookieHeader = cookieHeader;
  }

  clearAnaliticaCookieHeader(): void {
    this.analiticaCookieHeader = undefined;
  }

  getAnaliticaCookieHeader(): string | undefined {
    return this.analiticaCookieHeader;
  }

  setComunidadeCookieHeader(cookieHeader: string): void {
    this.comunidadeCookieHeader = cookieHeader;
  }

  clearComunidadeCookieHeader(): void {
    this.comunidadeCookieHeader = undefined;
  }

  getComunidadeCookieHeader(): string | undefined {
    return this.comunidadeCookieHeader;
  }

  setCarteiraToken(token: string): void {
    this.carteiraToken = token.replace(/^Bearer\s+/i, "").trim();
  }

  clearCarteiraToken(): void {
    this.carteiraToken = undefined;
  }

  getCarteiraToken(): string | undefined {
    return this.carteiraToken;
  }

  setMinhaCookieHeader(cookieHeader: string | undefined): void {
    this.minhaCookieHeader = cookieHeader;
  }

  hasFinancasApiKey(): boolean {
    return this.financasApiKey !== undefined;
  }

  getAuthStatus(): {
    hasBearerToken: boolean;
    hasAnaliticaCookie: boolean;
    hasComunidadeCookie: boolean;
    hasCarteiraToken: boolean;
    hasMinhaCookie: boolean;
    hasFinancasApiKey: boolean;
  } {
    return {
      hasBearerToken: this.bearerToken !== undefined,
      hasAnaliticaCookie: Boolean(
        this.analiticaCookieHeader && this.analiticaCookieHeader.length > 0,
      ),
      hasComunidadeCookie: Boolean(
        this.comunidadeCookieHeader && this.comunidadeCookieHeader.length > 0,
      ),
      hasCarteiraToken: Boolean(this.carteiraToken),
      hasMinhaCookie: Boolean(this.minhaCookieHeader),
      hasFinancasApiKey: this.financasApiKey !== undefined,
    };
  }

  private async request(
    method: "GET" | "PATCH" | "POST" | "DELETE",
    path: string,
    options: RequestOptions = {},
  ): Promise<unknown> {
    try {
      return await this.requestWithRetry(method, path, options);
    } catch (error) {
      const canRetryAnonymously =
        method === "GET" &&
        options.origin === this.analiticaOrigin &&
        Boolean(this.analiticaCookieHeader) &&
        error instanceof AuvpApiError &&
        error.status === 401;
      if (!canRetryAnonymously) {
        throw error;
      }
      // Um cookie vencido derruba até as rotas públicas da Analítica.
      try {
        return await this.requestWithRetry(method, path, { ...options, anonymous: true });
      } catch {
        throw error;
      }
    }
  }

  private async requestWithRetry(
    method: "GET" | "PATCH" | "POST" | "DELETE",
    path: string,
    options: RequestOptions,
  ): Promise<unknown> {
    try {
      return await this.send(method, path, options);
    } catch (error) {
      // Só leituras: repetir uma escrita poderia duplicá-la.
      const transient =
        method === "GET" &&
        error instanceof AuvpApiError &&
        TRANSIENT_STATUS.has(error.status ?? 0);
      if (!transient) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
      return this.send(method, path, options);
    }
  }

  private async send(
    method: "GET" | "PATCH" | "POST" | "DELETE",
    path: string,
    options: RequestOptions = {},
  ): Promise<unknown> {
    const baseUrl = options.baseUrl ?? this.apiBaseUrl;
    const url = new URL(path, baseUrl);
    appendQueryParams(url, options.query);

    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = this.buildHeaders(
        {
          ...(options.accept ? { accept: options.accept } : {}),
          ...options.extraHeaders,
        },
        method !== "GET",
        options.origin,
        options.authTarget,
        options.anonymous,
      );

      const init: RequestInit = {
        method,
        headers,
        signal: controller.signal,
      };

      if (method !== "GET" && method !== "DELETE") {
        init.body = JSON.stringify(options.body ?? {});
      }

      const response = await this.fetchImpl(url, init);
      const responseText = await response.text();

      if (!response.ok) {
        throw new AuvpApiError(
          buildHttpErrorMessage(response.status, url.toString(), responseText),
          {
            status: response.status,
            url: url.toString(),
            responseBody: responseText,
          },
        );
      }

      if (responseText.trim().length === 0) {
        return null;
      }

      const isAnalitica = options.origin === this.analiticaOrigin;
      if (isAnalitica && isAnaliticaLoginPage(responseText)) {
        throw new AuvpApiError(
          `A Analítica devolveu a tela de login para ${url.toString()}.`,
          { status: 401, url: url.toString() },
        );
      }

      if (options.responseType === "text") {
        return responseText;
      }

      try {
        const parsed = JSON.parse(responseText) as unknown;
        if (isAnalitica) {
          assertNoEmbeddedError(parsed, url.toString(), responseText);
        }
        return parsed;
      } catch (error) {
        if (error instanceof AuvpApiError) {
          throw error;
        }

        throw new AuvpApiError(
          `AUVP API returned invalid JSON for ${method} ${url.toString()}.`,
          {
            status: response.status,
            url: url.toString(),
            responseBody: responseText,
            cause: error,
          },
        );
      }
    } catch (error) {
      if (error instanceof AuvpApiError) {
        throw error;
      }

      if (controller.signal.aborted) {
        throw new AuvpApiError(
          `AUVP API request timed out after ${timeoutMs}ms: ${method} ${url.toString()}.`,
          { url: url.toString(), cause: error },
        );
      }

      throw new AuvpApiError(
        `AUVP API request failed: ${method} ${url.toString()}.`,
        { url: url.toString(), cause: error },
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private buildHeaders(
    overrides: StringHeaders = {},
    includeJsonContentType = false,
    originOverride?: string,
    authTarget?: AuthTarget,
    anonymous = false,
  ): StringHeaders {
    const origin = originOverride ?? this.origin;
    const target =
      authTarget ??
      (origin === this.analiticaOrigin
        ? "analitica"
        : origin === this.comunidadeOrigin
          ? "comunidade"
          : origin === this.carteiraOrigin
            ? "carteira"
            : "financas");
    const isAnaliticaRequest = target === "analitica";
    const isComunidadeRequest = target === "comunidade";
    const headers: StringHeaders = {
      accept: isComunidadeRequest
        ? "*/*"
        : isAnaliticaRequest
          ? "application/json, text/plain, */*"
          : "application/json",
      "accept-language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
      origin,
      referer: `${origin}/`,
      ...this.extraHeaders,
      ...overrides,
    };

    if (includeJsonContentType && !hasHeader(headers, "content-type")) {
      headers["content-type"] = "application/json";
    }

    if (isAnaliticaRequest) {
      headers["user-agent"] = ANALITICA_BROWSER_UA;
      headers["sec-fetch-dest"] = "empty";
      headers["sec-fetch-mode"] = "cors";
      headers["sec-fetch-site"] = "same-origin";

      if (this.analiticaCookieHeader && !anonymous && !hasHeader(headers, "cookie")) {
        headers.cookie = this.analiticaCookieHeader;
        Object.assign(headers, xsrfHeaderFromCookie(this.analiticaCookieHeader));
      }

      return headers;
    }

    if (isComunidadeRequest) {
      headers["user-agent"] = ANALITICA_BROWSER_UA;
      headers["sec-fetch-dest"] = "empty";
      headers["sec-fetch-mode"] = "cors";
      headers["sec-fetch-site"] = "same-origin";

      if (this.comunidadeCookieHeader && !hasHeader(headers, "cookie")) {
        headers.cookie = this.comunidadeCookieHeader;
      }

      return headers;
    }

    if (target === "carteira") {
      headers["user-agent"] = ANALITICA_BROWSER_UA;
      headers["sec-fetch-dest"] = "empty";
      headers["sec-fetch-mode"] = "cors";
      headers["sec-fetch-site"] = "same-site";
      if (this.carteiraToken && !hasHeader(headers, "authorization")) {
        headers.authorization = `Bearer ${this.carteiraToken}`;
      }
      return headers;
    }

    if (target === "minha") {
      headers["user-agent"] = ANALITICA_BROWSER_UA;
      if (this.minhaCookieHeader && !hasHeader(headers, "cookie")) {
        headers.cookie = this.minhaCookieHeader;
      }
      return headers;
    }

    if (target === "none") {
      return headers;
    }

    if (this.financasApiKey) {
      headers["x-api-key"] = this.financasApiKey;
      return headers;
    }

    if (this.bearerToken && !hasHeader(headers, "authorization")) {
      headers.authorization = `Bearer ${this.bearerToken}`;
    }


    return headers;
  }

}

function buildHttpErrorMessage(
  status: number,
  url: string,
  responseText: string,
): string {
  const bodyPreview =
    responseText.trim().length > 0
      ? ` Body: ${responseText.trim().slice(0, 500)}`
      : "";

  if (status === 429) {
    return `Limite de requisições da AUVP atingido em ${url}. Espere um minuto.${bodyPreview}`;
  }

  return `A AUVP respondeu HTTP ${status} em ${url}.${bodyPreview}`;
}

/** Com a sessão vencida, as páginas da Analítica trazem o login com HTTP 200. */
function isAnaliticaLoginPage(text: string): boolean {
  return /<title>[^<]*Login AUVP/i.test(text);
}

/** Algumas rotas da Analítica respondem HTTP 200 com o erro dentro do corpo. */
function assertNoEmbeddedError(
  payload: unknown,
  url: string,
  responseBody: string,
): void {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
  const { status, body } = payload as {
    status?: unknown;
    body?: { message?: unknown };
  };
  const message = typeof body?.message === "string" ? body.message : undefined;
  const code =
    typeof status === "number" && status >= 400 && status < 600
      ? status
      : message && /unauthorized/i.test(message)
        ? 401
        : message && /bad request/i.test(message)
          ? 400
          : undefined;
  if (code === undefined) return;
  throw new AuvpApiError(
    `A Analítica recusou a consulta (${code}${message ? `: ${message}` : ""}) em ${url}.`,
    { status: code, url, responseBody },
  );
}

function hasHeader(headers: StringHeaders, name: string): boolean {
  const lowerName = name.toLowerCase();
  return Object.keys(headers).some((headerName) =>
    headerName.toLowerCase() === lowerName,
  );
}
