import { ChevronLeft, ChevronRight } from "lucide-react";

const PaginationControls = ({
  pagination,
  loading = false,
  onPageChange,
  compact = false,
  className = "",
}) => {
  if (!pagination || (pagination.totalPages || 0) <= 1) {
    return null;
  }

  const {
    currentPage = 1,
    totalPages = 1,
    totalItems = 0,
    hasPreviousPage = currentPage > 1,
    hasNextPage = currentPage < totalPages,
  } = pagination;

  return (
    <nav
      aria-label="Pagination"
      className={`flex items-center justify-between gap-2 ${
        compact ? "pt-1.5" : "px-2 py-2 border-t border-[var(--border-subtle)]"
      } ${className}`}
    >
      <button
        type="button"
        disabled={!hasPreviousPage || loading}
        onClick={() => hasPreviousPage && !loading && onPageChange?.(currentPage - 1)}
        aria-label="Previous page"
        className={`inline-flex items-center gap-1 rounded-lg btn-secondary font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
          compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-1.5 text-xs"
        }`}
      >
        <ChevronLeft className="w-3.5 h-3.5" strokeWidth={2} />
        <span>Prev</span>
      </button>

      <span className="text-[11px] font-medium text-[var(--text-secondary)] tabular-nums text-center">
        Page {currentPage} of {totalPages}
        {!compact && totalItems > 0 ? ` (${totalItems})` : ""}
      </span>

      <button
        type="button"
        disabled={!hasNextPage || loading}
        onClick={() => hasNextPage && !loading && onPageChange?.(currentPage + 1)}
        aria-label="Next page"
        className={`inline-flex items-center gap-1 rounded-lg btn-secondary font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
          compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-1.5 text-xs"
        }`}
      >
        <span>Next</span>
        <ChevronRight className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </nav>
  );
};

export default PaginationControls;
