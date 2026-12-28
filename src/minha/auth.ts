import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { getDefaultAuthDir } from "../auth/storage.js";
import type { AuvpFinancasClient } from "../core/http-client.js";

export const MINHA_ORIGIN = "https://minha.auvp.com.br";
export const MINHA_API_BASE = "https://hub-api.auvp.com.br";
/** Inicia o SSO; com a sessão viva, volta logado sem clique. */
export const MINHA_SIGNIN_URL = `${MINHA_ORIGIN}/`;
export const MINHA_SESSION_COOKIE = "hub_session";

export function getMinhaCookieFilePath(env: NodeJS.ProcessEnv = process.env): string {
  const customPath = env.AUVP_MINHA_COOKIE_FILE?.trim();
  return customPath ? resolve(customPath) : join(getDefaultAuthDir(), "minha-cookie");
}

export function loadPersistedMinhaCookie(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const path = getMinhaCookieFilePath(env);
  if (!existsSync(path)) return undefined;
  return readFileSync(path, "utf8").trim() || undefined;
}

/** Guarda só o cookie de sessão do hub, não os demais cookies da AUVP. */
export function persistMinhaCookie(
  value: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const path = getMinhaCookieFilePath(env);
  mkdirSync(join(path, ".."), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${MINHA_SESSION_COOKIE}=${value}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // Sistemas de arquivos sem permissões POSIX.
  }
  return path;
}

export function syncMinhaCookieFromDisk(
  client: Pick<AuvpFinancasClient, "setMinhaCookieHeader">,
  env: NodeJS.ProcessEnv = process.env,
): void {
  client.setMinhaCookieHeader(loadPersistedMinhaCookie(env));
}
