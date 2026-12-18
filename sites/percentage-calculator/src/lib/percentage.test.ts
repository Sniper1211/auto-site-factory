import { describe, expect, it } from 'vitest';
import { formatNumber, percentChange, percentOf, roundTo, whatPercent } from './percentage';

describe('percentOf', () => {
  it('computes 15% of 200', () => expect(percentOf(15, 200)).toBe(30));
  it('handles zero percent', () => expect(percentOf(0, 123.45)).toBe(0));
  it('handles a percentage above 100', () => expect(percentOf(150, 40)).toBe(60));
  it('handles negative percentages', () => expect(percentOf(-10, 50)).toBe(-5));
  it('handles decimal inputs', () => expect(percentOf(2.5, 80)).toBe(2));
});

describe('whatPercent', () => {
  it('computes 30 of 200 as 15%', () => expect(whatPercent(30, 200)).toBe(15));
  it('rounds a repeating decimal', () => expect(whatPercent(1, 3)).toBe(33.333333));
  it('returns null when the whole is zero', () => expect(whatPercent(5, 0)).toBeNull());
  it('handles a negative part', () => expect(whatPercent(-25, 100)).toBe(-25));
});

describe('percentChange', () => {
  it('computes an increase', () => expect(percentChange(200, 250)).toBe(25));
  it('computes a decrease as a negative number', () => expect(percentChange(200, 150)).toBe(-25));
  it('returns zero for no change', () => expect(percentChange(42, 42)).toBe(0));
  it('returns null when starting from zero', () => expect(percentChange(0, 10)).toBeNull());
  it('uses the absolute start as the base for negative values', () => expect(percentChange(-100, -50)).toBe(50));
  it('does not confuse 10% up then 10% down with breaking even', () => {
    const up = 100 * (1 + 10 / 100);
    const down = up * (1 - 10 / 100);
    expect(down).toBeCloseTo(99, 5);
  });
});

describe('rounding and formatting', () => {
  it('rounds to six decimals by default', () => expect(roundTo(1 / 3)).toBe(0.333333));
  it('rounds half away from zero-ish without float noise', () => expect(roundTo(2.675, 2)).toBe(2.68));
  it('formats large numbers with separators', () => expect(formatNumber(1234.5)).toBe('1,234.5'));
  it('normalises negative zero to zero', () => expect(roundTo(-0)).toBe(0));
});
