import React, { useEffect, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { AlertCircle, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { BookingOverviewAnalytics, DatasetProfile } from '../types/analytics';
import { fetchBookingOverview } from '../services/api';
import { CsvUploadZone } from '../components/dataset/CsvUploadZone';
import { ValidationSummary } from '../components/dataset/ValidationSummary';
import { SchemaInspectionTable } from '../components/dataset/SchemaInspectionTable';
import { MissingAndDuplicatesPanel } from '../components/dataset/MissingAndDuplicatesPanel';
import { DatasetPreviewTable } from '../components/dataset/DatasetPreviewTable';
import { KpiCard } from '../components/common/KpiCard';
import {
  formatBytes,
  formatDecimal,
  formatInteger,
  formatPercent,
  summarizeValidationLabel,
} from '../utils/datasetFormatters';

interface BookingOverviewPageProps {
  datasetProfile: DatasetProfile | null;
  isLoadingInitial: boolean;
  isUploading: boolean;
  uploadProgress: number;
  uploadError: string | null;
  onDismissError: () => void;
  onUploadFile: (file: File) => void;
}

type OverviewTab = 'overview' | 'validation' | 'schema' | 'preview';

export const BookingOverviewPage: React.FC<BookingOverviewPageProps> = ({
  datasetProfile,
  isLoadingInitial,
  isUploading,
  uploadProgress,
  uploadError,
  onDismissError,
  onUploadFile,
}) => {
  const [activeTab, setActiveTab] = useState<OverviewTab>('overview');
  const [overviewData, setOverviewData] = useState<BookingOverviewAnalytics | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!datasetProfile?.hasDataset) {
      setOverviewData(null);
      return;
    }
    let cancelled = false;
    setOverviewLoading(true);
    setOverviewError(null);
    fetchBookingOverview()
      .then((res) => {
        if (!cancelled) setOverviewData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setOverviewError(
            err instanceof Error ? err.message : 'Failed to compute booking overview.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setOverviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [datasetProfile?.hasDataset, datasetProfile?.uploadedAt]);

  if (isLoadingInitial) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl bg-[#0D1424] border border-slate-800/80 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-[#0D1424] border border-slate-800/80 animate-pulse" />
      </div>
    );
  }

  if (
    !datasetProfile?.hasDataset ||
    !datasetProfile.statistics ||
    !datasetProfile.validation ||
    !datasetProfile.duplicates
  ) {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-semibold text-slate-100">
            Dataset Ingestion & Validation
          </h2>
          <p className="text-sm text-slate-400">
            Upload the Kaggle Hotel Booking Demand dataset to inspect schema types,
            missingness, duplicate records, and unlock all six Python ML modules.
          </p>
        </div>

        <CsvUploadZone
          onUploadFile={onUploadFile}
          isUploading={isUploading}
          uploadProgress={uploadProgress}
          errorMessage={uploadError}
          onDismissError={onDismissError}
        />

        <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-200">
            Expected Dataset Specification (hotel_bookings.csv)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-400 leading-relaxed">
            <div className="space-y-1.5">
              <div className="font-medium text-slate-200">Scale & Structure</div>
              <p>
                Approximately 119,390 reservation rows across 32 columns covering City
                Hotel and Resort Hotel bookings.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="font-medium text-slate-200">Core Target & Numerical Fields</div>
              <p>
                Binary cancellation indicator (<span className="font-mono text-slate-300">is_canceled</span>),{' '}
                <span className="font-mono text-slate-300">lead_time</span>,{' '}
                <span className="font-mono text-slate-300">adr</span>, stay nights, and
                special request counts.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="font-medium text-slate-200">Python ML Engine</div>
              <p>
                All validation, feature engineering, Scikit-learn, and XGBoost training run
                on the FastAPI backend over your uploaded CSV.
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const { statistics, validation, duplicates, columns, missingAnalysis } = datasetProfile;
  const validationMeta = summarizeValidationLabel(validation);

  const tabs: Array<{ id: OverviewTab; label: string }> = [
    { id: 'overview', label: 'Exploratory Overview' },
    { id: 'validation', label: 'Validation & Quality' },
    { id: 'schema', label: `Column Inspection (${columns.length})` },
    { id: 'preview', label: 'Dataset Preview' },
  ];

  return (
    <div className="space-y-6">
      {uploadError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-5 py-3.5 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-200">{uploadError}</div>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="text-xs font-medium text-rose-300 hover:text-rose-100 whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {isUploading && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#0D1424] px-5 py-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-cyan-300">
            <span>
              {uploadProgress < 100
                ? 'Uploading replacement CSV to FastAPI...'
                : 'Profiling dataset in Python Pandas...'}
            </span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold text-slate-100">
            {datasetProfile.filename}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
            <span>{formatBytes(datasetProfile.fileSizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>{datasetProfile.encoding}</span>
            <span aria-hidden="true">·</span>
            <span>{statistics.memoryUsageMb} MB in memory</span>
            {statistics.arrivalYearRange && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Arrivals {statistics.arrivalYearRange.minYear}–
                  {statistics.arrivalYearRange.maxYear}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span
              className={`inline-flex items-center gap-1 font-sans font-medium ${
                validationMeta.tone === 'valid'
                  ? 'text-emerald-400'
                  : validationMeta.tone === 'warning'
                  ? 'text-amber-300'
                  : 'text-rose-400'
              }`}
            >
              {validationMeta.tone === 'valid' && <CheckCircle2 className="h-3.5 w-3.5" />}
              {validationMeta.tone === 'warning' && <AlertTriangle className="h-3.5 w-3.5" />}
              {validationMeta.tone === 'error' && <XCircle className="h-3.5 w-3.5" />}
              <span>{validationMeta.label}</span>
            </span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Dataset inspection views"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#0D1424] border border-slate-800/80 rounded-lg"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Total Booking Records"
          value={formatInteger(statistics.rowCount)}
          detail={`${formatInteger(duplicates.uniqueRows)} unique rows`}
          accent="cyan"
        />
        <KpiCard
          label="Inspected Columns"
          value={formatInteger(statistics.columnCount)}
          detail={`${statistics.numericColumnCount} numeric · ${statistics.categoricalColumnCount} categorical`}
        />
        <KpiCard
          label="Missing Cells"
          value={formatInteger(statistics.totalMissingCells)}
          detail={`${formatPercent(statistics.missingCellsPercent, 3)} across ${missingAnalysis.length} column(s)`}
          accent={statistics.totalMissingCells > 0 ? 'amber' : 'emerald'}
        />
        <KpiCard
          label={statistics.cancellationSummary ? 'Observed Cancellation Rate' : 'Exact Duplicate Rows'}
          value={
            statistics.cancellationSummary
              ? formatPercent(statistics.cancellationSummary.cancellationRatePercent, 2)
              : formatInteger(duplicates.exactDuplicateRows)
          }
          detail={
            statistics.cancellationSummary
              ? `${formatInteger(statistics.cancellationSummary.canceledCount)} canceled · ${formatInteger(duplicates.exactDuplicateRows)} duplicates`
              : `${formatPercent(duplicates.duplicatePercent, 2)} of total records`
          }
          accent="amber"
        />
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {overviewError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
              {overviewError}
            </div>
          )}

          {overviewLoading ? (
            <div className="h-72 rounded-xl bg-[#0D1424] border border-slate-800/80 animate-pulse" />
          ) : overviewData ? (
            <>
              {overviewData.monthlySeries.length > 0 && (
                <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-800/70">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-100">
                        Monthly Arrival Volume & Cancellation Trend
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Real chronological aggregation computed by Python Pandas across arrival dates
                      </p>
                    </div>
                    {overviewData.adrStats && (
                      <div className="text-xs font-mono tabular-nums text-slate-300">
                        Mean ADR: ${formatDecimal(overviewData.adrStats.mean, 2)} · Median: $
                        {formatDecimal(overviewData.adrStats.median, 2)} · P95: $
                        {formatDecimal(overviewData.adrStats.p95, 2)}
                      </div>
                    )}
                  </div>

                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={overviewData.monthlySeries}
                        margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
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
                        <Area
                          type="monotone"
                          dataKey="activeBookings"
                          name="Honored Bookings"
                          stackId="1"
                          stroke="#06B6D4"
                          fill="#06B6D4"
                          fillOpacity={0.28}
                        />
                        <Area
                          type="monotone"
                          dataKey="canceledBookings"
                          name="Canceled Bookings"
                          stackId="1"
                          stroke="#F59E0B"
                          fill="#F59E0B"
                          fillOpacity={0.35}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                {overviewData.marketSegments.length > 0 && (
                  <section className="xl:col-span-7 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-4">
                    <div className="pb-3 border-b border-slate-800/70">
                      <h3 className="font-display text-base font-semibold text-slate-100">
                        Market Segment Performance
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Observed booking volume, cancellation rate, and mean ADR by channel
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="text-slate-400 border-b border-slate-800/60">
                            <th className="pb-2.5 font-medium">Market Segment</th>
                            <th className="pb-2.5 font-medium text-right">Bookings</th>
                            <th className="pb-2.5 font-medium text-right">Share</th>
                            <th className="pb-2.5 font-medium text-right">Cancel Rate</th>
                            <th className="pb-2.5 font-medium text-right">Mean ADR</th>
                            <th className="pb-2.5 font-medium text-right">Lead Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/50 font-mono tabular-nums">
                          {overviewData.marketSegments.map((seg) => (
                            <tr key={seg.segment} className="hover:bg-[#111B30]">
                              <td className="py-2.5 font-sans font-medium text-slate-200">
                                {seg.segment}
                              </td>
                              <td className="py-2.5 text-right text-slate-200">
                                {formatInteger(seg.bookings)}
                              </td>
                              <td className="py-2.5 text-right text-slate-400">
                                {formatPercent(seg.sharePercent, 1)}
                              </td>
                              <td className="py-2.5 text-right text-amber-300">
                                {seg.cancellationRate != null
                                  ? formatPercent(seg.cancellationRate, 1)
                                  : '—'}
                              </td>
                              <td className="py-2.5 text-right text-cyan-300">
                                {seg.meanAdr != null ? `$${formatDecimal(seg.meanAdr, 2)}` : '—'}
                              </td>
                              <td className="py-2.5 text-right text-slate-300">
                                {seg.meanLeadTime != null ? `${formatDecimal(seg.meanLeadTime, 1)}d` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {overviewData.leadTimeBins.length > 0 && (
                  <section className="xl:col-span-5 bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 flex flex-col">
                    <div className="pb-3 border-b border-slate-800/70">
                      <h3 className="font-display text-base font-semibold text-slate-100">
                        Lead Time Horizon Distribution
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Days elapsed between booking creation and arrival date
                      </p>
                    </div>
                    <div className="h-64 w-full pt-4 flex-1">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={overviewData.leadTimeBins}
                          margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                          <XAxis
                            dataKey="bucket"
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
                          <Bar dataKey="bookings" name="Bookings" fill="#2563EB" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </section>
                )}
              </div>
            </>
          ) : null}
        </div>
      )}

      {activeTab === 'validation' && (
        <div className="space-y-6">
          <ValidationSummary validation={validation} />
          <MissingAndDuplicatesPanel
            missingAnalysis={missingAnalysis}
            duplicates={duplicates}
            hotelDistribution={statistics.hotelDistribution}
            totalRows={statistics.rowCount}
          />
        </div>
      )}

      {activeTab === 'schema' && <SchemaInspectionTable columns={columns} />}

      {activeTab === 'preview' && (
        <DatasetPreviewTable filename={datasetProfile.filename ?? 'dataset.csv'} />
      )}
    </div>
  );
};
