import { syncAnaliticaCookieFromDisk } from "../analitica/cookies.js";
import { syncCarteiraTokenFromDisk } from "../carteira/auth.js";
import {
  isComunidadeGuestHtml,
  syncComunidadeCookieFromDisk,
} from "../comunidade/cookies.js";
import { AuvpApiError, isBlockedBySite } from "../core/errors.js";
import type { AuvpFinancasClient } from "../core/http-client.js";
import { ALL_AUVP_MODULES, type AuvpModule } from "../mcp/modules.js";
import { syncMinhaCookieFromDisk } from "../minha/auth.js";
import { runBrowserLogin } from "./browser-login.js";
import { acquireAuthLoginLock } from "./login-lock.js";
import {
  isBearerTokenExpired,
  loadPersistedBearerToken,
  syncBearerTokenFromDisk,
} from "./storage.js";

const SILENT_TIMEOUT_MS = 15_000;
/** Depois de uma renovação que falhou, não abre outro navegador a cada 401. */
const SILENT_COOLDOWN_MS = 5 * 60_000;
let silentBlockedUntil = 0;

/** `unavailable`: o site falhou, e um login novo não resolveria. */
export type ModuleState = "ok" | "login_required" | "unavailable";

export interface EnsureAuthOptions {
  fresh?: boolean;
  forceBrowser?: boolean;
  interactive?: boolean;
  modules?: readonly AuvpModule[];
}

export interface EnsureAuthResult {
  status: "authenticated" | "login_required" | "failed";
  method: "existing_token" | "silent_browser" | "interactive_browser" | "none";
  message: string;
  /** Situação de cada módulo selecionado: um pode falhar sem derrubar os outros. */
  modules: Partial<Record<AuvpModule, ModuleState>>;
}

export function applyPersistedAuthToClient(client: AuvpFinancasClient): void {
  syncBearerTokenFromDisk(client);
  syncAnaliticaCookieFromDisk(client);
  syncComunidadeCookieFromDisk(client);
  syncCarteiraTokenFromDisk(client);
  syncMinhaCookieFromDisk(client);
}

function hasAuthMaterial(client: AuvpFinancasClient, moduleName: AuvpModule): boolean {
  const status = client.getAuthStatus();
  switch (moduleName) {
    case "financas": {
      if (status.hasFinancasApiKey) return true;
      const token = loadPersistedBearerToken();
      return status.hasBearerToken && (!token || isBearerTokenExpired(token) !== true);
    }
    case "analitica":
      return status.hasAnaliticaCookie;
    case "comunidade":
      return status.hasComunidadeCookie;
    case "carteira":
      return status.hasCarteiraToken;
    case "minha":
      return status.hasMinhaCookie;
    case "dicionario":
      return true;
  }
}

async function checkModule(
  client: AuvpFinancasClient,
  moduleName: AuvpModule,
): Promise<ModuleState> {
  if (!hasAuthMaterial(client, moduleName)) return "login_required";
  try {
    switch (moduleName) {
      case "financas":
        await client.get("/accounts/list");
        return "ok";
      case "analitica":
        // `/api/session` responde 200 mesmo sem login.
        await client.getAnalitica("/api/auth/me");
        return "ok";
      case "comunidade":
        return isComunidadeGuestHtml(await client.getComunidadeText("/"))
          ? "login_required"
          : "ok";
      case "carteira":
        await client.getCarteira("/auth/me");
        return "ok";
      case "minha":
        await client.getMinha("/api/auth/me");
        return "ok";
      case "dicionario":
        return "ok";
    }
  } catch (error) {
    if (isBlockedBySite(error)) return "unavailable";
    return error instanceof AuvpApiError && [401, 403].includes(error.status ?? 0)
      ? "login_required"
      : "unavailable";
  }
}

type ModuleStates = Partial<Record<AuvpModule, ModuleState>>;

export async function checkModules(
  client: AuvpFinancasClient,
  modules: readonly AuvpModule[],
): Promise<ModuleStates> {
  const entries = await Promise.all(
    modules.map(async (name) => [name, await checkModule(client, name)] as const),
  );
  return Object.fromEntries(entries);
}

const needingLogin = (states: ModuleStates): AuvpModule[] =>
  ALL_AUVP_MODULES.filter((name) => states[name] === "login_required");

export async function ensureAuth(
  client: AuvpFinancasClient,
  options: EnsureAuthOptions = {},
): Promise<EnsureAuthResult> {
  const { fresh = false, forceBrowser = false, interactive = true } = options;
  const modules = options.modules ?? ALL_AUVP_MODULES;
  let states: ModuleStates = {};
  const check = async (): Promise<AuvpModule[]> => {
    states = await checkModules(client, modules);
    return needingLogin(states);
  };
  const result = (
    status: EnsureAuthResult["status"],
    method: EnsureAuthResult["method"],
    message: string,
  ): EnsureAuthResult => {
    const down = modules.filter((name) => states[name] === "unavailable");
    return {
      status,
      method,
      message: down.length > 0 ? `${message} Fora do ar agora: ${down.join(", ")}.` : message,
      modules: states,
    };
  };

  applyPersistedAuthToClient(client);
  const current = await check();
  let pending: readonly AuvpModule[] = forceBrowser || fresh ? modules : current;
  if (pending.length === 0) {
    return result("authenticated", "existing_token", "As sessões salvas continuam válidas.");
  }

  if (!fresh) {
    const silent = await runBrowserLogin({
      headless: true,
      waitTimeoutMs: SILENT_TIMEOUT_MS,
      modules: pending,
    });
    if (silent) {
      applyPersistedAuthToClient(client);
      pending = await check();
      if (pending.length === 0) {
        silentBlockedUntil = 0;
        return result("authenticated", "silent_browser", "Sessões renovadas em segundo plano.");
      }
    }
  }

  if (!interactive) {
    return result(
      "login_required",
      "none",
      `Falta login em: ${pending.join(", ")}. Chame auvp_ensure_auth para abrir o navegador.`,
    );
  }

  const lock = await acquireAuthLoginLock();
  applyPersistedAuthToClient(client);
  if (!lock || (!forceBrowser && !fresh)) {
    pending = await check();
    if (pending.length === 0) {
      lock?.release();
      return result("authenticated", "existing_token", "Outra janela concluiu o login.");
    }
  }
  if (!lock) {
    return result(
      "login_required",
      "none",
      "Outra janela está fazendo o login. Tente de novo quando ela concluir.",
    );
  }

  try {
    const login = await runBrowserLogin({
      fresh,
      headless: false,
      waitTimeoutMs: 10 * 60_000,
      modules: pending,
    });
    if (!login) {
      return result(
        "login_required",
        "interactive_browser",
        "Login pendente na janela aberta. Conclua o acesso e chame auvp_ensure_auth de novo.",
      );
    }

    silentBlockedUntil = 0;
    applyPersistedAuthToClient(client);
    pending = await check();
    return pending.length === 0
      ? result("authenticated", "interactive_browser", "Login concluído.")
      : result(
          "failed",
          "interactive_browser",
          `O login foi feito, mas estes módulos ainda recusam a sessão: ${pending.join(", ")}. Os demais funcionam. Tente fresh=true se continuar.`,
        );
  } finally {
    lock.release();
  }
}

export function shouldAutoLoginOnStart(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.AUVP_FINANCAS_AUTO_LOGIN_ON_START?.trim().toLowerCase();
  return !value || !["0", "false", "no"].includes(value);
}

export function shouldForceLoginOnStart(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.AUVP_FINANCAS_FORCE_LOGIN_ON_START?.trim().toLowerCase();
  return Boolean(value && !["0", "false", "no"].includes(value));
}

/** Ao iniciar, só renova em segundo plano: abrir janela exige pedido explícito. */
export function getBootstrapAuthOptions(
  env: NodeJS.ProcessEnv = process.env,
  modules: readonly AuvpModule[] = ALL_AUVP_MODULES,
): EnsureAuthOptions {
  const force = shouldForceLoginOnStart(env);
  return { interactive: force, forceBrowser: force, modules };
}

export async function bootstrapAuthOnStartup(
  client: AuvpFinancasClient,
  env: NodeJS.ProcessEnv = process.env,
  modules: readonly AuvpModule[] = ALL_AUVP_MODULES,
): Promise<EnsureAuthResult | undefined> {
  if (!shouldAutoLoginOnStart(env)) return undefined;
  const authResult = await ensureAuth(client, getBootstrapAuthOptions(env, modules));
  console.error(`[mcp-auvp] Login ${authResult.status} (${authResult.method}): ${authResult.message}`);
  return authResult;
}

export async function trySilentAuthRefresh(
  client: AuvpFinancasClient,
  modules: readonly AuvpModule[] = ALL_AUVP_MODULES,
): Promise<boolean> {
  if (Date.now() < silentBlockedUntil) return false;
  const login = await runBrowserLogin({
    headless: true,
    waitTimeoutMs: SILENT_TIMEOUT_MS,
    modules,
  });
  if (login) {
    applyPersistedAuthToClient(client);
    if (needingLogin(await checkModules(client, modules)).length === 0) {
      return true;
    }
  }
  silentBlockedUntil = Date.now() + SILENT_COOLDOWN_MS;
  return false;
}
