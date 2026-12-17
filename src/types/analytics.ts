export type ModuleId =
  | 'booking-overview'
  | 'cancellation-prediction'
  | 'demand-forecasting'
  | 'customer-segmentation'
  | 'anomaly-detection'
  | 'algorithm-performance-lab';

export interface ValidationCheck {
  id: string;
  label: string;
  status: 'passed' | 'warning' | 'failed';
  detail: string;
}

export interface ValidationReport {
  schemaStatus: 'valid' | 'partial' | 'non_standard';
  isValidHotelSchema: boolean;
  expectedColumnCount: number;
  matchedExpectedCount: number;
  missingExpectedColumns: string[];
  extraColumns: string[];
  checks: ValidationCheck[];
  warnings: string[];
  errors: string[];
}

export interface NumericStats {
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
  std: number | null;
}

export type InferredColumnKind = 'numeric' | 'categorical' | 'temporal' | 'boolean';

export interface ColumnInspection {
  name: string;
  pandasDtype: string;
  inferredKind: InferredColumnKind;
  isExpectedHotelColumn: boolean;
  nonNullCount: number;
  missingCount: number;
  missingPercent: number;
  uniqueCount: number;
  sampleValues: string[];
  numericStats: NumericStats | null;
}

export interface MissingColumnStat {
  column: string;
  missingCount: number;
  missingPercent: number;
  presentCount: number;
}

export interface DuplicateAnalysis {
  exactDuplicateRows: number;
  uniqueRows: number;
  duplicatePercent: number;
  completeRows: number;
  completeRowsPercent: number;
  rowsWithMissing: number;
}

export interface CategoryBreakdownItem {
  label: string;
  count: number;
  percent: number;
}

export interface DatasetStatistics {
  rowCount: number;
  columnCount: number;
  totalCells: number;
  totalMissingCells: number;
  missingCellsPercent: number;
  memoryUsageMb: number;
  numericColumnCount: number;
  categoricalColumnCount: number;
  temporalColumnCount: number;
  booleanColumnCount: number;
  hotelDistribution: CategoryBreakdownItem[];
  cancellationSummary: {
    canceledCount: number;
    notCanceledCount: number;
    cancellationRatePercent: number;
  } | null;
  arrivalYearRange: {
    minYear: number;
    maxYear: number;
  } | null;
}

export interface DatasetProfile {
  hasDataset: boolean;
  filename?: string;
  fileSizeBytes?: number;
  uploadedAt?: string;
  encoding?: string;
  validation?: ValidationReport;
  statistics?: DatasetStatistics;
  columns: ColumnInspection[];
  missingAnalysis: MissingColumnStat[];
  duplicates?: DuplicateAnalysis;
}

export interface DatasetPreviewResponse {
  filename: string;
  page: number;
  pageSize: number;
  totalRows: number;
  filteredRows: number;
  totalPages: number;
  columns: string[];
  rows: Array<Record<string, string | number | boolean | null>>;
}

export interface ModuleReadinessInfo {
  implemented: boolean;
  datasetReady: boolean;
  presentColumns: string[];
  missingColumns: string[];
}

export interface ModulesReadinessResponse {
  hasDataset: boolean;
  modules: Record<string, ModuleReadinessInfo>;
}

export interface BackendHealthResponse {
  status: 'ok' | 'initializing' | 'error';
  phase?: string;
  backend: string;
  hasDataset: boolean;
  detail?: string;
  libraries?: {
    pandas: string;
    numpy: string;
    scikit_learn: string;
    xgboost: string;
  };
}

export interface BookingOverviewAnalytics {
  monthlySeries: Array<{
    period: string;
    year: number;
    month: number;
    totalBookings: number;
    activeBookings: number;
    canceledBookings: number;
    cancellationRate: number;
    meanAdr: number | null;
    cityHotel: number;
    resortHotel: number;
  }>;
  marketSegments: Array<{
    segment: string;
    bookings: number;
    sharePercent: number;
    cancellationRate: number | null;
    meanAdr: number | null;
    meanLeadTime: number | null;
  }>;
  adrStats: {
    mean: number | null;
    median: number | null;
    p95: number | null;
    min: number | null;
    max: number | null;
  } | null;
  leadTimeBins: Array<{
    bucket: string;
    bookings: number;
  }>;
}

export interface CancellationTrainResult {
  algorithm: string;
  algorithmLabel: string;
  trainingTimeSeconds: number;
  rowsUsed: number;
  trainRows: number;
  testRows: number;
  positiveRatePercent: number;
  excludedLeakageColumns: string[];
  featureCount: number;
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    f1Score: number;
    rocAuc: number;
  };
  confusionMatrix: {
    tn: number;
    fp: number;
    fn: number;
    tp: number;
  };
  rocCurve: Array<{ fpr: number; tpr: number }>;
  featureImportances: Array<{ feature: string; importance: number }>;
  simulatorSchema: {
    categoricalChoices: Record<string, string[]>;
    numericDefaults: Record<string, number>;
  };
}

export interface CancellationPredictionResult {
  algorithmLabel: string;
  cancellationProbability: number;
  cancellationPercent: number;
  predictedClass: number;
  predictedLabel: string;
  riskBand: 'Low Risk' | 'Moderate Risk' | 'High Risk';
}

export interface DemandForecastResult {
  granularity: 'weekly' | 'monthly';
  algorithm: string;
  algorithmLabel: string;
  horizonPeriods: number;
  totalPeriods: number;
  trainingTimeSeconds: number;
  metrics: {
    mae: number;
    rmse: number;
    mapePercent: number;
    r2: number;
  };
  series: Array<{
    period: string;
    actualBookings: number | null;
    predictedBookings: number | null;
    forecastBookings: number | null;
  }>;
  forecastSummary: Array<{
    period: string;
    forecastBookings: number;
  }>;
}

export interface CustomerSegmentationResult {
  nClusters: number;
  rowsAnalyzed: number;
  featuresUsed: string[];
  silhouetteScore: number;
  pcaExplainedVariancePercent: number[];
  executionTimeSeconds: number;
  elbowCurve: Array<{ k: number; inertia: number }>;
  clusters: Array<{
    clusterId: number;
    label: string;
    size: number;
    sharePercent: number;
    meanAdr: number | null;
    meanLeadTime: number | null;
    meanStayNights: number | null;
    meanSpecialRequests: number | null;
    cancellationRate: number | null;
    dominantMarketSegment: string | null;
  }>;
  scatterPoints: Array<{
    x: number;
    y: number;
    cluster: number;
    adr: number | null;
    leadTime: number | null;
  }>;
}

export interface AnomalyDetectionResult {
  algorithm: string;
  algorithmLabel: string;
  contamination: number;
  rowsEvaluated: number;
  anomalyCount: number;
  normalCount: number;
  anomalyPercent: number;
  featuresUsed: string[];
  executionTimeSeconds: number;
  scoreHistogram: Array<{
    range: string;
    count: number;
    isOutlierRegion: boolean;
  }>;
  comparisonMetrics: Array<{
    feature: string;
    normalMean: number | null;
    anomalyMean: number | null;
    anomalyMax: number | null;
  }>;
  topAnomalies: Array<{
    csvRow: number;
    hotel: string;
    adr: number | null;
    leadTime: number | null;
    adults: number | null;
    bookingChanges: number | null;
    marketSegment: string;
    score: number;
    reasons: string[];
  }>;
}

export interface PerformanceLabResult {
  rowsEvaluated: number;
  trainRows: number;
  testRows: number;
  featureCount: number;
  excludedLeakageColumns: string[];
  benchmarks: Array<{
    id: string;
    model: string;
    library: string;
    accuracy: number;
    precision: number;
    recall: number;
    f1Score: number;
    rocAuc: number;
    trainTimeSec: number;
    inferenceMsPer1kRows: number;
  }>;
  rocSeries: Array<Record<string, number>>;
  rocModels: Array<{ id: string; label: string }>;
  winners: {
    bestRocAuc: { model: string; value: number };
    bestF1: { model: string; value: number };
    fastestTrain: { model: string; value: number };
  };
}
