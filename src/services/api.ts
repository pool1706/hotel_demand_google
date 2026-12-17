import type {
  AnomalyDetectionResult,
  BackendHealthResponse,
  BookingOverviewAnalytics,
  CancellationPredictionResult,
  CancellationTrainResult,
  CustomerSegmentationResult,
  DatasetPreviewResponse,
  DatasetProfile,
  DemandForecastResult,
  ModulesReadinessResponse,
  PerformanceLabResult,
} from '../types/analytics';

const SINGLE_UPLOAD_LIMIT_BYTES = 20 * 1024 * 1024; // 20 MB (safely below proxy 32 MB cap)
const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks for large CSVs

function extractDetailFromJson(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj.detail === 'string' && obj.detail.trim()) {
    return obj.detail.trim();
  }
  if (Array.isArray(obj.detail)) {
    const parts = obj.detail
      .map((item) => {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const msg = typeof rec.msg === 'string' ? rec.msg : '';
          const loc = Array.isArray(rec.loc) ? rec.loc.join('.') : '';
          return loc ? `${loc}: ${msg}` : msg;
        }
        return String(item);
      })
      .filter(Boolean);
    if (parts.length > 0) {
      return parts.join('; ');
    }
  }
  if (typeof obj.message === 'string' && obj.message.trim()) {
    return obj.message.trim();
  }
  return null;
}

function summarizeNonJsonBody(
  rawText: string,
  status: number,
  contentType: string,
  responseUrl: string,
): string {
  const trimmed = rawText.trim();
  const isHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<');

  if (isHtml) {
    const titleMatch = trimmed.match(/<title[^>]*>([^<]+)<\/title>/i);
    const pageTitle = titleMatch ? ` ("${titleMatch[1].trim()}")` : '';
    const redirectedNote =
      responseUrl && !responseUrl.includes('/api/')
        ? ` redirected to ${responseUrl}`
        : '';
    return `Received HTML${pageTitle} instead of JSON${redirectedNote} (HTTP ${status}, content-type: ${contentType || 'text/html'}). Reload the page to refresh the preview session and retry.`;
  }

  if (trimmed) {
    const snippet = trimmed.replace(/\s+/g, ' ').slice(0, 180);
    return `HTTP ${status} (${contentType || 'unknown content-type'}): ${snippet}`;
  }

  return `Empty response body received from backend (HTTP ${status}).`;
}

export function parseApiPayload<T>(
  rawText: string,
  status: number,
  contentType: string,
  responseUrl: string,
): T {
  const normalizedType = contentType.toLowerCase();
  const trimmed = rawText.trim();

  if (
    normalizedType.includes('text/html') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html')
  ) {
    throw new Error(summarizeNonJsonBody(rawText, status, normalizedType, responseUrl));
  }

  let parsed: unknown = null;
  let jsonParseError: string | null = null;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    jsonParseError = err instanceof Error ? err.message : 'JSON parse error';
  }

  if (status < 200 || status >= 300) {
    const jsonDetail = extractDetailFromJson(parsed);
    if (jsonDetail) {
      throw new Error(jsonDetail);
    }
    throw new Error(
      jsonParseError
        ? summarizeNonJsonBody(rawText, status, normalizedType, responseUrl)
        : `Request failed with HTTP ${status}.`,
    );
  }

  if (jsonParseError || parsed === null) {
    const snippet = trimmed.replace(/\s+/g, ' ').slice(0, 160);
    throw new Error(
      `Backend returned malformed JSON (HTTP ${status}, content-type: ${normalizedType || 'unknown'}, parse error: ${jsonParseError})${snippet ? `: ${snippet}` : '.'}`,
    );
  }

  return parsed as T;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
  });
  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();
  return parseApiPayload<T>(rawText, res.status, contentType, res.url || url);
}

async function warmProxySessionBeforeUpload(): Promise<void> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || contentType.includes('text/html')) {
      const body = await res.text();
      if (contentType.includes('text/html')) {
        throw new Error(
          summarizeNonJsonBody(body, res.status, contentType, res.url || '/api/health'),
        );
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('HTML')) {
      throw err;
    }
    // Non-fatal if health check encountered transient network conditions; proceed to upload
  }
}

export function fetchBackendHealth(): Promise<BackendHealthResponse> {
  return fetchJson<BackendHealthResponse>('/api/health');
}

export function fetchDatasetProfile(): Promise<DatasetProfile> {
  return fetchJson<DatasetProfile>('/api/dataset/profile');
}

export function fetchModulesReadiness(): Promise<ModulesReadinessResponse> {
  return fetchJson<ModulesReadinessResponse>('/api/modules/readiness');
}

export function fetchDatasetPreview(params: {
  page: number;
  pageSize: number;
  search: string;
}): Promise<DatasetPreviewResponse> {
  const qs = new URLSearchParams({
    page: String(params.page),
    page_size: String(params.pageSize),
    search: params.search,
  });
  return fetchJson<DatasetPreviewResponse>(`/api/dataset/preview?${qs.toString()}`);
}

export async function clearActiveDataset(): Promise<void> {
  await fetchJson<{ cleared: boolean }>('/api/dataset', { method: 'DELETE' });
}

function sendSinglePartUpload(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ profile?: DatasetProfile; payloadTooLarge?: boolean }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/dataset/upload');
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 95));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status === 413) {
        resolve({ payloadTooLarge: true });
        return;
      }

      const contentType = xhr.getResponseHeader('content-type') || '';
      const responseUrl = xhr.responseURL || '/api/dataset/upload';
      const rawText = xhr.responseText || '';

      try {
        const profile = parseApiPayload<DatasetProfile>(
          rawText,
          xhr.status,
          contentType,
          responseUrl,
        );
        if (onProgress) onProgress(100);
        resolve({ profile });
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading CSV to the Python backend.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('CSV upload timed out waiting for the Python backend.'));
    };

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

async function uploadChunkedCsv(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<DatasetProfile> {
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));
  const initRes = await fetchJson<{ uploadId: string }>('/api/dataset/upload/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: file.name,
      fileSizeBytes: file.size,
      totalChunks,
    }),
  });

  for (let idx = 0; idx < totalChunks; idx++) {
    const start = idx * CHUNK_SIZE_BYTES;
    const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
    const slice = file.slice(start, end);

    const form = new FormData();
    form.append('uploadId', initRes.uploadId);
    form.append('chunkIndex', String(idx));
    form.append('chunk', slice, `chunk_${idx}.bin`);

    await fetchJson<{ uploadId: string; chunkIndex: number; bytesWritten: number }>(
      '/api/dataset/upload/chunk',
      {
        method: 'POST',
        body: form,
      },
    );

    if (onProgress) {
      const pct = Math.min(95, Math.round(((idx + 1) / totalChunks) * 95));
      onProgress(pct);
    }
  }

  const profile = await fetchJson<DatasetProfile>('/api/dataset/upload/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uploadId: initRes.uploadId }),
  });

  if (onProgress) onProgress(100);
  return profile;
}

export async function uploadDatasetCsv(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<DatasetProfile> {
  // Ensure any reverse-proxy auth token / cookie check is settled on GET before POST
  await warmProxySessionBeforeUpload();

  if (file.size > SINGLE_UPLOAD_LIMIT_BYTES) {
    return uploadChunkedCsv(file, onProgress);
  }

  const result = await sendSinglePartUpload(file, onProgress);
  if (result.payloadTooLarge) {
    return uploadChunkedCsv(file, onProgress);
  }
  if (!result.profile) {
    throw new Error('Dataset upload finished without returning a dataset profile.');
  }
  return result.profile;
}

// Module 1: Booking Overview Exploratory Analytics
export function fetchBookingOverview(): Promise<BookingOverviewAnalytics> {
  return fetchJson<BookingOverviewAnalytics>('/api/modules/overview');
}

// Module 2: Cancellation Prediction
export function trainCancellationModel(payload: {
  algorithm: 'xgboost' | 'random_forest' | 'logistic_regression';
  testSize: number;
  maxRows: number | null;
}): Promise<CancellationTrainResult> {
  return fetchJson<CancellationTrainResult>('/api/modules/cancellation-prediction/train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLatestCancellation(): Promise<{
  hasResult: boolean;
  result: CancellationTrainResult | null;
}> {
  return fetchJson('/api/modules/cancellation-prediction/latest');
}

export function predictSingleBooking(
  inputs: Record<string, string | number>,
): Promise<CancellationPredictionResult> {
  return fetchJson<CancellationPredictionResult>('/api/modules/cancellation-prediction/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inputs }),
  });
}

// Module 3: Demand Forecasting
export function runDemandForecasting(payload: {
  granularity: 'weekly' | 'monthly';
  horizonPeriods: number;
  algorithm: 'xgboost' | 'random_forest' | 'ridge';
}): Promise<DemandForecastResult> {
  return fetchJson<DemandForecastResult>('/api/modules/demand-forecasting/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLatestForecasting(): Promise<{
  hasResult: boolean;
  result: DemandForecastResult | null;
}> {
  return fetchJson('/api/modules/demand-forecasting/latest');
}

// Module 4: Customer Segmentation
export function runCustomerSegmentation(payload: {
  nClusters: number;
  maxSampleRows: number;
}): Promise<CustomerSegmentationResult> {
  return fetchJson<CustomerSegmentationResult>('/api/modules/customer-segmentation/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLatestSegmentation(): Promise<{
  hasResult: boolean;
  result: CustomerSegmentationResult | null;
}> {
  return fetchJson('/api/modules/customer-segmentation/latest');
}

// Module 5: Anomaly Detection
export function runAnomalyDetection(payload: {
  algorithm: 'isolation_forest' | 'lof';
  contamination: number;
  maxSampleRows: number;
}): Promise<AnomalyDetectionResult> {
  return fetchJson<AnomalyDetectionResult>('/api/modules/anomaly-detection/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLatestAnomalies(): Promise<{
  hasResult: boolean;
  result: AnomalyDetectionResult | null;
}> {
  return fetchJson('/api/modules/anomaly-detection/latest');
}

// Module 6: Algorithm Performance Lab
export function runPerformanceLab(payload: {
  testSize: number;
  maxRows: number | null;
}): Promise<PerformanceLabResult> {
  return fetchJson<PerformanceLabResult>('/api/modules/performance-lab/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLatestBenchmark(): Promise<{
  hasResult: boolean;
  result: PerformanceLabResult | null;
}> {
  return fetchJson('/api/modules/performance-lab/latest');
}
