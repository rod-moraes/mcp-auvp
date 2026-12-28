import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/auth/browser-login.js", () => ({ runBrowserLogin: vi.fn() }));
import { runBrowserLogin } from "../src/auth/browser-login.js";
import { ensureAuth, findUnauthenticatedModules, trySilentAuthRefresh } from "../src/auth/ensure-auth.js";
import { fakeApi } from "./helpers/fake-api.js";

const login = vi.mocked(runBrowserLogin);
let dir: string;

function jwt(expiresIn: number): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part({ exp: Math.floor(Date.now() / 1_000) + expiresIn })}.x`;
}
const saveToken = (expiresIn: number) => writeFileSync(join(dir, "access-token"), jwt(expiresIn));
const loggedIn = { token: "t", tokenFile: "", profileDir: "", method: "silent_browser", captured: {} } as const;

beforeEach(() => {
  login.mockReset();
  dir = mkdtempSync(join(tmpdir(), "auvp-auth-"));
  vi.stubEnv("AUVP_FINANCAS_ACCESS_TOKEN_FILE", join(dir, "access-token"));
  vi.stubEnv("AUVP_ANALITICA_COOKIE_FILE", join(dir, "analitica"));
  vi.stubEnv("AUVP_COMUNIDADE_COOKIE_FILE", join(dir, "comunidade"));
  vi.stubEnv("AUVP_AUTH_LOGIN_LOCK_FILE", join(dir, "lock"));
  return () => vi.unstubAllEnvs();
});

describe("ensureAuth", () => {
  it("reaproveita a sessão válida sem abrir navegador", async () => {
    saveToken(3_600);
    const api = fakeApi({ "GET /accounts/list": [] });
    const result = await ensureAuth(api.client, { modules: ["financas"] });
    expect(result).toMatchObject({ status: "authenticated", method: "existing_token", modules: { financas: "ok" } });
    expect(login).not.toHaveBeenCalled();
  });

  it("renova só o módulo que perdeu a sessão", async () => {
    saveToken(3_600);
    const api = fakeApi({ "GET /accounts/list": [] });
    login.mockResolvedValue(undefined);
    const result = await ensureAuth(api.client, { interactive: false, modules: ["financas", "analitica"] });
    expect(login).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ headless: true, modules: ["analitica"] }));
    expect(result).toMatchObject({ status: "login_required", modules: { financas: "ok", analitica: "login_required" } });
  });

  it("abre a janela só depois que a renovação em segundo plano falha", async () => {
    login.mockResolvedValueOnce(undefined).mockImplementationOnce(async () => {
      saveToken(3_600);
      return { ...loggedIn, method: "interactive_browser" };
    });
    const api = fakeApi({ "GET /accounts/list": [] });
    const result = await ensureAuth(api.client, { modules: ["financas"] });
    expect(login.mock.calls.map(([options]) => options?.headless)).toEqual([true, false]);
    expect(result).toMatchObject({ status: "authenticated", method: "interactive_browser" });
  });

  it("não aceita sessão de visitante na Comunidade nem /api/session na Analítica", async () => {
    writeFileSync(join(dir, "analitica"), "kc-id-token=x");
    writeFileSync(join(dir, "comunidade"), "ips4_member_id=1; ips4_login_key=x");
    const api = fakeApi({ "GET /": "<script>memberID: 0,</script>", "GET /api/session": { id: "s" }, "GET /api/auth/me": new Response("{}", { status: 401 }) });
    login.mockResolvedValue(undefined);
    const result = await ensureAuth(api.client, { interactive: false, modules: ["analitica", "comunidade"] });
    expect(result.modules).toEqual({ analitica: "login_required", comunidade: "login_required" });
  });

  it("com chave de API, Finanças não depende do navegador", async () => {
    const api = fakeApi({ "GET /accounts/list": [] }, { financasApiKey: "auvp_x" });
    expect(await findUnauthenticatedModules(api.client, ["financas"])).toEqual([]);
  });

  it("espera antes de tentar de novo uma renovação que falhou", async () => {
    login.mockResolvedValue(undefined);
    const api = fakeApi({});
    expect(await trySilentAuthRefresh(api.client, ["financas"])).toBe(false);
    expect(await trySilentAuthRefresh(api.client, ["financas"])).toBe(false);
    expect(login).toHaveBeenCalledTimes(1);
  });
});
