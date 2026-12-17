import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { ValidationReport } from '../../types/analytics';

interface ValidationSummaryProps {
  validation: ValidationReport;
}

export const ValidationSummary: React.FC<ValidationSummaryProps> = ({ validation }) => {
  return (
    <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-800/70">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-100">
            Dataset Validation & Schema Integrity
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Verified against standard Kaggle Hotel Booking Demand schema (32 expected features)
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap">
          Matched {validation.matchedExpectedCount} / {validation.expectedColumnCount} columns
        </div>
      </div>

      <div className="divide-y divide-slate-800/60">
        {validation.checks.map((check) => (
          <div
            key={check.id}
            className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
          >
            <div className="flex items-center gap-2.5">
              {check.status === 'passed' && (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              )}
              {check.status === 'warning' && (
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              )}
              {check.status === 'failed' && (
                <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
              )}
              <span className="text-sm font-medium text-slate-200">{check.label}</span>
            </div>
            <div className="text-xs text-slate-400 sm:text-right">{check.detail}</div>
          </div>
        ))}
      </div>

      {validation.warnings.length > 0 && (
        <div className="pt-4 border-t border-slate-800/70 space-y-1.5">
          <div className="text-xs font-semibold text-amber-300">
            Validation Notes
          </div>
          <ul className="space-y-1 text-xs text-slate-400">
            {validation.warnings.map((warn) => (
              <li key={warn} className="flex items-start gap-2">
                <span className="text-amber-400" aria-hidden="true">
                  ·
                </span>
                <span>{warn}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
