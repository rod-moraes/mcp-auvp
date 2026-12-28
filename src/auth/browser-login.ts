import { chmodSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Browser, BrowserContext, Page } from "playwright-core";
import {
  ANALITICA_ORIGIN,
  buildCookieHeaderFromPlaywrightCookies,
  hasAnaliticaSessionCookie,
  getAnaliticaCookieFilePath,
  persistAnaliticaCookieHeader,
} from "../analitica/cookies.js";
import {
  COMUNIDADE_HOME_URL,
  hasComunidadeSessionCookie,
  isComunidadeGuestHtml,
  getComunidadeCookieFilePath,
  persistComunidadeCookieHeader,
} from "../comunidade/cookies.js";
import {
  getBrowserProfileDir,
  getDefaultAuthDir,
  getStorageStatePath,
  getTokenFilePath,
  isBearerTokenExpired,
  persistBearerToken,
} from "./storage.js";
import { AuvpConfigError } from "../core/errors.js";
import { DEFAULT_CARTEIRA_BASE_URL } from "../core/config.js";
import {
  CARTEIRA_HOME_URL,
  CARTEIRA_LOCAL_STORAGE_KEY,
  getCarteiraTokenFilePath,
  persistCarteiraToken,
} from "../carteira/auth.js";
import {
  getMinhaCookieFilePath,
  MINHA_API_BASE,
  MINHA_SESSION_COOKIE,
  MINHA_SIGNIN_URL,
  persistMinhaCookie,
} from "../minha/auth.js";
import { ALL_AUVP_MODULES, type AuvpModule } from "../mcp/modules.js";

/** A própria API inicia o SSO; com a sessão do SSO viva, volta logado sem clique. */
const LOGIN_URL =
  "https://financas-api.auvp.com.br/auth/redirect-url?provider=auvp";
const ANALITICA_SIGNIN_URL = `${ANALITICA_ORIGIN}/api/auth/signin`;
const DASHBOARD_URL = "https://financas.auvp.com.br/";
const FINANCAS_ORIGIN = "https://financas.auvp.com.br";

export interface BrowserLoginOptions {
  fresh?: boolean;
  headless?: boolean;
  waitTimeoutMs?: number;
  modules?: readonly AuvpModule[];
}

export interface BrowserLoginResult {
  token: string;
  tokenFile: string;
  profileDir: string;
  method: "silent_browser" | "interactive_browser";
  captured: CapturedModules;
}

let openInteractiveContext: BrowserContext | null = null;

async function loadPlaywright() {
  try {
    return await import("playwright-core");
  } catch {
    throw new AuvpConfigError(
      "O login pelo navegador precisa do playwright-core. Reinstale o mcp-auvp.",
    );
  }
}

async function readAccessToken(
  context: BrowserContext,
): Promise<string | undefined> {
  const cookies = await context.cookies([FINANCAS_ORIGIN, DASHBOARD_URL]);
  const token = cookies.find((cookie) => cookie.name === "accessToken")?.value;
  // O perfil salvo pode guardar um accessToken vencido: ele não conta como login.
  return token && isBearerTokenExpired(token) !== true ? token : undefined;
}

async function waitForAccessToken(
  context: BrowserContext,
  page: Page,
  timeoutMs: number,
): Promise<string | undefined> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const token = await readAccessToken(context);
    if (token) {
      return token;
    }

    await page.waitForTimeout(500);
  }

  return undefined;
}

async function getOrCreatePage(context: BrowserContext): Promise<Page> {
  for (const page of context.pages()) {
    if (!page.isClosed()) {
      return page;
    }
  }
  return context.newPage();
}

/** storage-state.json guarda todos os cookies da sessão: deixa só o dono ler. */
function restrictToOwner(path: string, mode: number): void {
  try {
    chmodSync(path, mode);
  } catch {
    /* Windows / FS sem suporte a chmod */
  }
}

async function persistStorageState(context: BrowserContext): Promise<void> {
  const path = getStorageStatePath();
  const dir = join(path, "..");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  restrictToOwner(dir, 0o700);
  await context.storageState({ path });
  restrictToOwner(path, 0o600);
}

async function isAnaliticaSessionLive(context: BrowserContext): Promise<boolean> {
  try {
    const response = await context.request.get(
      `${ANALITICA_ORIGIN}/api/auth/me`,
      { timeout: 15_000 },
    );
    return response.ok();
  } catch {
    return false;
  }
}

async function isComunidadeSessionLive(context: BrowserContext): Promise<boolean> {
  try {
    const response = await context.request.get(COMUNIDADE_HOME_URL, {
      timeout: 15_000,
    });
    return response.ok() && !isComunidadeGuestHtml(await response.text());
  } catch {
    return false;
  }
}

async function captureAnaliticaCookies(
  context: BrowserContext,
  page: Page,
  timeoutMs = 60_000,
): Promise<string | undefined> {
  console.error("[mcp-auvp] Coletando cookies do Analítica…");

  try {
    await page.goto(ANALITICA_SIGNIN_URL, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("ERR_ABORTED") && !message.includes("Timeout")) {
      throw error;
    }
  }

  try {
    await page.waitForURL(/analitica\.auvp\.com\.br/i, { timeout: 30_000 });
  } catch {
    /* SSO pode manter a navegação em andamento; seguimos aguardando cookies. */
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let header = "";
    try {
      header = buildCookieHeaderFromPlaywrightCookies(await context.cookies(ANALITICA_ORIGIN));
    } catch {
      break;
    }

    if (
      hasAnaliticaSessionCookie(header) &&
      (await isAnaliticaSessionLive(context))
    ) {
      const file = persistAnaliticaCookieHeader(header);
      console.error(`[mcp-auvp] Cookie do Analítica salvo em ${file}`);
      return file;
    }

    if (page.isClosed()) {
      break;
    }

    await page.waitForTimeout(1_500);
  }

  console.error(
    "[mcp-auvp] Cookies do Analítica ainda não disponíveis após visitar o site.",
  );
  return undefined;
}

async function captureComunidadeCookies(
  context: BrowserContext,
  page: Page,
  timeoutMs = 30_000,
): Promise<string | undefined> {
  console.error("[mcp-auvp] Coletando cookies da Comunidade…");
  console.error(
    "[mcp-auvp] Se necessário, faça login em comunidade.auvp.com.br na janela do navegador.",
  );

  try {
    await page.goto(COMUNIDADE_HOME_URL, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("ERR_ABORTED") && !message.includes("Timeout")) {
      throw error;
    }
  }

  if (!(await isComunidadeSessionLive(context))) {
    await page
      .goto(`${COMUNIDADE_HOME_URL}login/`, { waitUntil: "domcontentloaded", timeout: 60_000 })
      .catch(() => undefined);
  }

  const deadline = Date.now() + timeoutMs;
  let lastReminderAt = Date.now();
  while (Date.now() < deadline) {
    let header = "";
    try {
      header = buildCookieHeaderFromPlaywrightCookies(await context.cookies(COMUNIDADE_HOME_URL));
    } catch {
      break;
    }

    if (
      hasComunidadeSessionCookie(header) &&
      (await isComunidadeSessionLive(context))
    ) {
      const file = persistComunidadeCookieHeader(header);
      console.error(`[mcp-auvp] Cookie da Comunidade salvo em ${file}`);
      return file;
    }

    if (page.isClosed()) {
      break;
    }

    if (Date.now() - lastReminderAt >= 15_000) {
      console.error(
        "[mcp-auvp] Aguardando login na Comunidade… conclua o SSO na janela aberta.",
      );
      lastReminderAt = Date.now();
    }

    await page.waitForTimeout(1_500);
  }

  console.error(
    "[mcp-auvp] Cookies da Comunidade ainda não disponíveis após visitar o site.",
  );
  return undefined;
}

async function captureCarteiraToken(
  page: Page,
  timeoutMs = 60_000,
): Promise<string | undefined> {
  console.error("[mcp-auvp] Coletando token da Carteira…");
  try {
    await page.goto(CARTEIRA_HOME_URL, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("ERR_ABORTED") && !message.includes("Timeout")) throw error;
  }

  // O perfil persistente guarda no localStorage o token antigo da Carteira.
  // Ler ele direto salvava um token vencido (401) mesmo depois de um login novo.
  // Só persistimos um token que o backend aceita; se o salvo estiver vencido,
  // recarregamos a página para o site trocar o token.
  const deadline = Date.now() + timeoutMs;
  let rejected: string | undefined;
  let reloads = 0;
  while (Date.now() < deadline && !page.isClosed()) {
    const raw = await page.evaluate(
      (key) => globalThis.localStorage?.getItem(key) ?? undefined,
      CARTEIRA_LOCAL_STORAGE_KEY,
    ).catch(() => undefined);
    const token = normalizeCarteiraToken(raw);
    if (token && token !== rejected) {
      const status = await page.evaluate(
        async ({ url, bearer }) => {
          try {
            const res = await fetch(url, { headers: { authorization: `Bearer ${bearer}` } });
            return res.status;
          } catch {
            return 0;
          }
        },
        { url: new URL("auth/me", ensureTrailingSlash(DEFAULT_CARTEIRA_BASE_URL)).toString(), bearer: token },
      ).catch(() => 0);
      if (status >= 200 && status < 300) {
        const file = persistCarteiraToken(token);
        console.error(`[mcp-auvp] Token da Carteira validado e salvo em ${file}`);
        return file;
      }
      if (status === 401 || status === 403) {
        console.error("[mcp-auvp] Token da Carteira no navegador está vencido; aguardando renovação…");
        rejected = token;
        if (reloads < 3) {
          reloads += 1;
          await page.goto(CARTEIRA_HOME_URL, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined);
        }
      } else if (status === 0) {
        // Falha de rede/CORS na checagem: mantém o comportamento antigo.
        const file = persistCarteiraToken(token);
        console.error(`[mcp-auvp] Token da Carteira salvo sem validação em ${file}`);
        return file;
      }
    }
    await page.waitForTimeout(1000);
  }
  console.error("[mcp-auvp] Token da Carteira ainda não disponível após visitar o site.");
  return undefined;
}

async function captureMinhaCookie(
  context: BrowserContext,
  page: Page,
  timeoutMs = 30_000,
): Promise<string | undefined> {
  console.error("[mcp-auvp] Coletando sessão da Minha AUVP…");
  await page
    .goto(MINHA_SIGNIN_URL, { waitUntil: "domcontentloaded", timeout: 60_000 })
    .catch(() => undefined);

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !page.isClosed()) {
    const cookies = await context.cookies(`${MINHA_API_BASE}/api`).catch(() => []);
    const session = cookies.find((cookie) => cookie.name === MINHA_SESSION_COOKIE)?.value;
    if (session) {
      const live = await context.request
        .get(`${MINHA_API_BASE}/api/auth/me`, { timeout: 15_000 })
        .then((response) => response.ok())
        .catch(() => false);
      if (live) {
        return persistMinhaCookie(session);
      }
    }
    await page.waitForTimeout(1_000);
  }
  console.error("[mcp-auvp] Sessão da Minha AUVP ainda não disponível.");
  return undefined;
}

export type CapturedModules = Partial<Record<AuvpModule, string>>;

function buildLoginResult(
  token: string,
  tokenFile: string,
  profileDir: string,
  method: BrowserLoginResult["method"],
  captured: CapturedModules,
): BrowserLoginResult {
  return { token, tokenFile, profileDir, method, captured };
}

const MODULE_CAPTURES: Partial<
  Record<
    AuvpModule,
    (context: BrowserContext, page: Page, timeoutMs: number) => Promise<string | undefined>
  >
> = {
  analitica: captureAnaliticaCookies,
  comunidade: captureComunidadeCookies,
  carteira: (_context, page, timeoutMs) => captureCarteiraToken(page, timeoutMs),
  minha: captureMinhaCookie,
};

/** Cada módulo usa a própria aba, então o login demora o tempo do mais lento. */
async function captureSelectedModuleAuth(
  context: BrowserContext,
  modules: readonly AuvpModule[],
  timeoutMs: number,
): Promise<CapturedModules> {
  const entries = await Promise.all(
    modules.map(async (moduleName) => {
      const capture = MODULE_CAPTURES[moduleName];
      if (!capture) return undefined;
      const page = await context.newPage();
      try {
        return [moduleName, await capture(context, page, timeoutMs)] as const;
      } catch (error) {
        const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
        console.error(`[mcp-auvp] Falha ao capturar a sessão de ${moduleName}: ${message}`);
        return undefined;
      } finally {
        await page.close().catch(() => undefined);
      }
    }),
  );
  return Object.fromEntries(entries.filter((entry) => entry !== undefined)) as CapturedModules;
}

async function tryReadTokenFromOpenInteractiveContext(): Promise<
  string | undefined
> {
  if (!openInteractiveContext) {
    return undefined;
  }

  try {
    const page = await getOrCreatePage(openInteractiveContext);
    return await waitForAccessToken(openInteractiveContext, page, 1_000);
  } catch {
    return undefined;
  }
}

async function runSilentBrowserLogin(
  options: BrowserLoginOptions,
): Promise<BrowserLoginResult | undefined> {
  const waitTimeoutMs = options.waitTimeoutMs ?? 25_000;
  const modules = options.modules ?? ALL_AUVP_MODULES;
  const storageStatePath = getStorageStatePath();
  if (!existsSync(storageStatePath)) {
    return undefined;
  }

  let browser: Browser | undefined;

  try {
    browser = await launchHeadlessBrowser();
    const context = await browser.newContext({
      storageState: storageStatePath,
      locale: "pt-BR",
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    await page.goto(LOGIN_URL, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });

    const token = await waitForAccessToken(context, page, waitTimeoutMs);
    if (!token) {
      return undefined;
    }

    const savedTokenFile = persistBearerToken(token);
    const captured = await captureSelectedModuleAuth(context, modules, 30_000);
    await context.storageState({ path: storageStatePath });
    restrictToOwner(storageStatePath, 0o600);

    return buildLoginResult(
      token,
      savedTokenFile,
      getBrowserProfileDir(),
      "silent_browser",
      captured,
    );
  } catch (error) {
    // Falha aqui não pode impedir o login visível.
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    console.error(`[mcp-auvp] Renovação silenciosa indisponível: ${message}`);
    return undefined;
  } finally {
    await browser?.close();
  }
}

/** Usa o Chrome instalado e só depois o Chromium do Playwright (download à parte). */
async function launchHeadlessBrowser(): Promise<Browser> {
  const { chromium } = await loadPlaywright();
  try {
    return await chromium.launch({ headless: true, channel: "chrome" });
  } catch {
    return chromium.launch({ headless: true });
  }
}

async function launchPersistentContext(
  profileDir: string,
  headless: boolean,
): Promise<BrowserContext> {
  const { chromium } = await loadPlaywright();
  const baseOptions = {
    headless,
    viewport: { width: 1280, height: 800 },
    locale: "pt-BR",
    args: headless
      ? []
      : ["--start-maximized", "--disable-backgrounding-occluded-windows"],
  } as const;

  try {
    return await chromium.launchPersistentContext(profileDir, {
      ...baseOptions,
      channel: "chrome",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[mcp-auvp] Chrome não disponível (${message}). Tentando Chromium embutido…`,
    );
    return chromium.launchPersistentContext(profileDir, baseOptions);
  }
}

async function runInteractiveBrowserLogin(
  options: BrowserLoginOptions,
): Promise<BrowserLoginResult | undefined> {
  const fresh = options.fresh ?? false;
  const waitTimeoutMs = options.waitTimeoutMs ?? 10 * 60_000;
  const modules = options.modules ?? ALL_AUVP_MODULES;
  const profileDir = getBrowserProfileDir();
  const tokenFile = getTokenFilePath();

  mkdirSync(getDefaultAuthDir(), { recursive: true });
  mkdirSync(join(tokenFile, ".."), { recursive: true });

  if (fresh && existsSync(profileDir)) {
    await closeInteractiveBrowser();
    rmSync(profileDir, { recursive: true, force: true });
    const stateFile = getStorageStatePath();
    if (existsSync(stateFile)) {
      rmSync(stateFile, { force: true });
    }
  }
  if (fresh) {
    for (const credentialFile of [
      tokenFile,
      getAnaliticaCookieFilePath(),
      getComunidadeCookieFilePath(),
      getCarteiraTokenFilePath(),
      getMinhaCookieFilePath(),
    ]) {
      if (existsSync(credentialFile)) rmSync(credentialFile, { force: true });
    }
  }

  const pendingToken = await tryReadTokenFromOpenInteractiveContext();
  if (pendingToken) {
    const savedTokenFile = persistBearerToken(pendingToken);
    const captured = await captureSelectedModuleAuth(openInteractiveContext!, modules, 30_000);
    await persistStorageState(openInteractiveContext!);
    await closeInteractiveBrowser();

    return buildLoginResult(
      pendingToken,
      savedTokenFile,
      profileDir,
      "interactive_browser",
      captured,
    );
  }

  if (openInteractiveContext) {
    console.error(
      "[mcp-auvp] Já existe uma janela de login aberta. Conclua o login nela.",
    );
    return undefined;
  }

  const context = await launchPersistentContext(profileDir, false);
  openInteractiveContext = context;
  // O usuário pode fechar a janela sem concluir: o próximo login precisa abrir outra.
  context.on("close", () => {
    if (openInteractiveContext === context) openInteractiveContext = null;
  });
  const page = await getOrCreatePage(context);

  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) {
      return;
    }

    const url = frame.url();
    if (url.includes("/auth/auvp/callback") || url.includes("financas.auvp.com.br")) {
      console.error("[mcp-auvp] Detectada navegação pós-login, aguardando token…");
    }
  });

  try {
    console.error(
      "[mcp-auvp] Abrindo navegador para login no SSO. A janela permanece aberta até o token ser capturado.",
    );

    await page.goto(LOGIN_URL, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });

    let token = await readAccessToken(context);
    if (!token) {
      token = await waitForAccessToken(context, page, waitTimeoutMs);
    }

    if (!token) {
      console.error(
        "[mcp-auvp] Login ainda não concluído. A janela do navegador foi mantida aberta — finalize o login e chame auvp_ensure_auth novamente.",
      );
      return undefined;
    }

    const savedTokenFile = persistBearerToken(token);
    const captured = await captureSelectedModuleAuth(context, modules, 60_000);
    await persistStorageState(context);

    return buildLoginResult(
      token,
      savedTokenFile,
      profileDir,
      "interactive_browser",
      captured,
    );
  } finally {
    if (openInteractiveContext) {
      const token = await readAccessToken(openInteractiveContext).catch(() => undefined);
      if (token) {
        await closeInteractiveBrowser();
      }
    }
  }
}

export async function closeInteractiveBrowser(): Promise<void> {
  if (!openInteractiveContext) {
    return;
  }

  try {
    await openInteractiveContext.close();
  } catch {
    /* ignore */
  } finally {
    openInteractiveContext = null;
  }
}

async function runBrowserLoginInternal(
  options: BrowserLoginOptions = {},
): Promise<BrowserLoginResult | undefined> {
  const headless = options.headless ?? false;

  if (headless) {
    return runSilentBrowserLogin(options);
  }

  return runInteractiveBrowserLogin(options);
}

export async function runBrowserLogin(
  options: BrowserLoginOptions = {},
): Promise<BrowserLoginResult | undefined> {
  return browserLogins.run(options);
}

type LoginRunner = (
  options: BrowserLoginOptions,
) => Promise<BrowserLoginResult | undefined>;

/**
 * Um navegador por vez. Só aproveita a tentativa em andamento quando ela cobre
 * o pedido; do contrário, uma troca de conta receberia o login da conta antiga.
 */
export function createLoginQueue(runner: LoginRunner): { run: LoginRunner } {
  let active:
    | { options: BrowserLoginOptions; result: Promise<BrowserLoginResult | undefined> }
    | undefined;

  const covers = (current: BrowserLoginOptions, wanted: BrowserLoginOptions): boolean =>
    Boolean(current.headless) === Boolean(wanted.headless) &&
    Boolean(current.fresh) === Boolean(wanted.fresh) &&
    (wanted.modules ?? ALL_AUVP_MODULES).every((name) =>
      (current.modules ?? ALL_AUVP_MODULES).includes(name),
    );

  return {
    async run(options) {
      while (active) {
        if (covers(active.options, options)) return active.result;
        // Com a janela aberta, a renovação silenciosa não espera o usuário.
        if (options.headless && !active.options.headless) return undefined;
        await active.result.catch(() => undefined);
      }
      const result = runner(options).finally(() => {
        active = undefined;
      });
      active = { options, result };
      return result;
    },
  };
}

const browserLogins = createLoginQueue(runBrowserLoginInternal);

function normalizeCarteiraToken(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  let value = raw.trim();
  // O site às vezes guarda o token como string JSON ("\"eyJ...\"").
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      value = String(JSON.parse(value));
    } catch {
      // mantém o valor original
    }
  }
  value = value.replace(/^Bearer\s+/i, "").trim();
  return value || undefined;
}

function ensureTrailingSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}
