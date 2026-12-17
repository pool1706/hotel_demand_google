import type { ModuleId } from '../types/analytics';

export interface ModuleConfig {
  id: ModuleId;
  title: string;
  shortTitle: string;
  subtitle: string;
  objective: string;
  plannedMethods: string[];
  requiredColumns: string[];
  targetOutput: string;
}

export const MODULES: ModuleConfig[] = [
  {
    id: 'booking-overview',
    title: 'Booking Overview',
    shortTitle: 'Booking Overview',
    subtitle: 'Dataset Ingestion, Schema Validation & Exploratory Profiling',
    objective:
      'Upload hotel_bookings.csv, validate schema integrity against expected Kaggle booking fields, inspect feature data types, quantify missingness, detect duplicate rows, and preview records.',
    plannedMethods: [
      'Pandas CSV ingestion & UTF-8/Latin-1 decoding',
      '32-column Kaggle schema verification',
      'Missing value & exact duplicate profiling',
    ],
    requiredColumns: [],
    targetOutput: 'Validated DataFrame & schema quality profile',
  },
  {
    id: 'cancellation-prediction',
    title: 'Cancellation Prediction',
    shortTitle: 'Cancellation Prediction',
    subtitle: 'Supervised Binary Classification Pipeline',
    objective:
      'Predict reservation cancellation probability (is_canceled) from booking lead time, deposit policy, ADR, market segment, and prior guest cancellation history.',
    plannedMethods: [
      'Logistic Regression (baseline linear classifier)',
      'Random Forest Classifier (Scikit-learn)',
      'XGBoost Gradient Boosted Trees',
    ],
    requiredColumns: [
      'is_canceled',
      'lead_time',
      'hotel',
      'adr',
      'deposit_type',
      'market_segment',
    ],
    targetOutput: 'Cancellation probabilities, feature importances & confusion matrix',
  },
  {
    id: 'demand-forecasting',
    title: 'Demand Forecasting',
    shortTitle: 'Demand Forecasting',
    subtitle: 'Temporal Occupancy & Booking Volume Modeling',
    objective:
      'Aggregate historical arrival dates and length-of-stay features to forecast future room-night demand and seasonal booking volume across City and Resort properties.',
    plannedMethods: [
      'Temporal feature engineering (week, month, seasonality)',
      'Regression & tree-based horizon forecasting',
      'Property-level demand decomposition',
    ],
    requiredColumns: [
      'arrival_date_year',
      'arrival_date_month',
      'arrival_date_day_of_month',
      'hotel',
      'stays_in_weekend_nights',
      'stays_in_week_nights',
    ],
    targetOutput: 'Multi-horizon booking demand forecasts & residual error metrics',
  },
  {
    id: 'customer-segmentation',
    title: 'Customer Segmentation',
    shortTitle: 'Customer Segmentation',
    subtitle: 'Unsupervised Guest Behavior Clustering',
    objective:
      'Discover distinct traveler personas using unsupervised clustering over booking horizon, average daily rate, stay duration, special requests, and channel behavior.',
    plannedMethods: [
      'StandardScaler & feature preprocessing',
      'K-Means Clustering with Elbow & Silhouette analysis',
      'PCA 2D cluster projection',
    ],
    requiredColumns: [
      'lead_time',
      'adr',
      'stays_in_weekend_nights',
      'stays_in_week_nights',
      'total_of_special_requests',
      'customer_type',
    ],
    targetOutput: 'Cluster centroids, silhouette scores & segment profiles',
  },
  {
    id: 'anomaly-detection',
    title: 'Anomaly Detection',
    shortTitle: 'Anomaly Detection',
    subtitle: 'Outlier & Irregular Booking Identification',
    objective:
      'Flag atypical reservations exhibiting extreme ADR spikes, unusually long lead times, zero-guest anomalies, or irregular modification patterns.',
    plannedMethods: [
      'Isolation Forest (Scikit-learn)',
      'Local Outlier Factor (LOF)',
      'Interquartile & Z-score boundary inspection',
    ],
    requiredColumns: [
      'adr',
      'lead_time',
      'adults',
      'stays_in_week_nights',
      'booking_changes',
    ],
    targetOutput: 'Ranked outlier records & anomaly score distributions',
  },
  {
    id: 'algorithm-performance-lab',
    title: 'Algorithm Performance Lab',
    shortTitle: 'Performance Lab',
    subtitle: 'Cross-Model Benchmarking & Hyperparameter Evaluation',
    objective:
      'Evaluate and compare Scikit-learn and XGBoost models side by side across ROC-AUC, Precision-Recall, F1 score, calibration, and training latency on the uploaded dataset.',
    plannedMethods: [
      'Stratified K-Fold cross-validation',
      'ROC & Precision-Recall curve evaluation',
      'Training runtime vs predictive accuracy matrix',
    ],
    requiredColumns: ['is_canceled', 'lead_time', 'adr', 'market_segment'],
    targetOutput: 'Unified benchmark comparison matrix & ROC overlays',
  },
];

export function getModuleById(id: ModuleId): ModuleConfig {
  return MODULES.find((m) => m.id === id) ?? MODULES[0];
}
