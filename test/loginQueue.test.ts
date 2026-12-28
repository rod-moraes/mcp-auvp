import { describe, expect, it, vi } from "vitest";
import { createLoginQueue, type BrowserLoginOptions } from "../src/auth/browser-login.js";

function setup() {
  const finish: Array<() => void> = [];
  const runner = vi.fn(
    (_options: BrowserLoginOptions) =>
      new Promise<undefined>((resolve) => finish.push(() => resolve(undefined))),
  );
  return { finish, runner, queue: createLoginQueue(runner) };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("fila de login", () => {
  it("aproveita a tentativa que já cobre o pedido", async () => {
    const { finish, runner, queue } = setup();
    const all = [
      queue.run({ headless: true, modules: ["analitica", "carteira"] }),
      queue.run({ headless: true, modules: ["carteira"] }),
    ];
    finish[0]!();
    await Promise.all(all);
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it.each<[string, BrowserLoginOptions]>([
    ["outro módulo", { headless: true, modules: ["carteira"] }],
    ["troca de conta", { headless: false, fresh: true, modules: ["analitica"] }],
  ])("espera a tentativa atual e roda a nova: %s", async (_name, wanted) => {
    const { finish, runner, queue } = setup();
    const first = queue.run({ headless: true, modules: ["analitica"] });
    const second = queue.run(wanted);
    await tick();
    expect(runner).toHaveBeenCalledTimes(1);
    finish[0]!();
    await first;
    await tick();
    expect(runner).toHaveBeenLastCalledWith(wanted);
    finish[1]!();
    await second;
  });

  it("não prende a renovação silenciosa enquanto a janela espera o usuário", async () => {
    const { finish, runner, queue } = setup();
    const window = queue.run({ headless: false });
    expect(await queue.run({ headless: true, modules: ["carteira"] })).toBeUndefined();
    expect(runner).toHaveBeenCalledTimes(1);
    finish[0]!();
    await window;
  });
});
