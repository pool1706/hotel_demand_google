import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterColumns,
  formatBytes,
  formatInteger,
  formatPercent,
  summarizeValidationLabel,
} from './datasetFormatters';
import type { ColumnInspection } from '../types/analytics';

const SAMPLE_COLUMNS: ColumnInspection[] = [
  {
    name: 'hotel',
    pandasDtype: 'object',
    inferredKind: 'categorical',
    isExpectedHotelColumn: true,
    nonNullCount: 100,
    missingCount: 0,
    missingPercent: 0,
    uniqueCount: 2,
    sampleValues: ['City Hotel', 'Resort Hotel'],
    numericStats: null,
  },
  {
    name: 'agent',
    pandasDtype: 'float64',
    inferredKind: 'numeric',
    isExpectedHotelColumn: true,
    nonNullCount: 80,
    missingCount: 20,
    missingPercent: 20,
    uniqueCount: 15,
    sampleValues: ['9.0', '240.0'],
    numericStats: { min: 1, max: 500, mean: 86.2, median: 14, std: 110.5 },
  },
  {
    name: 'is_canceled',
    pandasDtype: 'int64',
    inferredKind: 'boolean',
    isExpectedHotelColumn: true,
    nonNullCount: 100,
    missingCount: 0,
    missingPercent: 0,
    uniqueCount: 2,
    sampleValues: ['0', '1'],
    numericStats: { min: 0, max: 1, mean: 0.37, median: 0, std: 0.48 },
  },
];

test('formatBytes formats byte sizes cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024 * 1024 * 16.5), '16.50 MB');
});

test('formatInteger and formatPercent format numbers predictably', () => {
  assert.equal(formatInteger(119390), '119,390');
  assert.equal(formatInteger(null), '—');
  assert.equal(formatPercent(26.798, 2), '26.80%');
});

test('filterColumns filters by kind, missingness, and search query', () => {
  assert.equal(filterColumns(SAMPLE_COLUMNS, '', 'all').length, 3);
  assert.equal(filterColumns(SAMPLE_COLUMNS, '', 'missing').length, 1);
  assert.equal(filterColumns(SAMPLE_COLUMNS, '', 'missing')[0].name, 'agent');
  assert.equal(filterColumns(SAMPLE_COLUMNS, 'cancel', 'all')[0].name, 'is_canceled');
  assert.equal(filterColumns(SAMPLE_COLUMNS, '', 'numeric').length, 1);
});

test('summarizeValidationLabel reflects schema completeness', () => {
  assert.deepEqual(
    summarizeValidationLabel({
      schemaStatus: 'valid',
      isValidHotelSchema: true,
      expectedColumnCount: 32,
      matchedExpectedCount: 32,
      missingExpectedColumns: [],
      extraColumns: [],
      checks: [],
      warnings: [],
      errors: [],
    }),
    { label: 'Schema Verified (32/32)', tone: 'valid' },
  );
  assert.deepEqual(
    summarizeValidationLabel({
      schemaStatus: 'partial',
      isValidHotelSchema: false,
      expectedColumnCount: 32,
      matchedExpectedCount: 28,
      missingExpectedColumns: ['a', 'b', 'c', 'd'],
      extraColumns: [],
      checks: [],
      warnings: [],
      errors: [],
    }),
    { label: 'Partial Schema (28/32)', tone: 'warning' },
  );
});
