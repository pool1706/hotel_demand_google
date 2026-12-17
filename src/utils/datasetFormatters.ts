import type { ColumnInspection, InferredColumnKind, ValidationReport } from '../types/analytics';

export type ColumnFilterKind = 'all' | InferredColumnKind | 'missing';

export function formatBytes(bytes: number | undefined | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value.toFixed(exp === 0 ? 0 : 2)} ${units[exp]}`;
}

export function formatInteger(value: number | undefined | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

export function formatDecimal(value: number | undefined | null, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPercent(value: number | undefined | null, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function filterColumns(
  columns: ColumnInspection[],
  searchTerm: string,
  kindFilter: ColumnFilterKind,
): ColumnInspection[] {
  const normalized = searchTerm.trim().toLowerCase();
  return columns.filter((col) => {
    if (kindFilter === 'missing' && col.missingCount === 0) {
      return false;
    }
    if (
      kindFilter !== 'all' &&
      kindFilter !== 'missing' &&
      col.inferredKind !== kindFilter
    ) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    return (
      col.name.toLowerCase().includes(normalized) ||
      col.pandasDtype.toLowerCase().includes(normalized) ||
      col.inferredKind.toLowerCase().includes(normalized)
    );
  });
}

export function summarizeValidationLabel(validation?: ValidationReport): {
  label: string;
  tone: 'valid' | 'warning' | 'error';
} {
  if (!validation) {
    return { label: 'Not Validated', tone: 'warning' };
  }
  if (validation.schemaStatus === 'valid') {
    return { label: 'Schema Verified (32/32)', tone: 'valid' };
  }
  if (validation.schemaStatus === 'partial') {
    return {
      label: `Partial Schema (${validation.matchedExpectedCount}/${validation.expectedColumnCount})`,
      tone: 'warning',
    };
  }
  return {
    label: `Custom Schema (${validation.matchedExpectedCount}/${validation.expectedColumnCount})`,
    tone: 'error',
  };
}
