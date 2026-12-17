import React, { useEffect, useState } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Play, AlertCircle, ShieldAlert } from 'lucide-react';
import { getModuleById } from '../config/modules';
import {
  fetchLatestCancellation,
  predictSingleBooking,
  trainCancellationModel,
} from '../services/api';
import type {
  CancellationPredictionResult,
  CancellationTrainResult,
  DatasetProfile,
} from '../types/analytics';
import { EmptyModuleState } from '../components/common/EmptyModuleState';
import { KpiCard } from '../components/common/KpiCard';
import { formatDecimal, formatInteger, formatPercent } from '../utils/datasetFormatters';

interface CancellationPredictionPageProps {
  datasetProfile: DatasetProfile | null;
  onNavigateToOverview: () => void;
}

export const CancellationPredictionPage: React.FC<CancellationPredictionPageProps> = ({
  datasetProfile,
  onNavigateToOverview,
}) => {
  const moduleConfig = getModuleById('cancellation-prediction');
  const [algorithm, setAlgorithm] = useState<'xgboost' | 'random_forest' | 'logistic_regression'>(
    'xgboost',
  );
  const [testSize, setTestSize] = useState(0.2);
  const [maxRows, setMaxRows] = useState<number | null>(60000);

  const [result, setResult] = useState<CancellationTrainResult | null>(null);
  const [isTraining, setIsTraining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Interactive prediction simulator state
  const [simInputs, setSimInputs] = useState<Record<string, string | number>>({
    hotel: 'City Hotel',
    lead_time: 120,
    adr: 115,
    deposit_type: 'No Deposit',
    market_segment: 'Online TA',
    customer_type: 'Transient',
    total_of_special_requests: 0,
    previous_cancellations: 0,
  });
  const [simResult, setSimResult] = useState<CancellationPredictionResult | null>(null);
  const [isPredicting, setIsPredicting] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  useEffect(() => {
    if (!datasetProfile?.hasDataset) {
      setResult(null);
      setSimResult(null);
      return;
    }
    fetchLatestCancellation()
      .then((res) => {
        if (res.hasResult && res.result) {
          setResult(res.result);
        }
      })
      .catch(() => {
        // Ignore initial hydration failure
      });
  }, [datasetProfile?.hasDataset, datasetProfile?.uploadedAt]);

  if (!datasetProfile?.hasDataset) {
    return (
      <EmptyModuleState
        module={moduleConfig}
        onNavigateToOverview={onNavigateToOverview}
      />
    );
  }

  const handleTrain = async () => {
    setIsTraining(true);
    setError(null);
    setSimResult(null);
    try {
      const trained = await trainCancellationModel({ algorithm, testSize, maxRows });
      setResult(trained);
      // Seed simulator inputs from real dataset schema
      const choices = trained.simulatorSchema.categoricalChoices;
      const defaults = trained.simulatorSchema.numericDefaults;
      setSimInputs((prev) => ({
        ...prev,
        hotel: choices.hotel?.[0] ?? prev.hotel,
        deposit_type: choices.deposit_type?.[0] ?? prev.deposit_type,
        market_segment: choices.market_segment?.[0] ?? prev.market_segment,
        customer_type: choices.customer_type?.[0] ?? prev.customer_type,
        lead_time:
          defaults.lead_time != null ? Math.round(defaults.lead_time) : prev.lead_time,
        adr: defaults.adr ?? prev.adr,
        total_of_special_requests:
          defaults.total_of_special_requests ?? prev.total_of_special_requests,
        previous_cancellations: defaults.previous_cancellations ?? prev.previous_cancellations,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to train cancellation model.');
    } finally {
      setIsTraining(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPredicting(true);
    setSimError(null);
    try {
      const pred = await predictSingleBooking(simInputs);
      setSimResult(pred);
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Prediction failed.');
    } finally {
      setIsPredicting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-800/70">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-100">
              Cancellation Prediction Pipeline
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Train supervised Python classifiers on{' '}
              <span className="font-mono text-slate-200">{datasetProfile.filename}</span> to
              predict <span className="font-mono text-cyan-300">is_canceled</span> (with
              post-booking leakage fields excluded).
            </p>
          </div>
          <button
            type="button"
            onClick={handleTrain}
            disabled={isTraining}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap self-start lg:self-auto focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isTraining ? 'Training in Python...' : 'Train Classifier'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">ML Algorithm</span>
            <select
              value={algorithm}
              onChange={(e) =>
                setAlgorithm(
                  e.target.value as 'xgboost' | 'random_forest' | 'logistic_regression',
                )
              }
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              <option value="xgboost">XGBoost Classifier</option>
              <option value="random_forest">Random Forest (Scikit-learn)</option>
              <option value="logistic_regression">Logistic Regression (Scikit-learn)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Holdout Test Split</span>
            <select
              value={testSize}
              onChange={(e) => setTestSize(Number(e.target.value))}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              <option value={0.2}>80% Train / 20% Test</option>
              <option value={0.25}>75% Train / 25% Test</option>
              <option value={0.3}>70% Train / 30% Test</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Training Sample Cap</span>
            <select
              value={maxRows === null ? 'all' : String(maxRows)}
              onChange={(e) =>
                setMaxRows(e.target.value === 'all' ? null : Number(e.target.value))
              }
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              <option value="30000">Up to 30,000 rows (Fast)</option>
              <option value="60000">Up to 60,000 rows (Balanced)</option>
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

      {!result && !isTraining && !error && (
        <div className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-8 text-center space-y-2">
          <ShieldAlert className="h-8 w-8 text-cyan-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-200">
            Ready to Train Cancellation Classifier
          </div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            Select an algorithm and click <span className="text-slate-200">Train Classifier</span>{' '}
            to execute Scikit-learn / XGBoost training on your uploaded dataset and compute real
            ROC-AUC, confusion matrix, and feature importances.
          </p>
        </div>
      )}

      {result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="ROC-AUC Score"
              value={formatDecimal(result.metrics.rocAuc, 4)}
              detail={`${result.algorithmLabel} · ${result.trainingTimeSeconds}s`}
              accent="cyan"
            />
            <KpiCard
              label="Test Accuracy"
              value={formatPercent(result.metrics.accuracy * 100, 2)}
              detail={`${formatInteger(result.testRows)} test records`}
              accent="emerald"
            />
            <KpiCard
              label="F1 Score (Canceled)"
              value={formatDecimal(result.metrics.f1Score, 4)}
              detail={`Precision ${formatDecimal(result.metrics.precision, 3)} · Recall ${formatDecimal(result.metrics.recall, 3)}`}
            />
            <KpiCard
              label="Records Evaluated"
              value={formatInteger(result.rowsUsed)}
              detail={`Excluded leakage: ${result.excludedLeakageColumns.join(', ') || 'none'}`}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-6 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  ROC Curve (Test Set)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  True Positive Rate vs False Positive Rate (AUC ={' '}
                  {formatDecimal(result.metrics.rocAuc, 4)})
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={result.rocCurve}
                    margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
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
                    <Line
                      type="monotone"
                      dataKey="tpr"
                      name="True Positive Rate"
                      stroke="#06B6D4"
                      strokeWidth={2.5}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="xl:col-span-6 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Top Predictive Features
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Normalized feature importance from {result.algorithmLabel}
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={result.featureImportances.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="feature"
                      width={195}
                      stroke="#64748B"
                      tick={{ fill: '#E2E8F0', fontSize: 11, fontFamily: 'JetBrains Mono' }}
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
                    <Bar dataKey="importance" name="Importance" fill="#2563EB" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-5 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Confusion Matrix (Test Holdout)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Actual vs predicted reservation outcomes
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 font-mono tabular-nums text-xs">
                <div className="rounded-lg bg-[#090E1B] border border-emerald-500/30 p-4">
                  <div className="text-slate-400 font-sans">True Negative (Honored)</div>
                  <div className="mt-1 text-xl font-semibold text-emerald-400">
                    {formatInteger(result.confusionMatrix.tn)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#090E1B] border border-amber-500/30 p-4">
                  <div className="text-slate-400 font-sans">False Positive</div>
                  <div className="mt-1 text-xl font-semibold text-amber-300">
                    {formatInteger(result.confusionMatrix.fp)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#090E1B] border border-amber-500/30 p-4">
                  <div className="text-slate-400 font-sans">False Negative</div>
                  <div className="mt-1 text-xl font-semibold text-amber-300">
                    {formatInteger(result.confusionMatrix.fn)}
                  </div>
                </div>
                <div className="rounded-lg bg-[#090E1B] border border-cyan-500/30 p-4">
                  <div className="text-slate-400 font-sans">True Positive (Canceled)</div>
                  <div className="mt-1 text-xl font-semibold text-cyan-300">
                    {formatInteger(result.confusionMatrix.tp)}
                  </div>
                </div>
              </div>
            </section>

            <section className="xl:col-span-7 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Live Single-Booking Risk Inference
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Score a hypothetical reservation using the trained Python pipeline
                </p>
              </div>

              <form onSubmit={handleSimulate} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {result.simulatorSchema.categoricalChoices.hotel && (
                    <label className="space-y-1">
                      <span className="text-slate-400">Hotel</span>
                      <select
                        value={String(simInputs.hotel)}
                        onChange={(e) => setSimInputs({ ...simInputs, hotel: e.target.value })}
                        className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-2.5 py-2 text-slate-100"
                      >
                        {result.simulatorSchema.categoricalChoices.hotel.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {result.simulatorSchema.categoricalChoices.deposit_type && (
                    <label className="space-y-1">
                      <span className="text-slate-400">Deposit Type</span>
                      <select
                        value={String(simInputs.deposit_type)}
                        onChange={(e) =>
                          setSimInputs({ ...simInputs, deposit_type: e.target.value })
                        }
                        className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-2.5 py-2 text-slate-100"
                      >
                        {result.simulatorSchema.categoricalChoices.deposit_type.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="space-y-1">
                    <span className="text-slate-400">Lead Time (Days)</span>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      step="any"
                      value={Number(simInputs.lead_time)}
                      onChange={(e) =>
                        setSimInputs({ ...simInputs, lead_time: Number(e.target.value) })
                      }
                      className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-2.5 py-2 font-mono text-slate-100"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-400">ADR ($)</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={Number(simInputs.adr)}
                      onChange={(e) =>
                        setSimInputs({ ...simInputs, adr: Number(e.target.value) })
                      }
                      className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-2.5 py-2 font-mono text-slate-100"
                    />
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                  <button
                    type="submit"
                    disabled={isPredicting}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 whitespace-nowrap self-start"
                  >
                    {isPredicting ? 'Scoring...' : 'Predict Cancellation Risk'}
                  </button>

                  {simResult && (
                    <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                      <span className="text-slate-300">
                        Probability:{' '}
                        <strong className="text-cyan-300">
                          {formatPercent(simResult.cancellationPercent, 2)}
                        </strong>
                      </span>
                      <span
                        className={`font-sans font-semibold ${
                          simResult.riskBand === 'High Risk'
                            ? 'text-rose-400'
                            : simResult.riskBand === 'Moderate Risk'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        {simResult.predictedLabel} ({simResult.riskBand})
                      </span>
                    </div>
                  )}
                </div>

                {simError && <div className="text-xs text-rose-300">{simError}</div>}
              </form>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
