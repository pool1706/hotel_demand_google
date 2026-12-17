import React, { useRef, useState } from 'react';
import { UploadCloud, FileSpreadsheet, AlertCircle } from 'lucide-react';

interface CsvUploadZoneProps {
  onUploadFile: (file: File) => void;
  isUploading: boolean;
  uploadProgress: number;
  errorMessage: string | null;
  onDismissError: () => void;
}

export const CsvUploadZone: React.FC<CsvUploadZoneProps> = ({
  onUploadFile,
  isUploading,
  uploadProgress,
  errorMessage,
  onDismissError,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isUploading) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isUploading) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      onUploadFile(dropped);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      onUploadFile(selected);
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed p-8 sm:p-10 transition-colors ${
          isDragOver
            ? 'border-cyan-400 bg-[#101E38]'
            : 'border-slate-700/90 bg-[#0D1424] hover:border-slate-600'
        }`}
      >
        <div className="max-w-xl mx-auto text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#131F36] border border-slate-700/70 text-cyan-400">
            <UploadCloud className="h-6 w-6" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Upload Kaggle Hotel Booking Demand Dataset
            </h2>
            <p className="text-sm text-slate-400">
              Drop <span className="font-mono text-slate-200">hotel_bookings.csv</span>{' '}
              (~119,390 records, 32 features) here or browse your filesystem. Validation,
              dtype inspection, and profiling run directly in Python Pandas.
            </p>
          </div>

          {isUploading ? (
            <div className="max-w-sm mx-auto space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs text-slate-300 font-mono tabular-nums">
                <span>
                  {uploadProgress < 100
                    ? 'Uploading CSV to FastAPI...'
                    : 'Running Pandas schema & statistical profiling...'}
                </span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
              <input
                ref={inputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleInputChange}
                className="hidden"
                aria-label="Choose hotel_bookings.csv file"
              />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Select CSV File</span>
              </button>
              <span className="text-xs text-slate-500">
                UTF-8 or Latin-1 · Comma-delimited .csv
              </span>
            </div>
          )}
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-5 py-4 flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-rose-200">
                Dataset Validation Failed
              </div>
              <p className="text-xs text-rose-300/90 leading-relaxed">{errorMessage}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="text-xs font-medium text-rose-300 hover:text-rose-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-rose-400"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};
