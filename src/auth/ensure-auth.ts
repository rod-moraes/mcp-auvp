import { syncAnaliticaCookieFromDisk } from "../analitica/cookies.js";
import { syncCarteiraTokenFromDisk } from "../carteira/auth.js";
import {
  isComunidadeGuestHtml,
  syncComunidadeCookieFromDisk,
} from "../comunidade/cookies.js";
import { AuvpApiError } from "../core/errors.js";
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
  modules: Partial<Record<AuvpModule, "ok" | "login_required">>;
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

async function isModuleAuthenticated(
  client: AuvpFinancasClient,
  moduleName: AuvpModule,
): Promise<boolean> {
  if (!hasAuthMaterial(client, moduleName)) return false;
  try {
    switch (moduleName) {
      case "financas":
        await client.get("/accounts/list");
        return true;
      case "analitica":
        // `/api/session` responde 200 mesmo sem login.
        await client.getAnalitica("/api/auth/me");
        return true;
      case "comunidade":
        return !isComunidadeGuestHtml(await client.getComunidadeText("/"));
      case "carteira":
        await client.getCarteira("/auth/me");
        return true;
      case "minha":
        await client.getMinha("/api/auth/me");
        return true;
      case "dicionario":
        return true;
    }
  } catch (error) {
    if (error instanceof AuvpApiError && [401, 403].includes(error.status ?? 0)) {
      return false;
    }
    throw error;
  }
}

/** Módulos cuja sessão salva não funciona mais. */
export async function findUnauthenticatedModules(
  client: AuvpFinancasClient,
  modules: readonly AuvpModule[],
): Promise<AuvpModule[]> {
  const checks = await Promise.all(
    modules.map(async (name) => ({ name, ok: await isModuleAuthenticated(client, name) })),
  );
  return checks.filter((check) => !check.ok).map((check) => check.name);
}

export async function ensureAuth(
  client: AuvpFinancasClient,
  options: EnsureAuthOptions = {},
): Promise<EnsureAuthResult> {
  const { fresh = false, forceBrowser = false, interactive = true } = options;
  const modules = options.modules ?? ALL_AUVP_MODULES;
  const result = (
    pending: readonly AuvpModule[],
    status: EnsureAuthResult["status"],
    method: EnsureAuthResult["method"],
    message: string,
  ): EnsureAuthResult => ({
    status,
    method,
    message,
    modules: Object.fromEntries(
      modules.map((name) => [name, pending.includes(name) ? "login_required" : "ok"]),
    ),
  });

  applyPersistedAuthToClient(client);
  let pending: readonly AuvpModule[] =
    forceBrowser || fresh ? modules : await findUnauthenticatedModules(client, modules);
  if (pending.length === 0) {
    return result([], "authenticated", "existing_token", "As sessões salvas continuam válidas.");
  }

  if (!fresh) {
    const silent = await runBrowserLogin({
      headless: true,
      waitTimeoutMs: SILENT_TIMEOUT_MS,
      modules: pending,
    });
    if (silent) {
      applyPersistedAuthToClient(client);
      pending = await findUnauthenticatedModules(client, modules);
      if (pending.length === 0) {
        silentBlockedUntil = 0;
        return result([], "authenticated", "silent_browser", "Sessões renovadas em segundo plano.");
      }
    }
  }

  if (!interactive) {
    return result(
      pending,
      "login_required",
      "none",
      `Falta login em: ${pending.join(", ")}. Chame auvp_ensure_auth para abrir o navegador.`,
    );
  }

  const lock = await acquireAuthLoginLock();
  applyPersistedAuthToClient(client);
  if (!lock || (!forceBrowser && !fresh)) {
    pending = await findUnauthenticatedModules(client, modules);
    if (pending.length === 0) {
      lock?.release();
      return result([], "authenticated", "existing_token", "Outra janela concluiu o login.");
    }
  }
  if (!lock) {
    return result(
      pending,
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
        pending,
        "login_required",
        "interactive_browser",
        "Login pendente na janela aberta. Conclua o acesso e chame auvp_ensure_auth de novo.",
      );
    }

    silentBlockedUntil = 0;
    applyPersistedAuthToClient(client);
    pending = await findUnauthenticatedModules(client, modules);
    return pending.length === 0
      ? result([], "authenticated", "interactive_browser", "Login concluído.")
      : result(
          pending,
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
    if ((await findUnauthenticatedModules(client, modules)).length === 0) {
      return true;
    }
  }
  silentBlockedUntil = Date.now() + SILENT_COOLDOWN_MS;
  return false;
}
