type Row = Record<string, unknown>;

export function row(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};
}

export function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter((item) => item != null).map(row) : [];
}

/** Cor do campo `rating` -> nome do Selo de Viabilidade no site. */
const VIABILITY_SEALS: Record<string, string> = {
  blue: "Azulim",
  green: "Viável",
  yellow: "Requer atenção",
  red: "Bomba",
  your_criteria: "A seu critério",
};

export function viabilitySeal(rating: unknown): string {
  return typeof rating === "string" && VIABILITY_SEALS[rating]
    ? VIABILITY_SEALS[rating]
    : "Sem dados ou sem login";
}

/**
 * O `change_percent` da AUVP é (abertura - fechamento) / abertura, com o sinal trocado.
 * Aqui a variação é sobre o fechamento anterior da lista, então o primeiro fica sem ela.
 */
export function projectQuotes(value: unknown): Row[] {
  const quotes = rows(value).map((quote) => ({
    date: day(quote.date),
    close: Number(quote.close ?? quote.value),
  }));
  return quotes.map((quote, index) => {
    const before = quotes[index - 1]?.close;
    return {
      ...quote,
      changePercent: before ? Math.round((quote.close / before - 1) * 10_000) / 100 : undefined,
    };
  });
}

export function projectAsset(value: unknown): Row {
  const asset = row(value);
  const quote = row(asset.quote);
  return {
    code: asset.code,
    name: asset.name,
    type: asset.type,
    country: asset.country,
    price: quote.quote,
    seal: viabilitySeal(quote.rating),
    indicators: Object.fromEntries(rows(quote.kpis).map((kpi) => [kpi.key, kpi.value])),
  };
}

export function projectSearchItem(value: unknown): Row {
  const item = row(value);
  return {
    code: item.code,
    name: item.name,
    type: item.internalType ?? item.resourceType,
    country: item.countryId,
    sector: item.sectorName,
    price: row(item.quote).value,
    seal: viabilitySeal(item.rating),
    href: item.href,
  };
}

export function projectDividend(value: unknown): Row {
  const item = row(value);
  return {
    type: item.label ?? item.type,
    exDate: day(item.last_date_prior),
    paymentDate: day(item.payment_date),
    value: item.value,
    adjustedValue: item.adjusted_value,
    provisioned: item.is_provisioned,
  };
}

/** A lista vem com itens nulos e sem ordem útil. */
export function projectShareHolders(value: unknown): Row[] {
  const total = (holder: Row): number =>
    Number(
      rows(holder.positions).find((position) => position.type === "TOTAL")?.participation ?? 0,
    );
  return rows(value).sort((left, right) => total(right) - total(left));
}

/** A simulação traz uma linha por pregão; guarda a última de cada mês. */
export function projectRentability(value: unknown): Row {
  const { evolution, rentability, action_history: history, ...summary } = row(value);
  return {
    ...summary,
    monthly: lastOfEachMonth(rows(rentability)).map((entry) => ({
      ...entry,
      date: day(entry.date),
    })),
    balanceByMonth: lastOfEachMonth(rows(evolution)).map((entry) => ({
      date: day(entry.date),
      balance: entry.balance,
    })),
    events: rows(history).length,
  };
}

export function lastOfEachMonth(entries: Row[]): Row[] {
  const byMonth = new Map<string, Row>();
  for (const entry of entries) {
    byMonth.set(String(entry.date).slice(0, 7), entry);
  }
  return [...byMonth.values()];
}

export function projectNews(value: unknown): Row {
  const item = row(value);
  return {
    title: item.title,
    subtitle: item.subtitle,
    publishedAt: item.publishedAt,
    category: row(item.category).name,
    url: `https://analitica.auvp.com.br/noticias/${String(item.slug)}`,
  };
}

export function projectVideo(value: unknown): Row {
  const item = row(value);
  const description = typeof item.description === "string" ? item.description : "";
  return {
    title: item.title,
    assets: item.assets,
    createdAt: item.createdAt,
    durationSeconds: item.duration,
    description: description.length > 300 ? `${description.slice(0, 300)}…` : description,
    videoId: item.externalVideoId,
  };
}

export function projectDocument(value: unknown): Row {
  const item = row(value);
  return {
    title: item.title,
    description: item.description,
    deliveredAt: day(item.delivery_date),
    url: item.url_view,
  };
}

/** Resumos de resultados têm texto longo: índice para todos, texto só do pedido. */
export function projectSummaries(value: unknown, position: number): Row {
  const items = rows(row(value).items);
  return {
    available: items.map((item, index) => ({
      position: index,
      label: item.label,
      deliveredAt: day(item.deliveryDate),
    })),
    summary: items[position]
      ? {
          label: items[position].label,
          deliveredAt: day(items[position].deliveryDate),
          text: items[position].fullContent ?? items[position].previewContent,
          url: items[position].urlView,
        }
      : null,
  };
}

function day(value: unknown): unknown {
  return typeof value === "string" ? value.slice(0, 10) : value;
}
