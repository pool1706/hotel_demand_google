from __future__ import annotations

import io
import math
from pathlib import Path
from typing import Any, Optional

import numpy as np
import pandas as pd

EXPECTED_HOTEL_COLUMNS: list[str] = [
    "hotel",
    "is_canceled",
    "lead_time",
    "arrival_date_year",
    "arrival_date_month",
    "arrival_date_week_number",
    "arrival_date_day_of_month",
    "stays_in_weekend_nights",
    "stays_in_week_nights",
    "adults",
    "children",
    "babies",
    "meal",
    "country",
    "market_segment",
    "distribution_channel",
    "is_repeated_guest",
    "previous_cancellations",
    "previous_bookings_not_canceled",
    "reserved_room_type",
    "assigned_room_type",
    "booking_changes",
    "deposit_type",
    "agent",
    "company",
    "days_in_waiting_list",
    "customer_type",
    "adr",
    "required_car_parking_spaces",
    "total_of_special_requests",
    "reservation_status",
    "reservation_status_date",
]

CORE_HOTEL_COLUMNS: list[str] = [
    "hotel",
    "is_canceled",
    "lead_time",
    "arrival_date_year",
    "arrival_date_month",
    "adr",
    "market_segment",
    "customer_type",
]

TEMPORAL_COLUMN_HINTS = {
    "reservation_status_date",
    "arrival_date_year",
    "arrival_date_month",
    "arrival_date_week_number",
    "arrival_date_day_of_month",
}

BOOLEAN_COLUMN_HINTS = {
    "is_canceled",
    "is_repeated_guest",
}


class DatasetValidationError(ValueError):
    """Raised when an uploaded file fails structural CSV validation."""


def _safe_float(val: Any, digits: int = 4) -> Optional[float]:
    if val is None:
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    return round(num, digits)


def _safe_cell_value(val: Any) -> Any:
    if val is None or pd.isna(val):
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating, float)):
        num = float(val)
        return None if not math.isfinite(num) else num
    if isinstance(val, (np.bool_, bool)):
        return bool(val)
    return str(val)


def _normalize_dataframe_columns(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty or len(df.index) == 0:
        raise DatasetValidationError(
            "The CSV file has column headers but contains zero booking records."
        )

    if len(df.columns) < 2:
        raise DatasetValidationError(
            "CSV must contain at least 2 columns. Verify that the delimiter is a comma (,)."
        )

    seen: dict[str, int] = {}
    cleaned_cols: list[str] = []
    for idx, col in enumerate(df.columns):
        base = str(col).strip() or f"column_{idx + 1}"
        if base in seen:
            seen[base] += 1
            cleaned_cols.append(f"{base}_{seen[base]}")
        else:
            seen[base] = 1
            cleaned_cols.append(base)
    df.columns = cleaned_cols
    return df


def _validate_filename(filename: str) -> None:
    lower_name = (filename or "").lower()
    if lower_name and not lower_name.endswith(".csv"):
        raise DatasetValidationError(
            "Unsupported file format. Please upload a valid .csv file."
        )


def parse_csv_file(file_path: Path, filename: str) -> tuple[pd.DataFrame, str]:
    _validate_filename(filename)

    if not file_path.exists():
        raise DatasetValidationError("Uploaded CSV temporary file was not found.")

    file_size = file_path.stat().st_size
    if file_size == 0:
        raise DatasetValidationError("The uploaded CSV file is empty.")

    with file_path.open("rb") as fh:
        sample = fh.read(min(file_size, 262_144))

    if len(sample.strip()) == 0:
        raise DatasetValidationError("The uploaded CSV file contains only whitespace.")

    candidate_encodings: list[str] = []
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            sample.decode(enc)
            candidate_encodings.append(enc)
        except UnicodeDecodeError:
            continue

    if not candidate_encodings:
        raise DatasetValidationError(
            "Unable to decode the file as UTF-8 or Latin-1 CSV text."
        )

    last_decode_error: Optional[Exception] = None
    for used_encoding in candidate_encodings:
        try:
            df = pd.read_csv(
                file_path,
                encoding=used_encoding,
                low_memory=False,
                keep_default_na=True,
                na_values=["NULL", "null", "NA", "N/A"],
            )
            return _normalize_dataframe_columns(df), used_encoding
        except UnicodeDecodeError as exc:
            last_decode_error = exc
            continue
        except pd.errors.EmptyDataError as exc:
            raise DatasetValidationError(
                "The CSV file contains no header or data rows."
            ) from exc
        except pd.errors.ParserError as exc:
            raise DatasetValidationError(
                f"Malformed CSV syntax: {str(exc).strip()}"
            ) from exc
        except DatasetValidationError:
            raise
        except Exception as exc:
            raise DatasetValidationError(f"Failed to parse CSV: {str(exc)}") from exc

    raise DatasetValidationError(
        f"Unable to decode the CSV file ({last_decode_error or 'encoding error'})."
    )


def parse_csv_bytes(raw_bytes: bytes, filename: str) -> tuple[pd.DataFrame, str]:
    if not raw_bytes or len(raw_bytes.strip()) == 0:
        raise DatasetValidationError("The uploaded CSV file is empty.")

    _validate_filename(filename)

    decoded_text: Optional[str] = None
    used_encoding = "utf-8"
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            decoded_text = raw_bytes.decode(encoding)
            used_encoding = encoding
            break
        except UnicodeDecodeError:
            continue

    if decoded_text is None:
        raise DatasetValidationError(
            "Unable to decode the file as UTF-8 or Latin-1 CSV text."
        )

    try:
        df = pd.read_csv(
            io.StringIO(decoded_text),
            low_memory=False,
            keep_default_na=True,
            na_values=["NULL", "null", "NA", "N/A"],
        )
    except pd.errors.EmptyDataError as exc:
        raise DatasetValidationError("The CSV file contains no header or data rows.") from exc
    except pd.errors.ParserError as exc:
        raise DatasetValidationError(
            f"Malformed CSV syntax: {str(exc).strip()}"
        ) from exc
    except Exception as exc:
        raise DatasetValidationError(f"Failed to parse CSV: {str(exc)}") from exc

    return _normalize_dataframe_columns(df), used_encoding


def _infer_column_kind(col_name: str, series: pd.Series) -> str:
    if col_name in BOOLEAN_COLUMN_HINTS:
        return "boolean"
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if col_name == "reservation_status_date" or pd.api.types.is_datetime64_any_dtype(series):
        return "temporal"
    if pd.api.types.is_numeric_dtype(series):
        unique_non_null = series.dropna().unique()
        if len(unique_non_null) <= 2 and set(unique_non_null).issubset({0, 1, 0.0, 1.0}):
            return "boolean"
        return "numeric"
    if col_name in TEMPORAL_COLUMN_HINTS:
        return "temporal"
    return "categorical"


def build_validation_report(df: pd.DataFrame) -> dict[str, Any]:
    cols = list(df.columns)
    col_set = set(cols)
    expected_set = set(EXPECTED_HOTEL_COLUMNS)

    matched_expected = [c for c in EXPECTED_HOTEL_COLUMNS if c in col_set]
    missing_expected = [c for c in EXPECTED_HOTEL_COLUMNS if c not in col_set]
    extra_columns = [c for c in cols if c not in expected_set]
    missing_core = [c for c in CORE_HOTEL_COLUMNS if c not in col_set]

    row_count = int(len(df.index))
    is_valid_hotel_schema = len(missing_core) == 0 and len(missing_expected) == 0

    if len(missing_expected) == 0:
        schema_status = "valid"
    elif len(missing_core) == 0 or len(matched_expected) >= 8:
        schema_status = "partial"
    else:
        schema_status = "non_standard"

    warnings: list[str] = []
    errors: list[str] = []

    if missing_core:
        warnings.append(
            f"Missing core hotel booking columns: {', '.join(missing_core)}."
        )
    if missing_expected and not missing_core:
        warnings.append(
            f"Missing {len(missing_expected)} optional Kaggle schema column(s): {', '.join(missing_expected[:6])}"
            + ("..." if len(missing_expected) > 6 else ".")
        )
    if extra_columns:
        warnings.append(
            f"Detected {len(extra_columns)} additional non-standard column(s): {', '.join(extra_columns[:5])}"
            + ("..." if len(extra_columns) > 5 else ".")
        )

    dup_count = int(df.duplicated().sum())
    if dup_count > 0:
        dup_pct = round((dup_count / row_count) * 100, 2)
        warnings.append(
            f"Detected {dup_count:,} exact duplicate row(s) ({dup_pct}% of records)."
        )

    checks = [
        {
            "id": "csv_syntax",
            "label": "CSV Parsing & Delimiter Integrity",
            "status": "passed",
            "detail": f"Parsed {row_count:,} records across {len(cols)} columns.",
        },
        {
            "id": "hotel_schema",
            "label": "Kaggle Hotel Booking Schema Match",
            "status": (
                "passed"
                if len(missing_expected) == 0
                else ("warning" if len(matched_expected) >= 8 else "failed")
            ),
            "detail": (
                f"Matched {len(matched_expected)} of {len(EXPECTED_HOTEL_COLUMNS)} standard hotel_bookings.csv columns."
            ),
        },
        {
            "id": "target_variable",
            "label": "Cancellation Target Field (is_canceled)",
            "status": "passed" if "is_canceled" in col_set else "warning",
            "detail": (
                "Binary target column 'is_canceled' verified."
                if "is_canceled" in col_set
                else "Column 'is_canceled' not found; supervised cancellation models require this target."
            ),
        },
        {
            "id": "temporal_fields",
            "label": "Arrival Temporal Columns",
            "status": (
                "passed"
                if {"arrival_date_year", "arrival_date_month"}.issubset(col_set)
                else "warning"
            ),
            "detail": (
                "Arrival year and month fields present for demand forecasting."
                if {"arrival_date_year", "arrival_date_month"}.issubset(col_set)
                else "Arrival date fields incomplete for time-series aggregation."
            ),
        },
        {
            "id": "numeric_pricing",
            "label": "Rate & Lead-Time Numeric Features",
            "status": (
                "passed"
                if {"adr", "lead_time"}.issubset(col_set)
                and pd.api.types.is_numeric_dtype(df["adr"])
                and pd.api.types.is_numeric_dtype(df["lead_time"])
                else "warning"
            ),
            "detail": (
                "Continuous features 'adr' and 'lead_time' validated as numeric."
                if {"adr", "lead_time"}.issubset(col_set)
                and pd.api.types.is_numeric_dtype(df["adr"])
                and pd.api.types.is_numeric_dtype(df["lead_time"])
                else "Expected numeric features 'adr' or 'lead_time' are missing or non-numeric."
            ),
        },
    ]

    return {
        "schemaStatus": schema_status,
        "isValidHotelSchema": is_valid_hotel_schema,
        "expectedColumnCount": len(EXPECTED_HOTEL_COLUMNS),
        "matchedExpectedCount": len(matched_expected),
        "missingExpectedColumns": missing_expected,
        "extraColumns": extra_columns,
        "checks": checks,
        "warnings": warnings,
        "errors": errors,
    }


def profile_dataframe(
    df: pd.DataFrame,
    filename: str,
    file_size_bytes: int,
    uploaded_at: str,
    encoding: str,
) -> dict[str, Any]:
    row_count = int(len(df.index))
    col_count = int(len(df.columns))
    total_cells = row_count * col_count
    expected_set = set(EXPECTED_HOTEL_COLUMNS)

    na_counts = df.isna().sum()
    total_missing_cells = int(na_counts.sum())
    missing_cells_percent = round(
        (total_missing_cells / total_cells) * 100, 3
    ) if total_cells > 0 else 0.0

    columns_inspection: list[dict[str, Any]] = []
    missing_analysis: list[dict[str, Any]] = []

    kind_counts = {"numeric": 0, "categorical": 0, "temporal": 0, "boolean": 0}

    for col in df.columns:
        series = df[col]
        missing_count = int(na_counts[col])
        non_null_count = row_count - missing_count
        missing_pct = round((missing_count / row_count) * 100, 3) if row_count > 0 else 0.0
        unique_count = int(series.nunique(dropna=True))
        inferred_kind = _infer_column_kind(col, series)
        kind_counts[inferred_kind] += 1

        non_null_vals = series.dropna()
        sample_values = [
            str(_safe_cell_value(v)) for v in non_null_vals.head(3).tolist()
        ]

        numeric_stats = None
        if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(series):
            if non_null_count > 0:
                numeric_stats = {
                    "min": _safe_float(series.min()),
                    "max": _safe_float(series.max()),
                    "mean": _safe_float(series.mean()),
                    "median": _safe_float(series.median()),
                    "std": _safe_float(series.std()),
                }

        columns_inspection.append(
            {
                "name": col,
                "pandasDtype": str(series.dtype),
                "inferredKind": inferred_kind,
                "isExpectedHotelColumn": col in expected_set,
                "nonNullCount": non_null_count,
                "missingCount": missing_count,
                "missingPercent": missing_pct,
                "uniqueCount": unique_count,
                "sampleValues": sample_values,
                "numericStats": numeric_stats,
            }
        )

        if missing_count > 0:
            missing_analysis.append(
                {
                    "column": col,
                    "missingCount": missing_count,
                    "missingPercent": missing_pct,
                    "presentCount": non_null_count,
                }
            )

    missing_analysis.sort(key=lambda item: item["missingCount"], reverse=True)

    exact_dups = int(df.duplicated().sum())
    unique_rows = row_count - exact_dups
    dup_pct = round((exact_dups / row_count) * 100, 2) if row_count > 0 else 0.0
    rows_with_missing = int(df.isna().any(axis=1).sum())
    complete_rows = row_count - rows_with_missing
    complete_rows_pct = round((complete_rows / row_count) * 100, 2) if row_count > 0 else 0.0

    duplicates = {
        "exactDuplicateRows": exact_dups,
        "uniqueRows": unique_rows,
        "duplicatePercent": dup_pct,
        "completeRows": complete_rows,
        "completeRowsPercent": complete_rows_pct,
        "rowsWithMissing": rows_with_missing,
    }

    hotel_distribution: list[dict[str, Any]] = []
    if "hotel" in df.columns:
        vc = df["hotel"].dropna().astype(str).value_counts()
        for label, count in vc.items():
            cnt = int(count)
            hotel_distribution.append(
                {
                    "label": str(label),
                    "count": cnt,
                    "percent": round((cnt / row_count) * 100, 2) if row_count > 0 else 0.0,
                }
            )

    cancellation_summary = None
    if "is_canceled" in df.columns:
        canceled_series = pd.to_numeric(df["is_canceled"], errors="coerce").dropna()
        if len(canceled_series) > 0:
            canceled_count = int((canceled_series == 1).sum())
            not_canceled_count = int((canceled_series == 0).sum())
            total_labeled = canceled_count + not_canceled_count
            if total_labeled > 0:
                cancellation_summary = {
                    "canceledCount": canceled_count,
                    "notCanceledCount": not_canceled_count,
                    "cancellationRatePercent": round((canceled_count / total_labeled) * 100, 2),
                }

    arrival_year_range = None
    if "arrival_date_year" in df.columns:
        years = pd.to_numeric(df["arrival_date_year"], errors="coerce").dropna()
        if len(years) > 0:
            arrival_year_range = {
                "minYear": int(years.min()),
                "maxYear": int(years.max()),
            }

    memory_mb = round(float(df.memory_usage(deep=True).sum()) / (1024 * 1024), 2)

    statistics = {
        "rowCount": row_count,
        "columnCount": col_count,
        "totalCells": total_cells,
        "totalMissingCells": total_missing_cells,
        "missingCellsPercent": missing_cells_percent,
        "memoryUsageMb": memory_mb,
        "numericColumnCount": kind_counts["numeric"],
        "categoricalColumnCount": kind_counts["categorical"],
        "temporalColumnCount": kind_counts["temporal"],
        "booleanColumnCount": kind_counts["boolean"],
        "hotelDistribution": hotel_distribution,
        "cancellationSummary": cancellation_summary,
        "arrivalYearRange": arrival_year_range,
    }

    validation = build_validation_report(df)

    return {
        "hasDataset": True,
        "filename": filename,
        "fileSizeBytes": file_size_bytes,
        "uploadedAt": uploaded_at,
        "encoding": encoding,
        "validation": validation,
        "statistics": statistics,
        "columns": columns_inspection,
        "missingAnalysis": missing_analysis,
        "duplicates": duplicates,
    }


def query_preview(
    df: pd.DataFrame,
    filename: str,
    page: int = 1,
    page_size: int = 25,
    search: str = "",
) -> dict[str, Any]:
    page = max(1, page)
    page_size = max(1, min(100, page_size))
    total_rows = int(len(df.index))

    filtered_df = df
    term = search.strip()
    if term:
        # Vectorized case-insensitive substring match across stringified columns
        mask = pd.Series(False, index=df.index)
        for col in df.columns:
            col_str = df[col].astype(str)
            mask = mask | col_str.str.contains(term, case=False, na=False, regex=False)
        filtered_df = df.loc[mask]

    filtered_rows = int(len(filtered_df.index))
    total_pages = max(1, math.ceil(filtered_rows / page_size))
    safe_page = min(page, total_pages)
    start = (safe_page - 1) * page_size
    end = start + page_size

    slice_df = filtered_df.iloc[start:end]
    records: list[dict[str, Any]] = []
    for row_idx, row in slice_df.iterrows():
        record: dict[str, Any] = {"__rowIndex": int(row_idx) + 1}
        for col in df.columns:
            record[col] = _safe_cell_value(row[col])
        records.append(record)

    return {
        "filename": filename,
        "page": safe_page,
        "pageSize": page_size,
        "totalRows": total_rows,
        "filteredRows": filtered_rows,
        "totalPages": total_pages,
        "columns": list(df.columns),
        "rows": records,
    }
