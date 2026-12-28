export type QueryPrimitive = string | number | boolean;
export type QueryValue =
  | QueryPrimitive
  | readonly QueryPrimitive[]
  | RepeatedQueryValue
  | null
  | undefined;

/** Lista enviada como `chave=a&chave=b`; arrays comuns viram `chave=a,b`. */
export interface RepeatedQueryValue {
  repeat: readonly QueryPrimitive[];
}

export function repeated(
  values: readonly QueryPrimitive[] | undefined,
): RepeatedQueryValue | undefined {
  return values && values.length > 0 ? { repeat: values } : undefined;
}

export type QueryParams = Record<string, QueryValue>;

export function buildQueryString(params: QueryParams = {}): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") {
      continue;
    }

    if (Array.isArray(value)) {
      const normalized = value
        .filter((item) => item !== "")
        .map((item) => String(item));

      if (normalized.length > 0) {
        searchParams.set(key, normalized.join(","));
      }

      continue;
    }

    if (typeof value === "object") {
      for (const item of (value as RepeatedQueryValue).repeat) {
        searchParams.append(key, String(item));
      }
      continue;
    }

    searchParams.set(key, String(value));
  }

  return searchParams.toString();
}

export function appendQueryParams(url: URL, params: QueryParams = {}): void {
  const queryString = buildQueryString(params);

  if (queryString.length === 0) {
    return;
  }

  const queryParams = new URLSearchParams(queryString);
  for (const key of new Set(queryParams.keys())) {
    url.searchParams.delete(key);
    for (const value of queryParams.getAll(key)) {
      url.searchParams.append(key, value);
    }
  }
}
