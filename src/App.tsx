import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { BookingOverviewPage } from './pages/BookingOverviewPage';
import { CancellationPredictionPage } from './pages/CancellationPredictionPage';
import { DemandForecastingPage } from './pages/DemandForecastingPage';
import { CustomerSegmentationPage } from './pages/CustomerSegmentationPage';
import { AnomalyDetectionPage } from './pages/AnomalyDetectionPage';
import { AlgorithmPerformanceLabPage } from './pages/AlgorithmPerformanceLabPage';
import {
  clearActiveDataset,
  fetchBackendHealth,
  fetchDatasetProfile,
  uploadDatasetCsv,
} from './services/api';
import type { DatasetProfile, ModuleId } from './types/analytics';

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('booking-overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [datasetProfile, setDatasetProfile] = useState<DatasetProfile | null>(null);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isInitializingBackend, setIsInitializingBackend] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadWorkspaceState = useCallback(async () => {
    try {
      const health = await fetchBackendHealth();
      if (health.status === 'initializing') {
        setIsInitializingBackend(true);
        setBackendError(null);
        setIsLoadingInitial(false);
        return;
      }
      if (health.status === 'error') {
        setIsInitializingBackend(false);
        setBackendError(health.detail || 'Python FastAPI backend failed to start.');
        setIsLoadingInitial(false);
        return;
      }

      setIsInitializingBackend(false);
      setBackendError(null);
      const profileData = await fetchDatasetProfile();
      setDatasetProfile(profileData);
    } catch (err) {
      setIsInitializingBackend(false);
      setBackendError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Python FastAPI backend.',
      );
    } finally {
      setIsLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspaceState();
  }, [loadWorkspaceState]);

  useEffect(() => {
    if (!isInitializingBackend) return;
    const timer = window.setInterval(() => {
      loadWorkspaceState();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isInitializingBackend, loadWorkspaceState]);

  const handleUploadFile = async (file: File) => {
    setUploadError(null);
    setIsUploading(true);
    setUploadProgress(0);
    setActiveModule('booking-overview');

    try {
      const profile = await uploadDatasetCsv(file, (pct) => setUploadProgress(pct));
      setDatasetProfile(profile);
      setBackendError(null);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to upload and validate CSV file.',
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleClearDataset = async () => {
    try {
      await clearActiveDataset();
      setDatasetProfile({ hasDataset: false, columns: [], missingAnalysis: [] });
      setUploadError(null);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to clear active dataset.',
      );
    }
  };

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'booking-overview':
        return (
          <BookingOverviewPage
            datasetProfile={datasetProfile}
            isLoadingInitial={isLoadingInitial}
            isUploading={isUploading}
            uploadProgress={uploadProgress}
            uploadError={uploadError}
            onDismissError={() => setUploadError(null)}
            onUploadFile={handleUploadFile}
          />
        );
      case 'cancellation-prediction':
        return (
          <CancellationPredictionPage
            datasetProfile={datasetProfile}
            onNavigateToOverview={() => setActiveModule('booking-overview')}
          />
        );
      case 'demand-forecasting':
        return (
          <DemandForecastingPage
            datasetProfile={datasetProfile}
            onNavigateToOverview={() => setActiveModule('booking-overview')}
          />
        );
      case 'customer-segmentation':
        return (
          <CustomerSegmentationPage
            datasetProfile={datasetProfile}
            onNavigateToOverview={() => setActiveModule('booking-overview')}
          />
        );
      case 'anomaly-detection':
        return (
          <AnomalyDetectionPage
            datasetProfile={datasetProfile}
            onNavigateToOverview={() => setActiveModule('booking-overview')}
          />
        );
      case 'algorithm-performance-lab':
        return (
          <AlgorithmPerformanceLabPage
            datasetProfile={datasetProfile}
            onNavigateToOverview={() => setActiveModule('booking-overview')}
          />
        );
    }
  };

  return (
    <div className="min-h-screen flex bg-[#070B14] text-slate-100">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        datasetProfile={datasetProfile}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeModule={activeModule}
          datasetProfile={datasetProfile}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onUploadFile={handleUploadFile}
          onClearDataset={handleClearDataset}
          isUploading={isUploading}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-hidden">
          {isInitializingBackend && (
            <div className="mb-6 rounded-xl border border-cyan-500/30 bg-cyan-950/20 px-5 py-4 flex items-center gap-3">
              <Loader2 className="h-5 w-5 text-cyan-400 animate-spin shrink-0" />
              <div className="text-xs text-cyan-200">
                Initializing Python FastAPI ML backend (Pandas, NumPy, Scikit-learn, XGBoost)...
              </div>
            </div>
          )}

          {backendError && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-amber-500/40 bg-amber-950/30 px-5 py-4 flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-amber-200">
                    Backend Connection Notice
                  </div>
                  <p className="text-xs text-amber-300/90">{backendError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadWorkspaceState}
                className="text-xs font-medium text-amber-200 hover:text-white underline whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {renderActiveModule()}
        </main>
      </div>
    </div>
  );
}
