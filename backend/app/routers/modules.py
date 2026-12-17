from __future__ import annotations

from typing import Any, Literal, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.core.state import dataset_store
from app.services.ml_service import (
    MLValidationError,
    compute_booking_overview,
    predict_single_cancellation,
    run_anomaly_detection,
    run_customer_segmentation,
    run_demand_forecasting,
    run_performance_lab,
    train_cancellation_model,
)

router = APIRouter(prefix="/api/modules", tags=["modules"])

MODULE_REQUIREMENTS: dict[str, list[str]] = {
    "cancellation-prediction": [
        "is_canceled",
        "lead_time",
        "hotel",
        "adr",
        "deposit_type",
        "market_segment",
    ],
    "demand-forecasting": [
        "arrival_date_year",
        "arrival_date_month",
        "arrival_date_day_of_month",
        "hotel",
        "stays_in_weekend_nights",
        "stays_in_week_nights",
    ],
    "customer-segmentation": [
        "lead_time",
        "adr",
        "stays_in_weekend_nights",
        "stays_in_week_nights",
        "total_of_special_requests",
        "customer_type",
    ],
    "anomaly-detection": [
        "adr",
        "lead_time",
        "adults",
        "stays_in_week_nights",
        "booking_changes",
    ],
    "algorithm-performance-lab": [
        "is_canceled",
        "lead_time",
        "adr",
        "market_segment",
    ],
}


def _require_active_df():
    session = dataset_store.get_session()
    if session is None:
        raise HTTPException(
            status_code=400,
            detail="No active dataset loaded. Upload hotel_bookings.csv in Booking Overview first.",
        )
    return session


class CancellationTrainRequest(BaseModel):
    algorithm: Literal["xgboost", "random_forest", "logistic_regression"] = "xgboost"
    testSize: float = Field(0.2, ge=0.1, le=0.4)
    maxRows: Optional[int] = Field(60000, ge=500, le=250000)


class CancellationPredictRequest(BaseModel):
    inputs: dict[str, Any]


class DemandForecastRequest(BaseModel):
    granularity: Literal["weekly", "monthly"] = "weekly"
    horizonPeriods: int = Field(8, ge=2, le=24)
    algorithm: Literal["xgboost", "random_forest", "ridge"] = "xgboost"


class SegmentationRequest(BaseModel):
    nClusters: int = Field(4, ge=2, le=8)
    maxSampleRows: int = Field(30000, ge=100, le=150000)


class AnomalyRequest(BaseModel):
    algorithm: Literal["isolation_forest", "lof"] = "isolation_forest"
    contamination: float = Field(0.02, ge=0.005, le=0.15)
    maxSampleRows: int = Field(40000, ge=100, le=150000)


class PerformanceLabRequest(BaseModel):
    testSize: float = Field(0.2, ge=0.1, le=0.4)
    maxRows: Optional[int] = Field(30000, ge=500, le=150000)


@router.get("/readiness")
def get_modules_readiness() -> dict:
    session = dataset_store.get_session()
    if session is None:
        return {
            "hasDataset": False,
            "modules": {
                module_id: {
                    "implemented": True,
                    "datasetReady": False,
                    "presentColumns": [],
                    "missingColumns": cols,
                }
                for module_id, cols in MODULE_REQUIREMENTS.items()
            },
        }

    available_cols = set(session.df.columns)
    result = {}
    for module_id, required in MODULE_REQUIREMENTS.items():
        present = [c for c in required if c in available_cols]
        missing = [c for c in required if c not in available_cols]
        result[module_id] = {
            "implemented": True,
            "datasetReady": len(missing) == 0,
            "presentColumns": present,
            "missingColumns": missing,
        }

    return {"hasDataset": True, "modules": result}


@router.get("/overview")
def get_booking_overview() -> dict:
    session = _require_active_df()
    cached = dataset_store.get_artifact("overview")
    if cached is not None:
        return cached
    overview = compute_booking_overview(session.df)
    dataset_store.set_artifact("overview", overview)
    return overview


@router.post("/cancellation-prediction/train")
def train_cancellation(req: CancellationTrainRequest) -> dict:
    session = _require_active_df()
    try:
        result, artifact = train_cancellation_model(
            df=session.df,
            algorithm=req.algorithm,
            test_size=req.testSize,
            max_rows=req.maxRows,
        )
    except MLValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dataset_store.set_artifact("cancellation_model", artifact)
    dataset_store.set_artifact("cancellation_result", result)
    return result


@router.get("/cancellation-prediction/latest")
def get_latest_cancellation() -> dict:
    _require_active_df()
    cached = dataset_store.get_artifact("cancellation_result")
    return {"hasResult": cached is not None, "result": cached}


@router.post("/cancellation-prediction/predict")
def predict_cancellation(req: CancellationPredictRequest) -> dict:
    _require_active_df()
    artifact = dataset_store.get_artifact("cancellation_model")
    if artifact is None:
        raise HTTPException(
            status_code=400,
            detail="Train a cancellation model first before running booking risk predictions.",
        )
    return predict_single_cancellation(artifact, req.inputs)


@router.post("/demand-forecasting/run")
def run_forecasting(req: DemandForecastRequest) -> dict:
    session = _require_active_df()
    try:
        result = run_demand_forecasting(
            df=session.df,
            granularity=req.granularity,
            horizon_periods=req.horizonPeriods,
            algorithm=req.algorithm,
        )
    except MLValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dataset_store.set_artifact("forecasting_result", result)
    return result


@router.get("/demand-forecasting/latest")
def get_latest_forecasting() -> dict:
    _require_active_df()
    cached = dataset_store.get_artifact("forecasting_result")
    return {"hasResult": cached is not None, "result": cached}


@router.post("/customer-segmentation/run")
def run_segmentation(req: SegmentationRequest) -> dict:
    session = _require_active_df()
    try:
        result = run_customer_segmentation(
            df=session.df,
            n_clusters=req.nClusters,
            max_sample_rows=req.maxSampleRows,
        )
    except MLValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dataset_store.set_artifact("segmentation_result", result)
    return result


@router.get("/customer-segmentation/latest")
def get_latest_segmentation() -> dict:
    _require_active_df()
    cached = dataset_store.get_artifact("segmentation_result")
    return {"hasResult": cached is not None, "result": cached}


@router.post("/anomaly-detection/run")
def run_anomalies(req: AnomalyRequest) -> dict:
    session = _require_active_df()
    try:
        result = run_anomaly_detection(
            df=session.df,
            algorithm=req.algorithm,
            contamination=req.contamination,
            max_sample_rows=req.maxSampleRows,
        )
    except MLValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dataset_store.set_artifact("anomaly_result", result)
    return result


@router.get("/anomaly-detection/latest")
def get_latest_anomalies() -> dict:
    _require_active_df()
    cached = dataset_store.get_artifact("anomaly_result")
    return {"hasResult": cached is not None, "result": cached}


@router.post("/performance-lab/run")
def run_benchmark(req: PerformanceLabRequest) -> dict:
    session = _require_active_df()
    try:
        result = run_performance_lab(
            df=session.df,
            test_size=req.testSize,
            max_rows=req.maxRows,
        )
    except MLValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dataset_store.set_artifact("performance_lab_result", result)
    return result


@router.get("/performance-lab/latest")
def get_latest_benchmark() -> dict:
    _require_active_df()
    cached = dataset_store.get_artifact("performance_lab_result")
    return {"hasResult": cached is not None, "result": cached}
