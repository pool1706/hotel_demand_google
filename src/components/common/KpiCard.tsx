import React from 'react';

interface KpiCardProps {
  label: string;
  value: string;
  detail?: string;
  accent?: 'default' | 'cyan' | 'emerald' | 'amber';
}

const ACCENT_VALUE_CLASS: Record<NonNullable<KpiCardProps['accent']>, string> = {
  default: 'text-slate-100',
  cyan: 'text-cyan-300',
  emerald: 'text-emerald-400',
  amber: 'text-amber-300',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  detail,
  accent = 'default',
}) => {
  return (
    <div className="bg-[#0D1424] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
      <div className="text-xs font-medium text-slate-400">{label}</div>
      <div
        className={`mt-2 text-2xl font-semibold font-mono tabular-nums tracking-tight ${ACCENT_VALUE_CLASS[accent]}`}
      >
        {value}
      </div>
      {detail && <div className="mt-1.5 text-xs text-slate-400">{detail}</div>}
    </div>
  );
};
