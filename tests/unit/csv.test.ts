import { describe, expect, it } from 'vitest';
import { CsvImportError, parseCsv, parseKeywordCsv } from '@asf/providers';

describe('CSV parser', () => {
  it('handles quotes, escaped quotes, commas and newlines', () => {
    const rows = parseCsv('a,b\n"hello, world","line1\nline2"\n"say ""hi""",x\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['hello, world', 'line1\nline2'],
      ['say "hi"', 'x'],
    ]);
  });

  it('handles CRLF and a BOM', () => {
    expect(parseCsv('\uFEFFa,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('skips fully blank rows', () => {
    expect(parseCsv('a,b\n\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('keyword CSV import contract', () => {
  const csv = [
    'keyword,locale,country,intent,volume,cpc,difficulty,provider,provider_record_id,metrics_as_of,confidence,business_model,differentiation_notes',
    'percentage calculator,en-US,US,transactional,14800,0.85,24,sample-fixture,sample-001,2026-12-18,80,display_ads,"Three modes, formulas shown"',
    'unit converter,en-US,US,informational,,,,sample-fixture,sample-006,2026-12-18,50,,',
  ].join('\n');

  it('parses numeric metrics, provenance and business signals', () => {
    const items = parseKeywordCsv(csv, { locale: 'en-US', country: 'US' });
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      keyword: 'percentage calculator',
      volume: 14800,
      cpc: 0.85,
      difficulty: 24,
      intent: 'transactional',
      provider: 'sample-fixture',
      providerRecordId: 'sample-001',
      metricsAsOf: '2026-12-18',
      confidence: 80,
      business_model: ['display_ads'],
      differentiation_notes: 'Three modes, formulas shown',
    });
    expect(items[1].volume).toBeNull();
    expect(items[1].difficulty).toBeNull();
    expect(items[1].business_model).toBeUndefined();
  });

  it('uses defaults for missing locale/country columns', () => {
    const minimal = parseKeywordCsv('keyword\nfoo bar\n', { locale: 'de-DE', country: 'DE' });
    expect(minimal[0].locale).toBe('de-DE');
    expect(minimal[0].country).toBe('DE');
  });

  it('fails loudly on a non-numeric metric with the row number', () => {
    expect(() => parseKeywordCsv('keyword,volume\nfoo,not-a-number\n', { locale: 'en', country: 'US' })).toThrow(
      CsvImportError,
    );
  });

  it('requires a keyword column', () => {
    expect(() => parseKeywordCsv('volume,locale\n1,en\n', { locale: 'en', country: 'US' })).toThrow(
      /keyword/,
    );
  });

  it('parses lifecycle window fields and originality notes', () => {
    const items = parseKeywordCsv(
      'keyword,window_start,window_expire_at,seasonality,event_name,keyword_cluster,originality_notes\nx,2026-12-20,2027-01-10,winter,new year,new-year-bingo,original game idea\n',
      { locale: 'en-US', country: 'US' },
    );
    expect(items[0]).toMatchObject({
      window_start: '2026-12-20',
      window_expire_at: '2027-01-10',
      seasonality: 'winter',
      event_name: 'new year',
      keyword_cluster: 'new-year-bingo',
      originality_notes: 'original game idea',
    });
  });

  it('accepts the common alias search_volume / kd', () => {
    const items = parseKeywordCsv('keyword,search_volume,kd\nfoo,100,20\n', { locale: 'en', country: 'US' });
    expect(items[0].volume).toBe(100);
    expect(items[0].difficulty).toBe(20);
  });
});
