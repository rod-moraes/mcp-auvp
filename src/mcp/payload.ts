/**
 * Mantém as respostas dentro de um tamanho que o agente consegue ler.
 * O Claude Code corta resultados perto de 25 mil tokens; 60 mil caracteres
 * de JSON compacto ficam abaixo disso com folga.
 */
const DEFAULT_MAX_CHARS = 60_000;
const MIN_MAX_CHARS = 2_000;

export function getMaxResponseChars(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.AUVP_MAX_RESPONSE_CHARS);
  return Number.isFinite(value) && value >= MIN_MAX_CHARS
    ? Math.floor(value)
    : DEFAULT_MAX_CHARS;
}

type Holder = Record<string, unknown> | unknown[];

interface Shrinkable {
  holder: Holder;
  key: string | number;
  path: string;
  size: number;
}

/**
 * Serializa sem indentação e, se passar do limite, corta a maior lista (ou o
 * maior texto) repetidas vezes. O JSON continua válido e diz o que foi cortado.
 */
export function serializePayload(
  value: unknown,
  maxChars = getMaxResponseChars(),
): string {
  const text = JSON.stringify(value) ?? "null";
  if (text.length <= maxChars) {
    return text;
  }

  const root: { dados: unknown } = { dados: JSON.parse(text) as unknown };
  const cuts = new Map<string, { total: number; mostrados: number }>();
  const budget = maxChars - 1_000;

  for (let round = 0; round < 60; round += 1) {
    const size = JSON.stringify(root).length;
    if (size <= budget) {
      break;
    }
    const target = findLargest(root, "", undefined);
    if (!target) {
      break;
    }
    const current = (target.holder as Record<string | number, unknown>)[target.key] as
      | unknown[]
      | string;
    // Reduz na proporção do excesso; sempre avança ao menos um item.
    const ratio = Math.max(0.05, 1 - (size - budget) / target.size);
    // Nunca esvazia: com um item só, o corte passa para o texto dentro dele.
    const keep = Math.max(1, Math.min(current.length - 1, Math.floor(current.length * ratio)));
    (target.holder as Record<string | number, unknown>)[target.key] = current.slice(
      0,
      keep,
    );
    const previous = cuts.get(target.path);
    cuts.set(target.path, {
      total: previous?.total ?? current.length,
      mostrados: keep,
    });
  }

  return JSON.stringify({
    aviso:
      "Resposta cortada por tamanho. Use filtros, paginação ou um período menor para ver o restante.",
    cortes: Object.fromEntries(cuts),
    dados: root.dados,
  });
}

/** Maior lista com mais de um item, ou texto longo, preferindo a mais externa. */
function findLargest(
  holder: Holder,
  path: string,
  best: Shrinkable | undefined,
): Shrinkable | undefined {
  let current = best;
  const entries: Array<[string | number, unknown]> = Array.isArray(holder)
    ? holder.map((item, index) => [index, item])
    : Object.entries(holder);

  for (const [key, item] of entries) {
    const itemPath = path ? `${path}.${key}` : String(key);
    const canCut =
      (Array.isArray(item) && item.length > 1) ||
      (typeof item === "string" && item.length > 1_000);
    if (canCut) {
      const size = JSON.stringify(item).length;
      // Uma lista interna só vence a externa se concentrar quase todo o peso.
      if (!current || size > current.size || (itemPath.startsWith(`${current.path}.`) && size > current.size * 0.8)) {
        current = { holder, key, path: itemPath, size };
      }
    }
    if (item && typeof item === "object") {
      current = findLargest(item as Holder, itemPath, current);
    }
  }
  return current;
}
