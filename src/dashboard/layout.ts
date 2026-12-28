import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { getDefaultAuthDir } from "../auth/storage.js";

/** Escolha de um widget: código do ativo, tipo de ranking ou termo buscado. */
export const PICK = /^[\p{L}\p{N} .:&/_-]{1,60}$/u;

const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const widget = z
  .object({
    id,
    type: id,
    /** Coluna onde começa e quantas ocupa, numa grade de 12. */
    x: z.number().int().min(1).max(12),
    w: z.number().int().min(3).max(12),
    /** Ordem no celular, onde há uma coluna só. */
    m: z.number().int().min(0).max(999).optional(),
    pick: z.string().regex(PICK).optional(),
    /** Gráfico montado pela pessoa: de onde vem o dado, como se desenha e as escolhas. */
    chart: z
      .object({
        data: id,
        type: id,
        options: z.record(id, z.string().regex(PICK)).refine((options) => Object.keys(options).length <= 6),
        title: z.string().trim().min(1).max(60).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(({ x, w }) => x + w <= 13);
const tab = z
  .object({ id, name: z.string().trim().min(1).max(30), icon: id.optional(), widgets: z.array(widget).max(40) })
  .strict();
const unique = (items: Array<{ id: string }>) => new Set(items.map((item) => item.id)).size === items.length;

/** Sem abas salvas, vale o modelo do painel, que pode melhorar com o tempo. */
const tabs = z
  .array(tab)
  .min(1)
  .max(12)
  .refine(unique)
  .refine((items) => unique(items.flatMap((item) => item.widgets)));
const prefs = z
  .object({
    theme: z.enum(["light dark", "light", "dark"]).optional(),
    hidden: z.boolean().optional(),
    shortcuts: z.boolean().optional(),
    etfAsStock: z.boolean().optional(),
    visits: z.record(z.string().url().max(200), z.number().int().min(1)).optional(),
  })
  .strict();
const savedSchema = z
  .object({
    tabs: tabs.optional(),
    /** As abas de antes de voltar ao modelo, para dar para recuperar. */
    previous: tabs.optional(),
    /** Muda a cada gravação das abas; quem grava escolhe a próxima. */
    revision: id.optional(),
    prefs: prefs.optional(),
  })
  .strict();
/**
 * Só o que veio muda, e `tabs: null` volta ao modelo. `base` é a revisão que a
 * página conhecia e `revision`, a que ela cria.
 */
const changeSchema = z
  .object({ tabs: tabs.nullable().optional(), base: id.optional(), revision: id.optional(), prefs: prefs.optional() })
  .strict()
  .refine((change) => change.tabs === undefined || change.revision !== undefined);

export type SavedLayout = z.infer<typeof savedSchema>;
/** `stale`: as abas mudaram em outra janela, e gravar por cima apagaria o que foi feito lá. */
export type WriteResult = "ok" | "invalid" | "stale";

export interface LayoutStore {
  read(): Promise<SavedLayout>;
  write(change: unknown): Promise<WriteResult>;
}

function store(load: () => Promise<SavedLayout>, save: (next: SavedLayout) => Promise<void>): LayoutStore {
  let busy: Promise<unknown> = Promise.resolve();
  /** Uma leitura ou escrita por vez: duas janelas salvando juntas não se atropelam. */
  const queued = <T>(task: () => Promise<T>): Promise<T> => {
    const result = busy.then(task);
    busy = result.catch(() => undefined);
    return result;
  };
  return {
    read: () => queued(load),
    write: async (value) => {
      const parsed = changeSchema.safeParse(value);
      if (!parsed.success) return "invalid";
      const change = parsed.data;
      return queued(async () => {
        const current = await load();
        if (change.tabs !== undefined && change.base !== current.revision) return "stale";
        const next: SavedLayout = { ...current };
        if (change.tabs !== undefined) next.revision = change.revision;
        if (change.prefs) next.prefs = change.prefs;
        if (change.tabs) {
          next.tabs = change.tabs;
          delete next.previous;
        } else if (change.tabs === null && current.tabs) {
          next.previous = current.tabs;
          delete next.tabs;
        }
        await save(next);
        return "ok";
      });
    },
  };
}

export function memoryLayout(saved: SavedLayout = {}): LayoutStore {
  return store(async () => saved, async (next) => { saved = next; });
}

export function layoutPath(env: NodeJS.ProcessEnv = process.env): string {
  const path = env.AUVP_DASHBOARD_LAYOUT_FILE?.trim();
  return path ? resolve(path) : join(getDefaultAuthDir(), "dashboard.json");
}

/** Abas, widgets e preferências num arquivo: a porta do painel muda, e o navegador esqueceria. */
export function fileLayout(path = layoutPath()): LayoutStore {
  let broken = false;
  return store(
    async () => {
      broken = false;
      const text = await readFile(path, "utf8").catch(() => undefined);
      if (text === undefined) return {};
      try {
        return savedSchema.parse(JSON.parse(text));
      } catch {
        broken = true;
        return {};
      }
    },
    async (next) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      // Editado à mão e com erro: guarda uma cópia antes de escrever por cima.
      if (broken) await copyFile(path, `${path}.antigo`);
      const temporary = `${path}.${process.pid}.tmp`;
      await writeFile(temporary, `${JSON.stringify(next, undefined, 2)}\n`, { mode: 0o600 });
      await rename(temporary, path);
    },
  );
}
