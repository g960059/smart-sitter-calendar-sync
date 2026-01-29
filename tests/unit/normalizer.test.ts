import { describe, it, expect } from 'vitest';
import { parseDate, parseTimeRange, parseStatus, generateSummary, normalizeIssue } from '../../src/normalizer/index.js';
import { toZonedTime } from 'date-fns-tz';
import type { RawIssue } from '../../src/types/index.js';

describe('parseDate', () => {
  it('parses valid date string', () => {
    const result = parseDate('2026年01月31日(土)');
    expect(result).not.toBeNull();
    const tokyoDate = toZonedTime(result!, 'Asia/Tokyo');
    expect(tokyoDate.getFullYear()).toBe(2026);
    expect(tokyoDate.getMonth()).toBe(0);
    expect(tokyoDate.getDate()).toBe(31);
  });

  it('returns null for invalid format', () => {
    expect(parseDate('2026-01-31')).toBeNull();
    expect(parseDate('invalid')).toBeNull();
    expect(parseDate('')).toBeNull();
  });
});

describe('parseTimeRange', () => {
  it('parses valid time range', () => {
    const result = parseTimeRange('14:00〜18:00(4.0時間)【単発】');
    expect(result).not.toBeNull();
    expect(result!.startHour).toBe(14);
    expect(result!.startMinute).toBe(0);
    expect(result!.endHour).toBe(18);
    expect(result!.endMinute).toBe(0);
  });

  it('parses time range with single digit hours', () => {
    const result = parseTimeRange('9:30〜12:00(2.5時間)【定期】');
    expect(result).not.toBeNull();
    expect(result!.startHour).toBe(9);
    expect(result!.startMinute).toBe(30);
    expect(result!.endHour).toBe(12);
    expect(result!.endMinute).toBe(0);
  });

  it('returns null for invalid format', () => {
    expect(parseTimeRange('14:00-18:00')).toBeNull();
    expect(parseTimeRange('invalid')).toBeNull();
    expect(parseTimeRange('')).toBeNull();
  });
});

describe('parseStatus', () => {
  it('parses valid statuses', () => {
    expect(parseStatus('確定済')).toBe('確定済');
    expect(parseStatus('要対応')).toBe('要対応');
    expect(parseStatus('シッター対応待ち')).toBe('シッター対応待ち');
  });

  it('trims whitespace', () => {
    expect(parseStatus('  確定済  ')).toBe('確定済');
  });

  it('returns null for invalid status', () => {
    expect(parseStatus('unknown')).toBeNull();
    expect(parseStatus('')).toBeNull();
  });
});

describe('generateSummary', () => {
  it('generates title without status for 確定済', () => {
    expect(generateSummary('伊豆山　佳世', '確定済')).toBe('シッター: 伊豆山　佳世');
  });

  it('includes status for 要対応', () => {
    expect(generateSummary('伊豆山　佳世', '要対応')).toBe('シッター: 伊豆山　佳世（要対応）');
  });

  it('includes status for シッター対応待ち', () => {
    expect(generateSummary('田中　花子', 'シッター対応待ち')).toBe('シッター: 田中　花子（シッター対応待ち）');
  });
});

describe('normalizeIssue', () => {
  it('normalizes valid issue', () => {
    const raw: RawIssue = {
      issueId: '2254921',
      sitterName: '伊豆山　佳世',
      date: '2026年01月31日(土)',
      timeRange: '14:00〜18:00(4.0時間)【単発】',
      status: '確定済',
    };

    const result = normalizeIssue(raw);
    expect('issueId' in result).toBe(true);

    if ('issueId' in result && !('step' in result)) {
      expect(result.issueId).toBe('2254921');
      expect(result.sitterName).toBe('伊豆山　佳世');
      expect(result.status).toBe('確定済');
    }
  });

  it('returns error for invalid date', () => {
    const raw: RawIssue = {
      issueId: '123',
      sitterName: 'Test',
      date: 'invalid',
      timeRange: '14:00〜18:00(4.0時間)【単発】',
      status: '確定済',
    };

    const result = normalizeIssue(raw);
    expect('step' in result).toBe(true);
    if ('step' in result) {
      expect(result.step).toBe('parse');
    }
  });

  it('returns error for invalid time range', () => {
    const raw: RawIssue = {
      issueId: '123',
      sitterName: 'Test',
      date: '2026年01月31日(土)',
      timeRange: 'invalid',
      status: '確定済',
    };

    const result = normalizeIssue(raw);
    expect('step' in result).toBe(true);
  });

  it('returns error for invalid status', () => {
    const raw: RawIssue = {
      issueId: '123',
      sitterName: 'Test',
      date: '2026年01月31日(土)',
      timeRange: '14:00〜18:00(4.0時間)【単発】',
      status: 'unknown',
    };

    const result = normalizeIssue(raw);
    expect('step' in result).toBe(true);
  });
});
