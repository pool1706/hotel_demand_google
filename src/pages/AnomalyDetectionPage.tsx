import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Play, AlertCircle, Radar } from 'lucide-react';
import { getModuleById } from '../config/modules';
import { fetchLatestAnomalies, runAnomalyDetection } from '../services/api';
import type { AnomalyDetectionResult, DatasetProfile } from '../types/analytics';
import { EmptyModuleState } from '../components/common/EmptyModuleState';
import { KpiCard } from '../components/common/KpiCard';
import { formatDecimal, formatInteger, formatPercent } from '../utils/datasetFormatters';

interface AnomalyDetectionPageProps {
  datasetProfile: DatasetProfile | null;
  onNavigateToOverview: () => void;
}

export const AnomalyDetectionPage: React.FC<AnomalyDetectionPageProps> = ({
  datasetProfile,
  onNavigateToOverview,
}) => {
  const moduleConfig = getModuleById('anomaly-detection');
  const [algorithm, setAlgorithm] = useState<'isolation_forest' | 'lof'>('isolation_forest');
  const [contamination, setContamination] = useState(0.02);
  const [maxSampleRows, setMaxSampleRows] = useState(40000);

  const [result, setResult] = useState<AnomalyDetectionResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!datasetProfile?.hasDataset) {
      setResult(null);
      return;
    }
    fetchLatestAnomalies()
      .then((res) => {
        if (res.hasResult && res.result) setResult(res.result);
      })
      .catch(() => {});
  }, [datasetProfile?.hasDataset, datasetProfile?.uploadedAt]);

  if (!datasetProfile?.hasDataset) {
    return (
      <EmptyModuleState
        module={moduleConfig}
        onNavigateToOverview={onNavigateToOverview}
      />
    );
  }

  const handleRun = async () => {
    setIsRunning(true);
    setError(null);
    try {
      const data = await runAnomalyDetection({
        algorithm,
        contamination,
        maxSampleRows,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anomaly detection failed.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-800/70">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-100">
              Booking Anomaly Detection
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Detect outlier rates, extreme lead times, zero-guest anomalies, and irregular
              modification sequences using Scikit-learn outlier models.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isRunning ? 'Scanning...' : 'Detect Anomalies'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Detector Algorithm</span>
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as 'isolation_forest' | 'lof')}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100"
            >
              <option value="isolation_forest">Isolation Forest</option>
              <option value="lof">Local Outlier Factor (LOF)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Contamination Threshold</span>
            <select
              value={contamination}
              onChange={(e) => setContamination(Number(e.target.value))}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
            >
              <option value={0.01}>1.0% (Strict Outliers)</option>
              <option value={0.02}>2.0% (Standard)</option>
              <option value={0.05}>5.0% (Broad Scan)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Evaluation Sample</span>
            <select
              value={maxSampleRows}
              onChange={(e) => setMaxSampleRows(Number(e.target.value))}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
            >
              <option value={20000}>Up to 20,000 rows</option>
              <option value={40000}>Up to 40,000 rows</option>
              <option value={80000}>Up to 80,000 rows</option>
            </select>
          </label>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 flex items-start gap-3 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!result && !isRunning && !error && (
        <div className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-8 text-center space-y-2">
          <Radar className="h-8 w-8 text-cyan-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-200">
            Ready to Scan for Anomalous Bookings
          </div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            Click <span className="text-slate-200">Detect Anomalies</span> to compute outlier
            decision scores across numerical reservation features.
          </p>
        </div>
      )}

      {result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Anomalies Flagged"
              value={formatInteger(result.anomalyCount)}
              detail={`${formatPercent(result.anomalyPercent, 2)} of evaluated records`}
              accent="amber"
            />
            <KpiCard
              label="Nominal Bookings"
              value={formatInteger(result.normalCount)}
              detail={`${formatInteger(result.rowsEvaluated)} rows scanned`}
              accent="emerald"
            />
            <KpiCard
              label="Algorithm"
              value={result.algorithmLabel}
              detail={`Executed in ${result.executionTimeSeconds}s`}
              accent="cyan"
            />
            <KpiCard
              label="Features Inspected"
              value={formatInteger(result.featuresUsed.length)}
              detail={result.featuresUsed.slice(0, 4).join(', ')}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-7 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Anomaly Decision Score Histogram
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Lower scores (left, amber) indicate stronger multivariate outlier behavior
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={result.scoreHistogram}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                    <XAxis
                      dataKey="range"
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                    />
                    <YAxis
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A101E',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F1F5F9',
                      }}
                    />
                    <Bar dataKey="count" name="Records" radius={[3, 3, 0, 0]}>
                      {result.scoreHistogram.map((entry, idx) => (
                        <Cell
                          key={`bin-${idx}`}
                          fill={entry.isOutlierRegion ? '#F59E0B' : '#06B6D4'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="xl:col-span-5 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Nominal vs Anomaly Means
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Feature shift between normal bookings and flagged outliers
                </p>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800/60">
                    <th className="pb-2 font-medium">Feature</th>
                    <th className="pb-2 font-medium text-right">Normal Mean</th>
                    <th className="pb-2 font-medium text-right">Outlier Mean</th>
                    <th className="pb-2 font-medium text-right">Outlier Max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50 font-mono tabular-nums">
                  {result.comparisonMetrics.map((m) => (
                    <tr key={m.feature}>
                      <td className="py-2.5 text-slate-200">{m.feature}</td>
                      <td className="py-2.5 text-right text-slate-300">
                        {formatDecimal(m.normalMean, 2)}
                      </td>
                      <td className="py-2.5 text-right text-amber-300">
                        {formatDecimal(m.anomalyMean, 2)}
                      </td>
                      <td className="py-2.5 text-right text-rose-300">
                        {formatDecimal(m.anomalyMax, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>

          <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800/80">
              <h3 className="font-display text-base font-semibold text-slate-100">
                Top 25 Most Extreme Flagged Records
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#0A101E] text-slate-400 border-b border-slate-800/80">
                    <th className="py-3 px-4 font-medium">CSV Row</th>
                    <th className="py-3 px-4 font-medium">Hotel</th>
                    <th className="py-3 px-4 font-medium">Segment</th>
                    <th className="py-3 px-4 font-medium text-right">ADR</th>
                    <th className="py-3 px-4 font-medium text-right">Lead Time</th>
                    <th className="py-3 px-4 font-medium text-right">Adults</th>
                    <th className="py-3 px-4 font-medium text-right">Score</th>
                    <th className="py-3 px-4 font-medium">Observed Anomaly Indicators</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {result.topAnomalies.map((row) => (
                    <tr key={row.csvRow} className="hover:bg-[#111B30]">
                      <td className="py-2.5 px-4 text-slate-300">#{formatInteger(row.csvRow)}</td>
                      <td className="py-2.5 px-4 font-sans text-slate-200">{row.hotel}</td>
                      <td className="py-2.5 px-4 font-sans text-slate-400">{row.marketSegment}</td>
                      <td className="py-2.5 px-4 text-right text-amber-300">
                        {row.adr != null ? `$${formatDecimal(row.adr, 2)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-200">
                        {row.leadTime != null ? `${formatInteger(row.leadTime)}d` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-200">
                        {row.adults != null ? formatInteger(row.adults) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-rose-300">
                        {formatDecimal(row.score, 4)}
                      </td>
                      <td className="py-2.5 px-4 font-sans text-slate-300">
                        {row.reasons.join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
