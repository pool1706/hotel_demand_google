import React from 'react';
import { ArrowRight, Database, Cpu } from 'lucide-react';
import type { ModuleConfig } from '../../config/modules';

interface EmptyModuleStateProps {
  module: ModuleConfig;
  onNavigateToOverview: () => void;
}

export const EmptyModuleState: React.FC<EmptyModuleStateProps> = ({
  module,
  onNavigateToOverview,
}) => {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6 border-b border-slate-800/70">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-medium text-cyan-400">
              {module.subtitle}
            </div>
            <h2 className="font-display text-2xl font-semibold text-slate-100">
              {module.title}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {module.objective}
            </p>
          </div>
          <div className="shrink-0">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 bg-[#121C31] border border-slate-700/70 rounded-lg px-3 py-2 whitespace-nowrap">
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              <span>Awaiting Dataset Upload</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-200">
              Python ML Operations
            </h3>
            <ul className="space-y-2.5 text-sm text-slate-400">
              {module.plannedMethods.map((method) => (
                <li key={method} className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{method}</span>
                </li>
              ))}
            </ul>
            <div className="pt-2 text-xs text-slate-400">
              <span className="text-slate-300 font-medium">Computed Output: </span>
              {module.targetOutput}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-200">
              Dataset Prerequisite
            </h3>
            <div className="space-y-3 text-sm text-slate-400">
              <div className="flex items-start gap-2.5 text-amber-300">
                <Database className="h-4 w-4 mt-0.5 shrink-0" />
                <span>
                  Upload <span className="font-mono text-slate-200">hotel_bookings.csv</span>{' '}
                  in Booking Overview to unlock real Python ML training and analysis for this module.
                </span>
              </div>
              <div className="text-xs text-slate-400 leading-relaxed">
                Required features:{' '}
                <span className="font-mono text-slate-300">
                  {module.requiredColumns.join(', ')}
                </span>
              </div>
              <button
                type="button"
                onClick={onNavigateToOverview}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <span>Go to Booking Overview</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
