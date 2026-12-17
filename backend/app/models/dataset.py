from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel


class ValidationCheck(BaseModel):
    id: str
    label: str
    status: Literal["passed", "warning", "failed"]
    detail: str


class ValidationReport(BaseModel):
    schemaStatus: Literal["valid", "partial", "non_standard"]
    isValidHotelSchema: bool
    expectedColumnCount: int
    matchedExpectedCount: int
    missingExpectedColumns: list[str]
    extraColumns: list[str]
    checks: list[ValidationCheck]
    warnings: list[str]
    errors: list[str]


class NumericStats(BaseModel):
    min: Optional[float] = None
    max: Optional[float] = None
    mean: Optional[float] = None
    median: Optional[float] = None
    std: Optional[float] = None


class ColumnInspection(BaseModel):
    name: str
    pandasDtype: str
    inferredKind: Literal["numeric", "categorical", "temporal", "boolean"]
    isExpectedHotelColumn: bool
    nonNullCount: int
    missingCount: int
    missingPercent: float
    uniqueCount: int
    sampleValues: list[str]
    numericStats: Optional[NumericStats] = None


class MissingColumnStat(BaseModel):
    column: str
    missingCount: int
    missingPercent: float
    presentCount: int


class DuplicateAnalysis(BaseModel):
    exactDuplicateRows: int
    uniqueRows: int
    duplicatePercent: float
    completeRows: int
    completeRowsPercent: float
    rowsWithMissing: int


class CategoryBreakdownItem(BaseModel):
    label: str
    count: int
    percent: float


class DatasetStatistics(BaseModel):
    rowCount: int
    columnCount: int
    totalCells: int
    totalMissingCells: int
    missingCellsPercent: float
    memoryUsageMb: float
    numericColumnCount: int
    categoricalColumnCount: int
    temporalColumnCount: int
    booleanColumnCount: int
    hotelDistribution: list[CategoryBreakdownItem]
    cancellationSummary: Optional[dict[str, Any]] = None
    arrivalYearRange: Optional[dict[str, int]] = None


class DatasetProfileResponse(BaseModel):
    hasDataset: bool
    filename: Optional[str] = None
    fileSizeBytes: Optional[int] = None
    uploadedAt: Optional[str] = None
    encoding: Optional[str] = None
    validation: Optional[ValidationReport] = None
    statistics: Optional[DatasetStatistics] = None
    columns: list[ColumnInspection] = []
    missingAnalysis: list[MissingColumnStat] = []
    duplicates: Optional[DuplicateAnalysis] = None


class DatasetPreviewResponse(BaseModel):
    filename: str
    page: int
    pageSize: int
    totalRows: int
    filteredRows: int
    totalPages: int
    columns: list[str]
    rows: list[dict[str, Any]]
