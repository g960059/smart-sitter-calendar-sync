import { describe, it, expect } from 'vitest';
import { calculateDiff } from '../../src/calendar/diff.js';
import type { NormalizedEvent, ExistingCalendarEvent } from '../../src/types/index.js';

function createEvent(issueId: string, sitterName: string, status: '確定済' | '要対応' | 'シッター対応待ち'): NormalizedEvent {
  return {
    issueId,
    sitterName,
    start: new Date('2026-01-31T05:00:00.000Z'),
    end: new Date('2026-01-31T09:00:00.000Z'),
    status,
  };
}

function createExisting(
  issueId: string,
  summary: string,
  start: Date = new Date('2026-01-31T05:00:00.000Z'),
  end: Date = new Date('2026-01-31T09:00:00.000Z')
): ExistingCalendarEvent {
  return {
    gcalEventId: `gcal-${issueId}`,
    issueId,
    summary,
    description: `poppins_issue_id=${issueId}\npoppins_url=https://smartsitter.jp/parent/issues/${issueId}`,
    start,
    end,
  };
}

describe('calculateDiff', () => {
  it('identifies events to create when no existing events', () => {
    const scraped = [createEvent('1', '田中太郎', '確定済')];
    const existing: ExistingCalendarEvent[] = [];

    const diff = calculateDiff(scraped, existing);

    expect(diff.toCreate).toHaveLength(1);
    expect(diff.toCreate[0].issueId).toBe('1');
    expect(diff.toUpdate).toHaveLength(0);
    expect(diff.toDelete).toHaveLength(0);
    expect(diff.toSkip).toHaveLength(0);
  });

  it('identifies events to delete when scraped is empty', () => {
    const scraped: NormalizedEvent[] = [];
    const existing = [createExisting('1', 'シッター: 田中太郎')];

    const diff = calculateDiff(scraped, existing);

    expect(diff.toCreate).toHaveLength(0);
    expect(diff.toUpdate).toHaveLength(0);
    expect(diff.toDelete).toHaveLength(1);
    expect(diff.toDelete[0].issueId).toBe('1');
    expect(diff.toSkip).toHaveLength(0);
  });

  it('identifies events to skip when unchanged', () => {
    const scraped = [createEvent('1', '田中太郎', '確定済')];
    const existing = [createExisting('1', 'シッター: 田中太郎')];

    const diff = calculateDiff(scraped, existing);

    expect(diff.toCreate).toHaveLength(0);
    expect(diff.toUpdate).toHaveLength(0);
    expect(diff.toDelete).toHaveLength(0);
    expect(diff.toSkip).toHaveLength(1);
  });

  it('identifies events to update when summary changes', () => {
    const scraped = [createEvent('1', '田中太郎', '要対応')];
    const existing = [createExisting('1', 'シッター: 田中太郎')];

    const diff = calculateDiff(scraped, existing);

    expect(diff.toCreate).toHaveLength(0);
    expect(diff.toUpdate).toHaveLength(1);
    expect(diff.toUpdate[0].event.issueId).toBe('1');
    expect(diff.toDelete).toHaveLength(0);
    expect(diff.toSkip).toHaveLength(0);
  });

  it('identifies events to update when time changes', () => {
    const scraped = [createEvent('1', '田中太郎', '確定済')];
    scraped[0].start = new Date('2026-01-31T06:00:00.000Z');

    const existing = [createExisting('1', 'シッター: 田中太郎')];

    const diff = calculateDiff(scraped, existing);

    expect(diff.toUpdate).toHaveLength(1);
  });

  it('handles complex diff scenario', () => {
    const scraped = [
      createEvent('1', '田中太郎', '確定済'),
      createEvent('2', '鈴木花子', '要対応'),
      createEvent('4', '新規シッター', '確定済'),
    ];

    const existing = [
      createExisting('1', 'シッター: 田中太郎'),
      createExisting('2', 'シッター: 鈴木花子'),
      createExisting('3', 'シッター: 削除対象'),
    ];

    const diff = calculateDiff(scraped, existing);

    expect(diff.toCreate).toHaveLength(1);
    expect(diff.toCreate[0].issueId).toBe('4');

    expect(diff.toUpdate).toHaveLength(1);
    expect(diff.toUpdate[0].event.issueId).toBe('2');

    expect(diff.toDelete).toHaveLength(1);
    expect(diff.toDelete[0].issueId).toBe('3');

    expect(diff.toSkip).toHaveLength(1);
    expect(diff.toSkip[0].issueId).toBe('1');
  });
});
