import React, { useRef } from 'react';
import { Menu, Upload, Trash2 } from 'lucide-react';
import { getModuleById } from '../../config/modules';
import type { DatasetProfile, ModuleId } from '../../types/analytics';
import { formatInteger } from '../../utils/datasetFormatters';

interface TopBarProps {
  activeModule: ModuleId;
  datasetProfile: DatasetProfile | null;
  onOpenMobileMenu: () => void;
  onUploadFile: (file: File) => void;
  onClearDataset: () => void;
  isUploading: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeModule,
  datasetProfile,
  onOpenMobileMenu,
  onUploadFile,
  onClearDataset,
  isUploading,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentModule = getModuleById(activeModule);
  const hasDataset = Boolean(datasetProfile?.hasDataset);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  return (
    <header className="h-16 shrink-0 bg-[#0A101E] border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 whitespace-nowrap shrink-0">
            Hotel Demand Intelligence
          </span>
          <span className="hidden sm:inline text-slate-600 shrink-0" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-slate-100 truncate whitespace-nowrap">
            {currentModule.title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {hasDataset && datasetProfile?.statistics && (
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums mr-1 whitespace-nowrap">
            <span className="text-slate-200">{datasetProfile.filename}</span>
            <span aria-hidden="true">·</span>
            <span>{formatInteger(datasetProfile.statistics.rowCount)} records</span>
          </div>
        )}

        {hasDataset && (
          <button
            type="button"
            onClick={onClearDataset}
            disabled={isUploading}
            aria-label="Clear Dataset"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-medium text-slate-300 border border-slate-700/80 bg-[#0F172A] hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-cyan-400"
          >
            <Trash2 className="h-3.5 w-3.5 text-slate-400" />
            <span className="hidden sm:inline">Clear Dataset</span>
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload CSV dataset file"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{isUploading ? 'Processing...' : hasDataset ? 'Replace CSV' : 'Upload CSV'}</span>
        </button>
      </div>
    </header>
  );
};
