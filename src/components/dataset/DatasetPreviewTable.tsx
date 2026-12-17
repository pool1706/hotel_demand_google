import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { fetchDatasetPreview } from '../../services/api';
import type { DatasetPreviewResponse } from '../../types/analytics';
import { formatInteger } from '../../utils/datasetFormatters';

interface DatasetPreviewTableProps {
  filename: string;
}

export const DatasetPreviewTable: React.FC<DatasetPreviewTableProps> = ({ filename }) => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [searchInput, setSearchInput] = useState('');
  const [committedSearch, setCommittedSearch] = useState('');
  const [preview, setPreview] = useState<DatasetPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
    setSearchInput('');
    setCommittedSearch('');
  }, [filename]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchDatasetPreview({ page, pageSize, search: committedSearch })
      .then((data) => {
        if (!cancelled) {
          setPreview(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load dataset preview.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [filename, page, pageSize, committedSearch]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setCommittedSearch(searchInput);
  };

  return (
    <section className="bg-[#0D1424] border border-slate-800/80 rounded-xl overflow-hidden">
      <div className="p-5 border-b border-slate-800/80 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-100">
            Dataset Preview
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            {preview
              ? `${formatInteger(preview.filteredRows)} matching row(s) of ${formatInteger(preview.totalRows)} total`
              : 'Loading records from FastAPI...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search any cell..."
                aria-label="Search dataset rows"
                className="w-44 sm:w-56 pl-8 pr-3 py-1.5 text-xs bg-[#090E1B] border border-slate-700/80 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 bg-[#141F36] border border-slate-700/80 hover:bg-slate-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              Search
            </button>
          </form>

          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Rows</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPage(1);
                setPageSize(Number(e.target.value));
              }}
              className="bg-[#090E1B] border border-slate-700/80 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option value={15}>15</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
        </div>
      </div>

      {error && (
        <div className="p-6 text-sm text-rose-300 bg-rose-950/20">{error}</div>
      )}

      {!error && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 bg-[#0A101E] text-xs font-mono text-slate-400">
                <th className="py-3 px-3 whitespace-nowrap">#</th>
                {(preview?.columns ?? []).map((col) => (
                  <th key={col} className="py-3 px-3 whitespace-nowrap font-medium">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
              {loading && !preview ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-400">
                    Loading CSV rows...
                  </td>
                </tr>
              ) : preview && preview.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(1, preview.columns.length + 1)}
                    className="py-10 px-4 text-center text-slate-400 font-sans"
                  >
                    No rows matched "{committedSearch}".
                  </td>
                </tr>
              ) : (
                (preview?.rows ?? []).map((row, idx) => (
                  <tr
                    key={`${row.__rowIndex ?? idx}`}
                    className="hover:bg-[#111B30] transition-colors"
                  >
                    <td className="py-2 px-3 text-slate-500 whitespace-nowrap">
                      {String(row.__rowIndex ?? idx + 1)}
                    </td>
                    {(preview?.columns ?? []).map((col) => {
                      const val = row[col];
                      return (
                        <td
                          key={col}
                          className="py-2 px-3 whitespace-nowrap max-w-[200px] truncate text-slate-200"
                          title={val == null ? 'NULL' : String(val)}
                        >
                          {val == null ? (
                            <span className="text-amber-400/70">NULL</span>
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {preview && (
        <div className="px-5 py-3.5 border-t border-slate-800/80 bg-[#0A101E] flex items-center justify-between gap-4 text-xs text-slate-400">
          <span className="font-mono tabular-nums">
            Page {preview.page} of {formatInteger(preview.totalPages)}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={preview.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700/80 bg-[#0D1424] text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={preview.page >= preview.totalPages || loading}
              onClick={() => setPage((p) => Math.min(preview.totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700/80 bg-[#0D1424] text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
