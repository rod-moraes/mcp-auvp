export class AuvpConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuvpConfigError";
  }
}

export class AuvpApiError extends Error {
  readonly status?: number;
  readonly url?: string;
  readonly responseBody?: string;

  constructor(
    message: string,
    options: {
      status?: number;
      url?: string;
      responseBody?: string;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AuvpApiError";
    this.status = options.status;
    this.url = options.url;
    this.responseBody = options.responseBody;
  }
}

/** Bloqueio temporário da proteção do site, que responde 403 em HTML; as APIs usam JSON. */
export function isBlockedBySite(error: unknown): boolean {
  return (
    error instanceof AuvpApiError &&
    (error.status === 403 || error.status === 429) &&
    /cloudflare|<title>\s*403 Forbidden/i.test(error.responseBody ?? "")
  );
}
