import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { CheckCircle2 } from 'lucide-react';
import type {
  CategoryBreakdownItem,
  DuplicateAnalysis,
  MissingColumnStat,
} from '../../types/analytics';
import { formatInteger, formatPercent } from '../../utils/datasetFormatters';

interface MissingAndDuplicatesPanelProps {
  missingAnalysis: MissingColumnStat[];
  duplicates: DuplicateAnalysis;
  hotelDistribution: CategoryBreakdownItem[];
  totalRows: number;
}

export const MissingAndDuplicatesPanel: React.FC<MissingAndDuplicatesPanelProps> = ({
  missingAnalysis,
  duplicates,
  hotelDistribution,
  totalRows,
}) => {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <section className="xl:col-span-7 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 flex flex-col">
        <div className="pb-4 border-b border-slate-800/70">
          <h3 className="font-display text-base font-semibold text-slate-100">
            Missing Value Analysis
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Exact null counts per column computed across {formatInteger(totalRows)} uploaded records
          </p>
        </div>

        {missingAnalysis.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-center space-y-2">
            <CheckCircle2 className="h-8 w-8 text-emerald-400" />
            <div className="text-sm font-medium text-slate-200">
              Zero Missing Values Detected
            </div>
            <p className="text-xs text-slate-400 max-w-sm">
              Every cell across all columns in the uploaded CSV contains a valid non-null value.
            </p>
          </div>
        ) : (
          <div className="pt-5 space-y-5 flex-1 flex flex-col">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={missingAnalysis.slice(0, 10)}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                  <XAxis
                    type="number"
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="column"
                    width={110}
                    stroke="#64748B"
                    tick={{ fill: '#E2E8F0', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0A101E',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F1F5F9',
                    }}
                    formatter={(value) => [
                      `${formatInteger(Number(value))} missing rows`,
                      'Missing',
                    ]}
                  />
                  <Bar dataKey="missingCount" fill="#06B6D4" radius={[0, 4, 4, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="border-t border-slate-800/70 pt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800/60">
                    <th className="pb-2 font-medium">Column</th>
                    <th className="pb-2 font-medium text-right">Missing Count</th>
                    <th className="pb-2 font-medium text-right">Missing %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50 font-mono tabular-nums">
                  {missingAnalysis.map((item) => (
                    <tr key={item.column}>
                      <td className="py-2 text-slate-200">{item.column}</td>
                      <td className="py-2 text-right text-amber-300">
                        {formatInteger(item.missingCount)}
                      </td>
                      <td className="py-2 text-right text-slate-400">
                        {formatPercent(item.missingPercent, 3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="xl:col-span-5 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-6">
        <div className="pb-4 border-b border-slate-800/70">
          <h3 className="font-display text-base font-semibold text-slate-100">
            Duplicate Detection & Completeness
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Row-level uniqueness and completeness metrics
          </p>
        </div>

        <div className="divide-y divide-slate-800/60 text-sm">
          <div className="py-3 first:pt-0 flex items-center justify-between gap-4">
            <span className="text-slate-300">Exact Duplicate Rows</span>
            <span className="font-mono tabular-nums font-semibold text-amber-300">
              {formatInteger(duplicates.exactDuplicateRows)} ({formatPercent(duplicates.duplicatePercent, 2)})
            </span>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <span className="text-slate-300">Unique Booking Rows</span>
            <span className="font-mono tabular-nums font-semibold text-cyan-300">
              {formatInteger(duplicates.uniqueRows)}
            </span>
          </div>
          <div className="py-3 flex items-center justify-between gap-4">
            <span className="text-slate-300">Complete Rows (Zero Nulls)</span>
            <span className="font-mono tabular-nums text-slate-200">
              {formatInteger(duplicates.completeRows)} ({formatPercent(duplicates.completeRowsPercent, 2)})
            </span>
          </div>
          <div className="py-3 last:pb-0 flex items-center justify-between gap-4">
            <span className="text-slate-300">Rows With Missing Fields</span>
            <span className="font-mono tabular-nums text-slate-200">
              {formatInteger(duplicates.rowsWithMissing)}
            </span>
          </div>
        </div>

        {hotelDistribution.length > 0 && (
          <div className="pt-4 border-t border-slate-800/70 space-y-3">
            <div className="text-xs font-semibold text-slate-300">
              Observed Property Split (hotel column)
            </div>
            <div className="space-y-3">
              {hotelDistribution.map((item) => (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200 font-medium">{item.label}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatInteger(item.count)} ({formatPercent(item.percent, 2)})
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full"
                      style={{ width: `${Math.min(100, item.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
