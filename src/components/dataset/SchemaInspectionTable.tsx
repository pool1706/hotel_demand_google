import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ColumnInspection } from '../../types/analytics';
import {
  filterColumns,
  formatDecimal,
  formatInteger,
  formatPercent,
  type ColumnFilterKind,
} from '../../utils/datasetFormatters';

interface SchemaInspectionTableProps {
  columns: ColumnInspection[];
}

const FILTER_OPTIONS: Array<{ id: ColumnFilterKind; label: string }> = [
  { id: 'all', label: 'All Columns' },
  { id: 'numeric', label: 'Numeric' },
  { id: 'categorical', label: 'Categorical' },
  { id: 'temporal', label: 'Temporal' },
  { id: 'boolean', label: 'Boolean' },
  { id: 'missing', label: 'Has Missing' },
];

export const SchemaInspectionTable: React.FC<SchemaInspectionTableProps> = ({ columns }) => {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<ColumnFilterKind>('all');

  const filtered = useMemo(
    () => filterColumns(columns, search, kindFilter),
    [columns, search, kindFilter],
  );

  return (
    <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl overflow-hidden">
      <div className="p-5 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-100">
            Column & Data Type Inspection
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            Showing {filtered.length} of {columns.length} inspected features
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#090E1B] border border-slate-800/80 rounded-lg">
            {FILTER_OPTIONS.map((opt) => {
              const active = kindFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKindFilter(opt.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                    active
                      ? 'bg-[#172542] text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter columns..."
              aria-label="Filter inspected columns"
              className="w-full sm:w-52 pl-8 pr-3 py-1.5 text-xs bg-[#090E1B] border border-slate-700/80 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-800/80 bg-[#0A101E] text-xs font-medium text-slate-400">
              <th className="py-3 px-4 whitespace-nowrap">Column</th>
              <th className="py-3 px-4 whitespace-nowrap">Pandas Dtype</th>
              <th className="py-3 px-4 whitespace-nowrap">Role</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Non-Null</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Missing</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Unique</th>
              <th className="py-3 px-4 whitespace-nowrap">Numeric Summary / Samples</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 px-4 text-center text-slate-400">
                  No columns match the current filter criteria.
                </td>
              </tr>
            ) : (
              filtered.map((col) => (
                <tr key={col.name} className="hover:bg-[#111B30] transition-colors">
                  <td className="py-2.5 px-4 font-mono font-medium text-slate-100 whitespace-nowrap">
                    {col.name}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-cyan-300/90 whitespace-nowrap">
                    {col.pandasDtype}
                  </td>
                  <td className="py-2.5 px-4 text-slate-300 capitalize whitespace-nowrap">
                    {col.inferredKind}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-300 whitespace-nowrap">
                    {formatInteger(col.nonNullCount)}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                    {col.missingCount > 0 ? (
                      <span className="text-amber-300">
                        {formatInteger(col.missingCount)} ({formatPercent(col.missingPercent, 2)})
                      </span>
                    ) : (
                      <span className="text-slate-500">0 (0.00%)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-300 whitespace-nowrap">
                    {formatInteger(col.uniqueCount)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-400 font-mono max-w-xs truncate">
                    {col.numericStats
                      ? `min ${formatDecimal(col.numericStats.min, 2)} · mean ${formatDecimal(col.numericStats.mean, 2)} · max ${formatDecimal(col.numericStats.max, 2)}`
                      : col.sampleValues.join(' · ') || '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
