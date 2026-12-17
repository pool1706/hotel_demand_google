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
import { Play, AlertCircle, TrendingUp } from 'lucide-react';
import { getModuleById } from '../config/modules';
import { fetchLatestForecasting, runDemandForecasting } from '../services/api';
import type { DatasetProfile, DemandForecastResult } from '../types/analytics';
import { EmptyModuleState } from '../components/common/EmptyModuleState';
import { KpiCard } from '../components/common/KpiCard';
import { formatDecimal, formatPercent } from '../utils/datasetFormatters';

interface DemandForecastingPageProps {
  datasetProfile: DatasetProfile | null;
  onNavigateToOverview: () => void;
}

export const DemandForecastingPage: React.FC<DemandForecastingPageProps> = ({
  datasetProfile,
  onNavigateToOverview,
}) => {
  const moduleConfig = getModuleById('demand-forecasting');
  const [granularity, setGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [horizonPeriods, setHorizonPeriods] = useState(8);
  const [algorithm, setAlgorithm] = useState<'xgboost' | 'random_forest' | 'ridge'>('xgboost');

  const [result, setResult] = useState<DemandForecastResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!datasetProfile?.hasDataset) {
      setResult(null);
      return;
    }
    fetchLatestForecasting()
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
      const data = await runDemandForecasting({
        granularity,
        horizonPeriods,
        algorithm,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demand forecasting failed.');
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
              Demand Forecasting Engine
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Aggregate historical arrivals, engineer lag & seasonal features, backtest on
              holdout windows, and project future booking demand in Python.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isRunning ? 'Forecasting...' : 'Run Demand Forecast'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Forecasting Model</span>
            <select
              value={algorithm}
              onChange={(e) =>
                setAlgorithm(e.target.value as 'xgboost' | 'random_forest' | 'ridge')
              }
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100"
            >
              <option value="xgboost">XGBoost Regressor</option>
              <option value="random_forest">Random Forest Regressor</option>
              <option value="ridge">Ridge Seasonal Regression</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Time Granularity</span>
            <select
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as 'weekly' | 'monthly')}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100"
            >
              <option value="weekly">Weekly Arrivals</option>
              <option value="monthly">Monthly Arrivals</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Forecast Horizon</span>
            <select
              value={horizonPeriods}
              onChange={(e) => setHorizonPeriods(Number(e.target.value))}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
            >
              <option value={4}>4 periods ahead</option>
              <option value={8}>8 periods ahead</option>
              <option value={12}>12 periods ahead</option>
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
          <TrendingUp className="h-8 w-8 text-cyan-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-200">
            Ready to Forecast Booking Demand
          </div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            Click <span className="text-slate-200">Run Demand Forecast</span> to aggregate arrival
            dates, backtest lag features, and project forward booking demand.
          </p>
        </div>
      )}

      {result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Holdout RMSE"
              value={formatDecimal(result.metrics.rmse, 2)}
              detail={`${result.algorithmLabel} · ${result.trainingTimeSeconds}s`}
              accent="cyan"
            />
            <KpiCard
              label="Holdout MAE"
              value={formatDecimal(result.metrics.mae, 2)}
              detail={`Mean absolute error (${result.granularity})`}
            />
            <KpiCard
              label="Holdout MAPE"
              value={formatPercent(result.metrics.mapePercent, 2)}
              detail={`${result.horizonPeriods}-period holdout window`}
              accent="amber"
            />
            <KpiCard
              label="Explained Variance (R²)"
              value={formatDecimal(result.metrics.r2, 4)}
              detail={`${result.totalPeriods} historical periods`}
              accent="emerald"
            />
          </div>

          <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-800/70">
              <h3 className="font-display text-base font-semibold text-slate-100">
                Historical Demand, Backtest Fit & Forward Forecast
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Observed booking counts, holdout validation predictions, and {result.horizonPeriods}
                -step recursive projections
              </p>
            </div>
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={result.series}
                  margin={{ top: 10, right: 20, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis
                    dataKey="period"
                    stroke="#64748B"
                    tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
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
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="actualBookings"
                    name="Actual Bookings"
                    stroke="#2563EB"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predictedBookings"
                    name="Holdout Backtest"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="forecastBookings"
                    name="Future Forecast"
                    stroke="#06B6D4"
                    strokeWidth={2.5}
                    strokeDasharray="5 4"
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
