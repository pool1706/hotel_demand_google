import React, { useEffect, useState } from 'react';
import {
  ScatterChart,
  Scatter,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ZAxis,
} from 'recharts';
import { Play, AlertCircle, Users } from 'lucide-react';
import { getModuleById } from '../config/modules';
import { fetchLatestSegmentation, runCustomerSegmentation } from '../services/api';
import type { CustomerSegmentationResult, DatasetProfile } from '../types/analytics';
import { EmptyModuleState } from '../components/common/EmptyModuleState';
import { KpiCard } from '../components/common/KpiCard';
import { formatDecimal, formatInteger, formatPercent } from '../utils/datasetFormatters';

interface CustomerSegmentationPageProps {
  datasetProfile: DatasetProfile | null;
  onNavigateToOverview: () => void;
}

const CLUSTER_COLORS = ['#06B6D4', '#2563EB', '#F59E0B', '#10B981', '#A855F7', '#F43F5E'];

export const CustomerSegmentationPage: React.FC<CustomerSegmentationPageProps> = ({
  datasetProfile,
  onNavigateToOverview,
}) => {
  const moduleConfig = getModuleById('customer-segmentation');
  const [nClusters, setNClusters] = useState(4);
  const [maxSampleRows, setMaxSampleRows] = useState(30000);

  const [result, setResult] = useState<CustomerSegmentationResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!datasetProfile?.hasDataset) {
      setResult(null);
      return;
    }
    fetchLatestSegmentation()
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
      const data = await runCustomerSegmentation({ nClusters, maxSampleRows });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clustering execution failed.');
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
              Customer Segmentation (K-Means + PCA)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Standardize behavioral booking features, compute Silhouette cohesion, and project
              guest clusters into 2D PCA space in Scikit-learn.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap self-start lg:self-auto"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isRunning ? 'Clustering...' : 'Run Segmentation'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Target Clusters (k)</span>
            <select
              value={nClusters}
              onChange={(e) => setNClusters(Number(e.target.value))}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
            >
              <option value={3}>3 Guest Segments</option>
              <option value={4}>4 Guest Segments</option>
              <option value={5}>5 Guest Segments</option>
              <option value={6}>6 Guest Segments</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="block font-medium text-slate-300">Sample Size</span>
            <select
              value={maxSampleRows}
              onChange={(e) => setMaxSampleRows(Number(e.target.value))}
              className="w-full bg-[#090E1B] border border-slate-700/80 rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
            >
              <option value={15000}>15,000 rows</option>
              <option value={30000}>30,000 rows</option>
              <option value={60000}>60,000 rows</option>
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
          <Users className="h-8 w-8 text-cyan-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-200">
            Ready to Discover Guest Segments
          </div>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            Click <span className="text-slate-200">Run Segmentation</span> to execute K-Means
            clustering, Elbow inertia analysis, and 2D PCA projection on your dataset.
          </p>
        </div>
      )}

      {result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              label="Silhouette Score"
              value={formatDecimal(result.silhouetteScore, 4)}
              detail={`${result.nClusters} clusters · ${result.executionTimeSeconds}s`}
              accent="cyan"
            />
            <KpiCard
              label="Records Clustered"
              value={formatInteger(result.rowsAnalyzed)}
              detail={`${result.featuresUsed.length} standardized features`}
            />
            <KpiCard
              label="PCA Variance Captured"
              value={formatPercent(
                (result.pcaExplainedVariancePercent[0] ?? 0) +
                  (result.pcaExplainedVariancePercent[1] ?? 0),
                1,
              )}
              detail={`PC1 ${result.pcaExplainedVariancePercent[0]}% · PC2 ${result.pcaExplainedVariancePercent[1]}%`}
              accent="emerald"
            />
            <KpiCard
              label="Largest Segment"
              value={
                result.clusters.slice().sort((a, b) => b.size - a.size)[0]?.label ?? '—'
              }
              detail={`${formatPercent(result.clusters.slice().sort((a, b) => b.size - a.size)[0]?.sharePercent, 1)} of bookings`}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-7 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  PCA 2D Cluster Projection
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Sampled booking coordinates projected onto the top 2 principal components
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      name="PC1"
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="y"
                      name="PC2"
                      stroke="#64748B"
                      tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <ZAxis range={[28, 28]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0A101E',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F1F5F9',
                      }}
                    />
                    {result.clusters.map((c, idx) => (
                      <Scatter
                        key={c.clusterId}
                        name={c.label}
                        data={result.scatterPoints.filter((p) => p.cluster === c.clusterId)}
                        fill={CLUSTER_COLORS[idx % CLUSTER_COLORS.length]}
                      />
                    ))}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="xl:col-span-5 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-800/70">
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Elbow Inertia Curve (k = 2..7)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Within-cluster sum of squares across candidate k values
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={result.elbowCurve}
                    margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis
                      dataKey="k"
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
                    <Line
                      type="monotone"
                      dataKey="inertia"
                      name="Inertia"
                      stroke="#06B6D4"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-800/80">
              <h3 className="font-display text-base font-semibold text-slate-100">
                Cluster Centroid Profiles
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#0A101E] text-slate-400 border-b border-slate-800/80">
                    <th className="py-3 px-4 font-medium">Segment</th>
                    <th className="py-3 px-4 font-medium text-right">Records</th>
                    <th className="py-3 px-4 font-medium text-right">Share</th>
                    <th className="py-3 px-4 font-medium text-right">Mean ADR</th>
                    <th className="py-3 px-4 font-medium text-right">Lead Time</th>
                    <th className="py-3 px-4 font-medium text-right">Stay Nights</th>
                    <th className="py-3 px-4 font-medium text-right">Cancel Rate</th>
                    <th className="py-3 px-4 font-medium">Top Market Segment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {result.clusters.map((c, idx) => (
                    <tr key={c.clusterId} className="hover:bg-[#111B30]">
                      <td className="py-2.5 px-4 font-sans font-semibold text-slate-100 flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: CLUSTER_COLORS[idx % CLUSTER_COLORS.length],
                          }}
                        />
                        <span>{c.label}</span>
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-200">
                        {formatInteger(c.size)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-400">
                        {formatPercent(c.sharePercent, 1)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-cyan-300">
                        {c.meanAdr != null ? `$${formatDecimal(c.meanAdr, 2)}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-200">
                        {c.meanLeadTime != null ? `${formatDecimal(c.meanLeadTime, 1)}d` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-200">
                        {c.meanStayNights != null ? formatDecimal(c.meanStayNights, 2) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right text-amber-300">
                        {c.cancellationRate != null
                          ? formatPercent(c.cancellationRate, 1)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-sans text-slate-300">
                        {c.dominantMarketSegment ?? '—'}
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
