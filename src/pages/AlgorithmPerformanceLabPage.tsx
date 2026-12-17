import React, { useEffect, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Play, AlertCircle, SlidersHorizontal } from 'lucide-react';
import { getModuleById } from '../config/modules';
import { fetchLatestBenchmark, runPerformanceLab } from '../services/api';
import type { DatasetProfile, PerformanceLabResult } from '../types/analytics';
import { EmptyModuleState } from '../components/common/EmptyModuleState';
import { KpiCard } from '../components/common/KpiCard';
import { formatDecimal, formatInteger, formatPercent } from '../utils/datasetFormatters';

interface AlgorithmPerformanceLabPageProps {
  datasetProfile: DatasetProfile | null;
  onNavigateToOverview: () => void;
}

const MODEL_COLORS: Record<string, string> = {
  xgboost: '#06B6D4',
  hist_gradient_boosting: '#2563EB',
  random_forest: '#10B981',
  decision_tree: '#F59E0B',
  logistic_regression: '#A855F7',
};

export const AlgorithmPerformanceLabPage: React.FC<AlgorithmPerformanceLabPageProps> = ({
  datasetProfile,
  onNavigateToOverview,
}) => {
  const moduleConfig = getModuleById('algorithm-performance-lab');
  const [testSize, setTestSize] = useState(0.2);
  const [maxRows, setMaxRows] = useState<number | null>(30000);

  const [result, setResult] = useState<PerformanceLabResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!datasetProfile?.hasDataset) {
      setResult(null);
      return;
    }
    fetchLatestBenchmark()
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
      const data = await runPerformanceLab({ testSize, maxRows });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algorithm benchmarking failed.');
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
              Algorithm Performance Lab
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Train and benchmark Logistic Regression, Decision Tree, Random Forest,
              HistGradientBoosting, and XGBoost on identical stratified splits in Python.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isRunning ? 'Benchmarking 5 Models...' : 'Run Benchmark Suite'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Holdout Split Ratio</span>
            <select
              value={testSize}
              onChange={(e) => setTestSize(Number(e.target.value))}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
            >
              <option value={0.2}>80% Train / 20% Test</option>
              <option value={0.25}>75% Train / 25% Test</option>
              <option value={0.3}>70% Train / 30% Test</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Benchmark Sample Cap</span>
            <select
              value={maxRows === null ? 'all' : String(maxRows)}
              onChange={(e) =>
                setMaxRows(e.target.value === 'all' ? null : Number(e.target.value))
              }
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
            >
              <option value="20000">20,000 rows (Fast)</option>
              <option value="30000">30,000 rows (Balanced)</option>
              <option value="60000">60,000 rows</option>
              <option value="all">Full Dataset (100%)</option>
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
          <SlidersHorizontal className="h-8 w-8 text-cyan-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-200">
            Ready to Benchmark Five Classifiers
          </div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            Click <span className="text-slate-200">Run Benchmark Suite</span> to train all five
            Scikit-learn and XGBoost models and compare ROC-AUC, F1 score, and runtime latency.
          </p>
        </div>
      )}

      {result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Highest ROC-AUC"
              value={formatDecimal(result.winners.bestRocAuc.value, 4)}
              detail={result.winners.bestRocAuc.model}
              accent="cyan"
            />
            <KpiCard
              label="Highest F1 Score"
              value={formatDecimal(result.winners.bestF1.value, 4)}
              detail={result.winners.bestF1.model}
              accent="emerald"
            />
            <KpiCard
              label="Fastest Training"
              value={`${formatDecimal(result.winners.fastestTrain.value, 3)}s`}
              detail={result.winners.fastestTrain.model}
            />
            <KpiCard
              label="Evaluated Split"
              value={formatInteger(result.rowsEvaluated)}
              detail={`${formatInteger(result.trainRows)} train · ${formatInteger(result.testRows)} test`}
            />
          </div>

          <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-800/70">
              <h3 className="font-display text-base font-semibold text-slate-100">
                Overlaid ROC Curves (Test Holdout)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                True Positive Rate vs False Positive Rate across all 5 evaluated algorithms
              </p>
            </div>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={result.rocSeries}
                  margin={{ top: 10, right: 20, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis
                    dataKey="fpr"
                    type="number"
                    domain={[0, 1]}
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  />
                  <YAxis
                    type="number"
                    domain={[0, 1]}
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
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {result.rocModels.map((m) => (
                    <Line
                      key={m.id}
                      type="monotone"
                      dataKey={m.id}
                      name={m.label}
                      stroke={MODEL_COLORS[m.id] ?? '#06B6D4'}
                      strokeWidth={2}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-slate-100">
                Cross-Model Benchmark Matrix
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                {result.featureCount} encoded features · Leakage columns excluded
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#0A101E] text-slate-400 border-b border-slate-800/80">
                    <th className="py-3 px-4 font-medium">Algorithm</th>
                    <th className="py-3 px-4 font-medium">Library</th>
                    <th className="py-3 px-4 font-medium text-right">ROC-AUC</th>
                    <th className="py-3 px-4 font-medium text-right">Accuracy</th>
                    <th className="py-3 px-4 font-medium text-right">Precision</th>
                    <th className="py-3 px-4 font-medium text-right">Recall</th>
                    <th className="py-3 px-4 font-medium text-right">F1 Score</th>
                    <th className="py-3 px-4 font-medium text-right">Train Time</th>
                    <th className="py-3 px-4 font-medium text-right">Infer / 1k rows</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {result.benchmarks.map((row) => (
                    <tr key={row.id} className="hover:bg-[#111B30]">
                      <td className="py-2.5 px-4 font-sans font-semibold text-slate-100">
                        {row.model}
                      </td>
                      <td className="py-2.5 px-4 font-sans text-slate-400">{row.library}</td>
                      <td className="py-2.5 px-4 text-right text-cyan-300 font-semibold">
                        {formatDecimal(row.rocAuc, 4)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-200">
                        {formatPercent(row.accuracy * 100, 2)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-300">
                        {formatDecimal(row.precision, 4)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-300">
                        {formatDecimal(row.recall, 4)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-emerald-300">
                        {formatDecimal(row.f1Score, 4)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-300">
                        {formatDecimal(row.trainTimeSec, 3)}s
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-400">
                        {formatDecimal(row.inferenceMsPer1kRows, 2)} ms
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
