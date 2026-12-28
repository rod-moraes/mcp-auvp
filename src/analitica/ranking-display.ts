import type {
  AnaliticaRankingItem,
  AnaliticaRankingPayload,
} from "./ranking.js";

const RANKING_METRIC_LABELS: Record<string, string> = {
  upside_graham: "Upside Graham",
  upside_bazin: "Upside Bazin",
  dividend_yield: "Dividend yield",
  valor_mercado: "Valor de mercado",
  receita_liquida: "Receita líquida",
  lucro_liquido: "Lucro líquido",
  caixa: "Disponibilidades",
  roe: "ROE",
  margem_liquida: "Margem líquida",
  p_l: "P/L",
  cagr_receita_5_anos: "CAGR receita (5A)",
  cagr_lucro_liquido_5_anos: "CAGR Lucro Lq. (5A)",
  altas_30_dias: "Variação (30 dias)",
  altas_12_meses: "Variação (12 meses)",
  roic: "ROIC",
  sem_prejuizo: "Valor de mercado",
  divida_liquida_ebitda: "Dív. líq./EBITDA",
  earning_yield: "Earning yield",
};

export interface AnaliticaRankingTableRow {
  position: number;
  code: string;
  name: string | null;
  sector: string | null;
  price: string | null;
  value: number | null;
  p_l: number | null;
  p_vp: number | null;
  valor_mercado: number | null;
  roe: number | null;
  roa: number | null;
  media_hist_setor: number | null;
  media_atual_setor: number | null;
}

export interface AnaliticaRankingTableResponse {
  ranking: { key: string; name: string; description: string | null };
  pagination: AnaliticaRankingPayload["pagination"];
  data: AnaliticaRankingTableRow[];
}

interface IndicatorEntry {
  value?: number | null;
}

function indicatorValue(
  indicators: Record<string, unknown> | undefined,
  key: string,
): number | null {
  const entry = indicators?.[key];
  if (!entry || typeof entry !== "object") {
    return null;
  }

  const value = (entry as IndicatorEntry).value;
  return typeof value === "number" ? value : null;
}

function sectorAverage(
  sectorAverageValues: Record<string, unknown> | undefined,
  key: "10_years" | "12_months",
): number | null {
  const value = sectorAverageValues?.[key];
  return typeof value === "number" ? value : null;
}

function rankingMetricLabel(
  metricKey: string,
  rankingName?: string,
): string {
  return RANKING_METRIC_LABELS[metricKey] ?? rankingName ?? metricKey;
}

export function formatAnaliticaRankingResponse(
  payload: AnaliticaRankingPayload,
): AnaliticaRankingTableResponse {
  const key = payload.associated_key ?? payload.key ?? "value";
  const offset = (payload.pagination.page - 1) * payload.pagination.limit;

  return {
    ranking: {
      key,
      name: rankingMetricLabel(key, payload.name),
      description: payload.description ?? null,
    },
    pagination: payload.pagination,
    data: payload.data.map((item: AnaliticaRankingItem, index) => ({
      position: offset + index + 1,
      code: item.code,
      name: item.name ?? null,
      sector: item.sector ?? null,
      price: item.quote ?? null,
      value: typeof item.value === "number" ? item.value : null,
      p_l: indicatorValue(item.indicators, "p_l"),
      p_vp: indicatorValue(item.indicators, "p_vp"),
      valor_mercado: indicatorValue(item.indicators, "valor_mercado"),
      roe: indicatorValue(item.indicators, "roe"),
      roa: indicatorValue(item.indicators, "roa"),
      media_hist_setor: sectorAverage(item.sector_average, "10_years"),
      media_atual_setor: sectorAverage(item.sector_average, "12_months"),
    })),
  };
}
