import type { KeywordImportItem } from '@asf/contracts';

export class CsvImportError extends Error {
  readonly row: number;
  constructor(row: number, message: string) {
    super(`CSV row ${row}: ${message}`);
    this.name = 'CsvImportError';
    this.row = row;
  }
}

/** RFC 4180-style parser (quoted fields, escaped quotes, embedded newlines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

const HEADER_ALIASES: Record<string, string> = {
  keyword: 'keyword',
  keywords: 'keyword',
  locale: 'locale',
  language: 'locale',
  country: 'country',
  country_code: 'country',
  geo: 'country',
  intent: 'intent',
  search_intent: 'intent',
  volume: 'volume',
  search_volume: 'volume',
  monthly_searches: 'volume',
  cpc: 'cpc',
  difficulty: 'difficulty',
  kd: 'difficulty',
  keyword_difficulty: 'difficulty',
  provider: 'provider',
  provider_record_id: 'provider_record_id',
  record_id: 'provider_record_id',
  metrics_as_of: 'metrics_as_of',
  confidence: 'confidence',
  business_model: 'business_model',
  differentiation_notes: 'differentiation_notes',
  window_start: 'window_start',
  start_date: 'window_start',
  window_expire_at: 'window_expire_at',
  expire_date: 'window_expire_at',
  seasonality: 'seasonality',
  event_name: 'event_name',
  keyword_cluster: 'keyword_cluster',
  originality_notes: 'originality_notes',
};

function toNumberOrNull(raw: string, row: number, column: string): number | null {
  const t = raw.trim();
  if (t === '' || t.toLowerCase() === 'null' || t.toLowerCase() === 'n/a') return null;
  const n = Number(t.replace(/[$,%\s]/g, ''));
  if (!Number.isFinite(n)) throw new CsvImportError(row, `column ${column} is not numeric: "${raw}"`);
  return n;
}

export interface CsvImportDefaults {
  locale: string;
  country: string;
}

/**
 * Parses the keyword CSV into KeywordImportItem objects. Column aliases are
 * normalized; numbers are strictly validated (invalid numbers fail loudly with
 * the row number instead of being silently coerced to 0).
 */
export function parseKeywordCsv(text: string, defaults: CsvImportDefaults): KeywordImportItem[] {
  const rows = parseCsv(text);
  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => HEADER_ALIASES[h.trim().toLowerCase()] ?? h.trim());
  if (!headers.includes('keyword')) throw new CsvImportError(1, 'missing required "keyword" column');

  const items: KeywordImportItem[] = [];
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    const get = (col: string): string => {
      const idx = headers.indexOf(col);
      return idx >= 0 ? (row[idx] ?? '').trim() : '';
    };
    const keyword = get('keyword');
    if (!keyword) continue;
    const volume = toNumberOrNull(get('volume'), r + 1, 'volume');
    const cpc = toNumberOrNull(get('cpc'), r + 1, 'cpc');
    const difficulty = toNumberOrNull(get('difficulty'), r + 1, 'difficulty');
    const confidence = toNumberOrNull(get('confidence'), r + 1, 'confidence');
    const intentRaw = get('intent').toLowerCase();
    const intent = ['informational', 'navigational', 'commercial', 'transactional', 'mixed'].includes(intentRaw)
      ? (intentRaw as KeywordImportItem['intent'])
      : undefined;
    const businessModel = get('business_model')
      .split(/[;|]/)
      .map((x) => x.trim())
      .filter(Boolean);
    const differentiationNotes = get('differentiation_notes');

    const item: KeywordImportItem = {
      keyword,
      locale: get('locale') || defaults.locale,
      country: (get('country') || defaults.country).toUpperCase().slice(0, 3),
      intent,
      volume: volume === null ? null : Math.round(volume),
      cpc,
      difficulty,
      provider: get('provider') || 'csv-import',
      providerRecordId: get('provider_record_id') || undefined,
      metricsAsOf: get('metrics_as_of') || undefined,
      confidence,
      ...(businessModel.length ? { business_model: businessModel } : {}),
      ...(differentiationNotes ? { differentiation_notes: differentiationNotes } : {}),
      ...(get('window_start') ? { window_start: get('window_start') } : {}),
      ...(get('window_expire_at') ? { window_expire_at: get('window_expire_at') } : {}),
      ...(get('seasonality') ? { seasonality: get('seasonality') } : {}),
      ...(get('event_name') ? { event_name: get('event_name') } : {}),
      ...(get('keyword_cluster') ? { keyword_cluster: get('keyword_cluster') } : {}),
      ...(get('originality_notes') ? { originality_notes: get('originality_notes') } : {}),
    };
    items.push(item);
  }
  return items;
}
