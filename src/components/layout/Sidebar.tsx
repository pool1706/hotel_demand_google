import React from 'react';
import {
  LayoutDashboard,
  ShieldAlert,
  TrendingUp,
  Users,
  Radar,
  SlidersHorizontal,
  Database,
  X,
} from 'lucide-react';
import { MODULES } from '../../config/modules';
import type { DatasetProfile, ModuleId } from '../../types/analytics';
import { formatInteger, summarizeValidationLabel } from '../../utils/datasetFormatters';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  datasetProfile: DatasetProfile | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const MODULE_ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  'booking-overview': LayoutDashboard,
  'cancellation-prediction': ShieldAlert,
  'demand-forecasting': TrendingUp,
  'customer-segmentation': Users,
  'anomaly-detection': Radar,
  'algorithm-performance-lab': SlidersHorizontal,
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  datasetProfile,
  mobileOpen,
  onCloseMobile,
}) => {
  const hasDataset = Boolean(datasetProfile?.hasDataset);
  const validationMeta = summarizeValidationLabel(datasetProfile?.validation);

  const navContent = (
    <div className="flex h-full flex-col bg-[#0B1120] border-r border-slate-800/80 w-[276px]">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-cyan-500 text-white">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="M3 21h18" />
              <path d="M5 21V7l7-4 7 4v14" />
              <path d="M9 17v-4" />
              <path d="M12 17v-6" />
              <path d="M15 17v-3" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-semibold tracking-tight text-slate-100 truncate">
              Hotel Demand
            </div>
            <div className="text-xs text-cyan-400/90 font-medium truncate">
              Intelligence Lab
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Analytical Modules" className="flex-1 overflow-y-auto px-3 py-5 space-y-1.5">
        <div className="px-3 pb-2 text-xs font-medium text-slate-500">
          Analytical Modules
        </div>
        {MODULES.map((mod, idx) => {
          const Icon = MODULE_ICONS[mod.id];
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => {
                onSelectModule(mod.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                isActive
                  ? 'bg-[#122038] text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-300 border border-transparent hover:bg-[#10182C] hover:text-slate-100'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-cyan-400' : 'text-slate-400'
                }`}
              />
              <span className="truncate whitespace-nowrap">
                {idx + 1}. {mod.title}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 bg-[#090E1B]">
        <div className="flex items-start gap-2.5">
          <Database
            className={`h-4 w-4 mt-0.5 shrink-0 ${
              hasDataset ? 'text-cyan-400' : 'text-slate-500'
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-slate-400">Active Dataset</div>
            {hasDataset && datasetProfile?.statistics ? (
              <>
                <div
                  className="text-xs font-mono text-slate-100 truncate mt-0.5"
                  title={datasetProfile.filename}
                >
                  {datasetProfile.filename}
                </div>
                <div className="text-xs text-slate-400 font-mono tabular-nums mt-1">
                  {formatInteger(datasetProfile.statistics.rowCount)} rows ·{' '}
                  {datasetProfile.statistics.columnCount} cols
                </div>
                <div
                  className={`text-xs font-medium mt-1 ${
                    validationMeta.tone === 'valid'
                      ? 'text-emerald-400'
                      : validationMeta.tone === 'warning'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {validationMeta.label}
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 mt-0.5">
                No CSV loaded. Upload hotel_bookings.csv in Booking Overview.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{navContent}</div>
        </div>
      )}
    </>
  );
};
