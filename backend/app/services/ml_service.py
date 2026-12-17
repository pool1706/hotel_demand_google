from __future__ import annotations

import math
import time
from typing import Any, Optional

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    IsolationForest,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
    silhouette_score,
)
from sklearn.model_selection import train_test_split
from sklearn.neighbors import LocalOutlierFactor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier
from xgboost import XGBClassifier, XGBRegressor


class MLValidationError(ValueError):
    """Raised when dataset prerequisites for an ML pipeline are not met."""


MONTH_NAME_TO_NUM: dict[str, int] = {
    "january": 1,
    "february": 2,
    "march": 3,
    "april": 4,
    "may": 5,
    "june": 6,
    "july": 7,
    "august": 8,
    "september": 9,
    "october": 10,
    "november": 11,
    "december": 12,
}

LEAKAGE_COLUMNS = {"reservation_status", "reservation_status_date"}
EXCLUDED_TARGET_AND_LEAKAGE = {"is_canceled"} | LEAKAGE_COLUMNS

CANCELLATION_CANDIDATE_NUMERIC = [
    "lead_time",
    "arrival_date_year",
    "arrival_date_week_number",
    "arrival_date_day_of_month",
    "stays_in_weekend_nights",
    "stays_in_week_nights",
    "adults",
    "children",
    "babies",
    "is_repeated_guest",
    "previous_cancellations",
    "previous_bookings_not_canceled",
    "booking_changes",
    "days_in_waiting_list",
    "adr",
    "required_car_parking_spaces",
    "total_of_special_requests",
]

CANCELLATION_CANDIDATE_CATEGORICAL = [
    "hotel",
    "arrival_date_month",
    "meal",
    "market_segment",
    "distribution_channel",
    "reserved_room_type",
    "assigned_room_type",
    "deposit_type",
    "customer_type",
]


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


def _require_columns(df: pd.DataFrame, required: list[str], context: str) -> None:
    missing = [col for col in required if col not in df.columns]
    if missing:
        raise MLValidationError(
            f"{context} requires column(s): {', '.join(missing)}. "
            f"Check your uploaded CSV schema."
        )


# ---------------------------------------------------------------------------
# 1. Exploratory Booking Overview Analytics (Pandas + NumPy)
# ---------------------------------------------------------------------------


def compute_booking_overview(df: pd.DataFrame) -> dict[str, Any]:
    monthly_series: list[dict[str, Any]] = []
    if {"arrival_date_year", "arrival_date_month"}.issubset(df.columns):
        temp = df.copy()
        temp["_month_num"] = (
            temp["arrival_date_month"]
            .astype(str)
            .str.strip()
            .str.lower()
            .map(MONTH_NAME_TO_NUM)
        )
        temp["_year_num"] = pd.to_numeric(temp["arrival_date_year"], errors="coerce")
        temp = temp.dropna(subset=["_month_num", "_year_num"])

        if len(temp) > 0:
            temp["_month_num"] = temp["_month_num"].astype(int)
            temp["_year_num"] = temp["_year_num"].astype(int)
            temp["_period"] = (
                temp["_year_num"].astype(str)
                + "-"
                + temp["_month_num"].astype(str).str.zfill(2)
            )

            grouped = temp.groupby(["_year_num", "_month_num", "_period"], as_index=False)
            agg_rows: list[dict[str, Any]] = []
            for (year_val, month_val, period_str), grp in grouped:
                total = int(len(grp))
                canceled = (
                    int((pd.to_numeric(grp["is_canceled"], errors="coerce") == 1).sum())
                    if "is_canceled" in grp.columns
                    else 0
                )
                active = total - canceled
                mean_adr = (
                    _safe_float(pd.to_numeric(grp["adr"], errors="coerce").mean(), 2)
                    if "adr" in grp.columns
                    else None
                )
                city_count = (
                    int((grp["hotel"].astype(str) == "City Hotel").sum())
                    if "hotel" in grp.columns
                    else 0
                )
                resort_count = (
                    int((grp["hotel"].astype(str) == "Resort Hotel").sum())
                    if "hotel" in grp.columns
                    else 0
                )
                agg_rows.append(
                    {
                        "period": period_str,
                        "year": int(year_val),
                        "month": int(month_val),
                        "totalBookings": total,
                        "activeBookings": active,
                        "canceledBookings": canceled,
                        "cancellationRate": round((canceled / total) * 100, 2)
                        if total > 0
                        else 0.0,
                        "meanAdr": mean_adr,
                        "cityHotel": city_count,
                        "resortHotel": resort_count,
                    }
                )
            agg_rows.sort(key=lambda r: (r["year"], r["month"]))
            monthly_series = agg_rows

    market_segments: list[dict[str, Any]] = []
    if "market_segment" in df.columns:
        seg_df = df.copy()
        seg_df["_seg"] = seg_df["market_segment"].fillna("Unknown").astype(str)
        for seg_name, grp in seg_df.groupby("_seg"):
            cnt = int(len(grp))
            cancel_rate = None
            if "is_canceled" in grp.columns:
                c_series = pd.to_numeric(grp["is_canceled"], errors="coerce").dropna()
                if len(c_series) > 0:
                    cancel_rate = round(float((c_series == 1).mean() * 100), 2)
            mean_adr = None
            if "adr" in grp.columns:
                mean_adr = _safe_float(
                    pd.to_numeric(grp["adr"], errors="coerce").mean(), 2
                )
            mean_lead = None
            if "lead_time" in grp.columns:
                mean_lead = _safe_float(
                    pd.to_numeric(grp["lead_time"], errors="coerce").mean(), 1
                )
            market_segments.append(
                {
                    "segment": str(seg_name),
                    "bookings": cnt,
                    "sharePercent": round((cnt / len(df)) * 100, 2) if len(df) > 0 else 0.0,
                    "cancellationRate": cancel_rate,
                    "meanAdr": mean_adr,
                    "meanLeadTime": mean_lead,
                }
            )
        market_segments.sort(key=lambda r: r["bookings"], reverse=True)

    adr_stats = None
    if "adr" in df.columns:
        adr_vals = pd.to_numeric(df["adr"], errors="coerce").dropna()
        if len(adr_vals) > 0:
            adr_stats = {
                "mean": _safe_float(adr_vals.mean(), 2),
                "median": _safe_float(adr_vals.median(), 2),
                "p95": _safe_float(np.percentile(adr_vals, 95), 2),
                "min": _safe_float(adr_vals.min(), 2),
                "max": _safe_float(adr_vals.max(), 2),
            }

    lead_time_bins: list[dict[str, Any]] = []
    if "lead_time" in df.columns:
        lt_vals = pd.to_numeric(df["lead_time"], errors="coerce").dropna()
        if len(lt_vals) > 0:
            bins = [-1, 7, 30, 90, 180, 365, float("inf")]
            labels = ["0-7d", "8-30d", "31-90d", "91-180d", "181-365d", "365d+"]
            bucketed = pd.cut(lt_vals, bins=bins, labels=labels)
            counts = bucketed.value_counts().reindex(labels, fill_value=0)
            for label, cnt in counts.items():
                lead_time_bins.append(
                    {
                        "bucket": str(label),
                        "bookings": int(cnt),
                    }
                )

    return {
        "monthlySeries": monthly_series,
        "marketSegments": market_segments,
        "adrStats": adr_stats,
        "leadTimeBins": lead_time_bins,
    }


# ---------------------------------------------------------------------------
# 2. Cancellation Prediction (Scikit-learn & XGBoost Classification)
# ---------------------------------------------------------------------------


def _prepare_classification_data(
    df: pd.DataFrame,
    max_rows: Optional[int] = None,
) -> tuple[pd.DataFrame, pd.Series, list[str], list[str]]:
    _require_columns(df, ["is_canceled"], "Cancellation Prediction")

    work = df.copy()
    work["_target"] = pd.to_numeric(work["is_canceled"], errors="coerce")
    work = work.dropna(subset=["_target"])
    work["_target"] = work["_target"].astype(int)
    work = work[work["_target"].isin([0, 1])]

    if len(work) < 20:
        raise MLValidationError(
            "At least 20 valid binary records for 'is_canceled' (0/1) are required."
        )
    if work["_target"].nunique() < 2:
        raise MLValidationError(
            "Target column 'is_canceled' contains only a single class; both 0 and 1 are required."
        )

    if max_rows is not None and len(work) > max_rows:
        work, _ = train_test_split(
            work,
            train_size=max_rows,
            stratify=work["_target"],
            random_state=42,
        )

    num_cols = [c for c in CANCELLATION_CANDIDATE_NUMERIC if c in work.columns]
    cat_cols = [c for c in CANCELLATION_CANDIDATE_CATEGORICAL if c in work.columns]

    # Fallback if custom CSV has other columns
    if not num_cols and not cat_cols:
        for c in work.columns:
            if c in EXCLUDED_TARGET_AND_LEAKAGE or c == "_target":
                continue
            if pd.api.types.is_numeric_dtype(work[c]):
                num_cols.append(c)
            elif work[c].nunique(dropna=True) <= 50:
                cat_cols.append(c)

    if not num_cols and not cat_cols:
        raise MLValidationError("No usable predictor columns found in dataset.")

    for c in num_cols:
        work[c] = pd.to_numeric(work[c], errors="coerce")
    for c in cat_cols:
        work[c] = work[c].fillna("Missing").astype(str)

    X = work[num_cols + cat_cols]
    y = work["_target"]
    return X, y, num_cols, cat_cols


def _build_preprocessor(num_cols: list[str], cat_cols: list[str], scale_numeric: bool) -> ColumnTransformer:
    num_steps: list[tuple[str, Any]] = [("imputer", SimpleImputer(strategy="median"))]
    if scale_numeric:
        num_steps.append(("scaler", StandardScaler()))

    transformers: list[tuple[str, Any, list[str]]] = []
    if num_cols:
        transformers.append(("num", Pipeline(num_steps), num_cols))
    if cat_cols:
        transformers.append(
            (
                "cat",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        (
                            "ohe",
                            OneHotEncoder(
                                handle_unknown="ignore",
                                max_categories=20,
                                sparse_output=False,
                            ),
                        ),
                    ]
                ),
                cat_cols,
            )
        )
    return ColumnTransformer(transformers=transformers, remainder="drop")


def _extract_feature_importances(
    pipeline: Pipeline,
    num_cols: list[str],
    cat_cols: list[str],
) -> list[dict[str, Any]]:
    pre: ColumnTransformer = pipeline.named_steps["preprocessor"]
    clf = pipeline.named_steps["classifier"]

    feature_names: list[str] = []
    if num_cols:
        feature_names.extend(num_cols)
    if cat_cols and "cat" in pre.named_transformers_:
        ohe: OneHotEncoder = pre.named_transformers_["cat"].named_steps["ohe"]
        feature_names.extend([str(n) for n in ohe.get_feature_names_out(cat_cols)])

    if hasattr(clf, "feature_importances_"):
        raw_scores = np.asarray(clf.feature_importances_, dtype=float)
    elif hasattr(clf, "coef_"):
        raw_scores = np.abs(np.asarray(clf.coef_, dtype=float)).ravel()
    else:
        return []

    total = float(raw_scores.sum()) if float(raw_scores.sum()) > 0 else 1.0
    items = []
    for name, score in zip(feature_names, raw_scores):
        items.append(
            {
                "feature": name,
                "importance": round(float(score / total), 5),
            }
        )
    items.sort(key=lambda x: x["importance"], reverse=True)
    return items[:12]


def _sample_roc_points(y_true: np.ndarray, y_prob: np.ndarray, max_points: int = 35) -> list[dict[str, float]]:
    fpr, tpr, _ = roc_curve(y_true, y_prob)
    if len(fpr) > max_points:
        indices = np.linspace(0, len(fpr) - 1, max_points, dtype=int)
        fpr = fpr[indices]
        tpr = tpr[indices]
    return [
        {"fpr": round(float(x), 4), "tpr": round(float(y), 4)}
        for x, y in zip(fpr, tpr)
    ]


def train_cancellation_model(
    df: pd.DataFrame,
    algorithm: str = "xgboost",
    test_size: float = 0.2,
    max_rows: Optional[int] = 60000,
) -> tuple[dict[str, Any], dict[str, Any]]:
    X, y, num_cols, cat_cols = _prepare_classification_data(df, max_rows=max_rows)

    min_class_count = int(y.value_counts().min())
    stratify_arg = y if min_class_count >= 2 else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=42, stratify=stratify_arg
    )

    algo_key = algorithm.lower()
    if algo_key == "xgboost":
        clf = XGBClassifier(
            n_estimators=120,
            max_depth=6,
            learning_rate=0.1,
            subsample=0.85,
            colsample_bytree=0.85,
            eval_metric="logloss",
            n_jobs=-1,
            random_state=42,
        )
        algo_label = "XGBoost Classifier"
        scale_num = False
    elif algo_key == "random_forest":
        clf = RandomForestClassifier(
            n_estimators=100,
            max_depth=14,
            min_samples_leaf=3,
            n_jobs=-1,
            random_state=42,
        )
        algo_label = "Random Forest Classifier"
        scale_num = False
    elif algo_key == "logistic_regression":
        clf = LogisticRegression(max_iter=600, random_state=42)
        algo_label = "Logistic Regression"
        scale_num = True
    else:
        raise MLValidationError(f"Unsupported classification algorithm: {algorithm}")

    preprocessor = _build_preprocessor(num_cols, cat_cols, scale_numeric=scale_num)
    pipeline = Pipeline([("preprocessor", preprocessor), ("classifier", clf)])

    t0 = time.perf_counter()
    pipeline.fit(X_train, y_train)
    train_sec = round(time.perf_counter() - t0, 3)

    y_pred = pipeline.predict(X_test)
    y_prob = pipeline.predict_proba(X_test)[:, 1]

    cm = confusion_matrix(y_test, y_pred, labels=[0, 1])
    tn, fp, fn, tp = int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1])

    # Build real default option lists from dataset for interactive simulator
    categorical_choices: dict[str, list[str]] = {}
    for c in ["hotel", "market_segment", "deposit_type", "customer_type", "arrival_date_month", "meal"]:
        if c in X.columns:
            categorical_choices[c] = [
                str(v) for v in X[c].value_counts().head(12).index.tolist()
            ]

    numeric_defaults: dict[str, float] = {}
    for c in num_cols:
        med = X[c].median()
        numeric_defaults[c] = round(float(med), 2) if pd.notna(med) else 0.0

    roc_auc_val = _safe_float(roc_auc_score(y_test, y_prob), 4)
    result = {
        "algorithm": algo_key,
        "algorithmLabel": algo_label,
        "trainingTimeSeconds": train_sec,
        "rowsUsed": int(len(X)),
        "trainRows": int(len(X_train)),
        "testRows": int(len(X_test)),
        "positiveRatePercent": _safe_float(y.mean() * 100, 2) or 0.0,
        "excludedLeakageColumns": sorted(list(LEAKAGE_COLUMNS & set(df.columns))),
        "featureCount": len(num_cols) + len(cat_cols),
        "metrics": {
            "accuracy": _safe_float(accuracy_score(y_test, y_pred), 4) or 0.0,
            "precision": _safe_float(precision_score(y_test, y_pred, zero_division=0), 4) or 0.0,
            "recall": _safe_float(recall_score(y_test, y_pred, zero_division=0), 4) or 0.0,
            "f1Score": _safe_float(f1_score(y_test, y_pred, zero_division=0), 4) or 0.0,
            "rocAuc": roc_auc_val if roc_auc_val is not None else 0.5,
        },
        "confusionMatrix": {
            "tn": tn,
            "fp": fp,
            "fn": fn,
            "tp": tp,
        },
        "rocCurve": _sample_roc_points(y_test.to_numpy(), y_prob),
        "featureImportances": _extract_feature_importances(pipeline, num_cols, cat_cols),
        "simulatorSchema": {
            "categoricalChoices": categorical_choices,
            "numericDefaults": numeric_defaults,
        },
    }

    artifact = {
        "pipeline": pipeline,
        "numCols": num_cols,
        "catCols": cat_cols,
        "numericDefaults": numeric_defaults,
        "categoricalDefaults": {
            c: str(X[c].mode().iloc[0]) if len(X[c].mode()) > 0 else "Missing"
            for c in cat_cols
        },
        "algorithmLabel": algo_label,
    }
    return result, artifact


def predict_single_cancellation(artifact: dict[str, Any], inputs: dict[str, Any]) -> dict[str, Any]:
    num_cols: list[str] = artifact["numCols"]
    cat_cols: list[str] = artifact["catCols"]
    row: dict[str, Any] = {}

    for c in num_cols:
        raw = inputs.get(c, artifact["numericDefaults"].get(c, 0.0))
        try:
            row[c] = float(raw)
        except (TypeError, ValueError):
            row[c] = artifact["numericDefaults"].get(c, 0.0)

    for c in cat_cols:
        raw = inputs.get(c, artifact["categoricalDefaults"].get(c, "Missing"))
        row[c] = str(raw) if raw is not None else "Missing"

    input_df = pd.DataFrame([row])
    prob = float(artifact["pipeline"].predict_proba(input_df)[0, 1])
    pred = 1 if prob >= 0.5 else 0

    risk_band = "Low Risk"
    if prob >= 0.65:
        risk_band = "High Risk"
    elif prob >= 0.35:
        risk_band = "Moderate Risk"

    return {
        "algorithmLabel": artifact["algorithmLabel"],
        "cancellationProbability": round(prob, 4),
        "cancellationPercent": round(prob * 100, 2),
        "predictedClass": pred,
        "predictedLabel": "Likely Canceled" if pred == 1 else "Likely Honored",
        "riskBand": risk_band,
    }


# ---------------------------------------------------------------------------
# 3. Demand Forecasting (Temporal Aggregation + Lag/Seasonal Regression)
# ---------------------------------------------------------------------------


def run_demand_forecasting(
    df: pd.DataFrame,
    granularity: str = "weekly",
    horizon_periods: int = 8,
    algorithm: str = "xgboost",
) -> dict[str, Any]:
    _require_columns(
        df,
        ["arrival_date_year", "arrival_date_month", "arrival_date_day_of_month"],
        "Demand Forecasting",
    )

    work = df.copy()
    work["_year"] = pd.to_numeric(work["arrival_date_year"], errors="coerce")
    work["_month"] = (
        work["arrival_date_month"]
        .astype(str)
        .str.strip()
        .str.lower()
        .map(MONTH_NAME_TO_NUM)
    )
    work["_day"] = pd.to_numeric(work["arrival_date_day_of_month"], errors="coerce")
    work = work.dropna(subset=["_year", "_month", "_day"])

    if len(work) == 0:
        raise MLValidationError("No valid arrival dates could be parsed from the dataset.")

    work["_date"] = pd.to_datetime(
        dict(
            year=work["_year"].astype(int),
            month=work["_month"].astype(int),
            day=work["_day"].astype(int),
        ),
        errors="coerce",
    )
    work = work.dropna(subset=["_date"])

    if {"stays_in_weekend_nights", "stays_in_week_nights"}.issubset(work.columns):
        wknd = pd.to_numeric(work["stays_in_weekend_nights"], errors="coerce").fillna(0)
        wkdy = pd.to_numeric(work["stays_in_week_nights"], errors="coerce").fillna(0)
        work["_room_nights"] = (wknd + wkdy).clip(lower=0)
    else:
        work["_room_nights"] = 1.0

    freq = "W-MON" if granularity == "weekly" else "MS"
    ts = (
        work.set_index("_date")
        .resample(freq)
        .agg(
            bookings=("_room_nights", "count"),
            room_nights=("_room_nights", "sum"),
        )
        .sort_index()
    )
    # Trim leading/trailing empty periods caused by date edge padding
    ts = ts[ts["bookings"] > 0]

    if len(ts) < 10:
        raise MLValidationError(
            f"Found only {len(ts)} non-empty {granularity} periods. "
            "At least 10 historical periods are required to fit lag forecasting models."
        )

    horizon = max(2, min(horizon_periods, max(2, len(ts) // 4)))

    ts_feat = ts.copy()
    ts_feat["t_index"] = np.arange(len(ts_feat), dtype=float)
    ts_feat["month_num"] = ts_feat.index.month
    ts_feat["sin_m"] = np.sin(2 * np.pi * ts_feat["month_num"] / 12.0)
    ts_feat["cos_m"] = np.cos(2 * np.pi * ts_feat["month_num"] / 12.0)
    ts_feat["lag_1"] = ts_feat["bookings"].shift(1)
    ts_feat["lag_2"] = ts_feat["bookings"].shift(2)
    ts_feat["lag_3"] = ts_feat["bookings"].shift(3)
    ts_feat["roll_3"] = ts_feat["bookings"].shift(1).rolling(3).mean()
    ts_feat = ts_feat.dropna()

    if len(ts_feat) <= horizon + 2:
        horizon = max(2, len(ts_feat) // 3)

    feature_cols = ["t_index", "sin_m", "cos_m", "lag_1", "lag_2", "lag_3", "roll_3"]
    train_df = ts_feat.iloc[:-horizon]
    test_df = ts_feat.iloc[-horizon:]

    algo_key = algorithm.lower()
    if algo_key == "xgboost":
        model = XGBRegressor(
            n_estimators=120,
            max_depth=4,
            learning_rate=0.08,
            random_state=42,
            n_jobs=-1,
        )
        algo_label = "XGBoost Regressor"
    elif algo_key == "random_forest":
        model = RandomForestRegressor(
            n_estimators=120,
            max_depth=8,
            random_state=42,
            n_jobs=-1,
        )
        algo_label = "Random Forest Regressor"
    elif algo_key == "ridge":
        model = Pipeline([("scaler", StandardScaler()), ("reg", Ridge(alpha=1.0))])
        algo_label = "Ridge Regression (Seasonal + Lags)"
    else:
        raise MLValidationError(f"Unsupported forecasting algorithm: {algorithm}")

    t0 = time.perf_counter()
    model.fit(train_df[feature_cols], train_df["bookings"])
    train_sec = round(time.perf_counter() - t0, 3)

    test_preds = np.clip(model.predict(test_df[feature_cols]), a_min=0, a_max=None)
    y_actual = test_df["bookings"].to_numpy(dtype=float)

    mae = _safe_float(mean_absolute_error(y_actual, test_preds), 2) or 0.0
    rmse = _safe_float(math.sqrt(mean_squared_error(y_actual, test_preds)), 2) or 0.0
    non_zero = y_actual > 0
    mape = (
        _safe_float(np.mean(np.abs((y_actual[non_zero] - test_preds[non_zero]) / y_actual[non_zero])) * 100, 2)
        or 0.0
        if np.any(non_zero)
        else 0.0
    )
    r2 = (_safe_float(r2_score(y_actual, test_preds), 4) or 0.0) if len(y_actual) >= 2 else 0.0

    # Refit on full lag history to generate recursive multi-step forecast
    model.fit(ts_feat[feature_cols], ts_feat["bookings"])
    history_values = ts["bookings"].tolist()
    last_date = ts.index[-1]
    last_t = float(ts_feat["t_index"].iloc[-1])

    future_points: list[dict[str, Any]] = []
    step_delta = pd.Timedelta(days=7) if granularity == "weekly" else pd.DateOffset(months=1)
    cur_date = last_date
    for step in range(1, horizon + 1):
        cur_date = cur_date + step_delta
        m_num = cur_date.month
        lag1 = history_values[-1]
        lag2 = history_values[-2]
        lag3 = history_values[-3]
        roll3 = float(np.mean(history_values[-3:]))
        x_row = pd.DataFrame(
            [
                {
                    "t_index": last_t + step,
                    "sin_m": math.sin(2 * math.pi * m_num / 12.0),
                    "cos_m": math.cos(2 * math.pi * m_num / 12.0),
                    "lag_1": lag1,
                    "lag_2": lag2,
                    "lag_3": lag3,
                    "roll_3": roll3,
                }
            ]
        )
        pred_val = max(0.0, float(model.predict(x_row)[0]))
        history_values.append(pred_val)
        future_points.append(
            {
                "period": cur_date.strftime("%Y-%m-%d"),
                "actualBookings": None,
                "predictedBookings": None,
                "forecastBookings": round(pred_val, 1),
            }
        )

    series: list[dict[str, Any]] = []
    test_pred_map = {
        idx.strftime("%Y-%m-%d"): round(float(pred), 1)
        for idx, pred in zip(test_df.index, test_preds)
    }
    for idx, row in ts.iterrows():
        key = idx.strftime("%Y-%m-%d")
        series.append(
            {
                "period": key,
                "actualBookings": int(row["bookings"]),
                "predictedBookings": test_pred_map.get(key),
                "forecastBookings": None,
            }
        )
    series.extend(future_points)

    return {
        "granularity": granularity,
        "algorithm": algo_key,
        "algorithmLabel": algo_label,
        "horizonPeriods": horizon,
        "totalPeriods": int(len(ts)),
        "trainingTimeSeconds": train_sec,
        "metrics": {
            "mae": round(mae, 2),
            "rmse": round(rmse, 2),
            "mapePercent": round(mape, 2),
            "r2": round(r2, 4),
        },
        "series": series,
        "forecastSummary": future_points,
    }


# ---------------------------------------------------------------------------
# 4. Customer Segmentation (K-Means + Elbow + Silhouette + PCA 2D)
# ---------------------------------------------------------------------------


def run_customer_segmentation(
    df: pd.DataFrame,
    n_clusters: int = 4,
    max_sample_rows: int = 30000,
) -> dict[str, Any]:
    candidate_cols = [
        "lead_time",
        "adr",
        "stays_in_weekend_nights",
        "stays_in_week_nights",
        "adults",
        "total_of_special_requests",
        "booking_changes",
        "previous_cancellations",
    ]
    used_cols = [c for c in candidate_cols if c in df.columns]
    if len(used_cols) < 3:
        used_cols = [
            c
            for c in df.columns
            if c not in LEAKAGE_COLUMNS and pd.api.types.is_numeric_dtype(df[c])
        ][:6]

    if len(used_cols) < 2:
        raise MLValidationError(
            "At least 2 numeric behavioral columns are required for customer clustering."
        )

    work = df.copy()
    if len(work) > max_sample_rows:
        work = work.sample(n=max_sample_rows, random_state=42)

    if len(work) <= n_clusters:
        raise MLValidationError(
            f"Dataset has {len(work)} rows, which is too few for {n_clusters} clusters."
        )

    X_raw = work[used_cols].apply(pd.to_numeric, errors="coerce")
    imputer = SimpleImputer(strategy="median")
    scaler = StandardScaler()
    X_imputed = imputer.fit_transform(X_raw)
    X_scaled = scaler.fit_transform(X_imputed)

    t0 = time.perf_counter()

    # Elbow curve for k=2..min(7, n-1)
    max_k = min(7, len(work) - 1)
    elbow: list[dict[str, Any]] = []
    for k in range(2, max_k + 1):
        km_k = KMeans(n_clusters=k, n_init=10, random_state=42)
        km_k.fit(X_scaled)
        elbow.append({"k": k, "inertia": round(float(km_k.inertia_), 2)})

    kmeans = KMeans(n_clusters=n_clusters, n_init=10, random_state=42)
    labels = kmeans.fit_predict(X_scaled)

    # Silhouette score on deterministic subsample up to 8000 points for speed
    sil_size = min(8000, len(X_scaled))
    if sil_size < len(X_scaled):
        rng = np.random.default_rng(42)
        sil_idx = rng.choice(len(X_scaled), size=sil_size, replace=False)
        sil_score = float(silhouette_score(X_scaled[sil_idx], labels[sil_idx]))
    else:
        sil_score = float(silhouette_score(X_scaled, labels))

    pca = PCA(n_components=2, random_state=42)
    coords = pca.fit_transform(X_scaled)
    explained_var = [_safe_float(v * 100, 2) or 0.0 for v in pca.explained_variance_ratio_]

    # Scatter subsample (up to 600 points evenly across clusters)
    scatter_limit = min(600, len(work))
    rng_s = np.random.default_rng(42)
    scatter_idx = rng_s.choice(len(work), size=scatter_limit, replace=False)
    scatter_points = [
        {
            "x": round(float(coords[i, 0]), 3),
            "y": round(float(coords[i, 1]), 3),
            "cluster": int(labels[i]),
            "adr": _safe_float(work.iloc[i]["adr"], 2) if "adr" in work.columns else None,
            "leadTime": _safe_float(work.iloc[i]["lead_time"], 0)
            if "lead_time" in work.columns
            else None,
        }
        for i in scatter_idx
    ]

    work["_cluster"] = labels
    clusters: list[dict[str, Any]] = []
    for cid in range(n_clusters):
        grp = work[work["_cluster"] == cid]
        cnt = int(len(grp))
        mean_adr = (
            _safe_float(pd.to_numeric(grp["adr"], errors="coerce").mean(), 2)
            if "adr" in grp.columns
            else None
        )
        mean_lead = (
            _safe_float(pd.to_numeric(grp["lead_time"], errors="coerce").mean(), 1)
            if "lead_time" in grp.columns
            else None
        )
        mean_nights = None
        if {"stays_in_weekend_nights", "stays_in_week_nights"}.issubset(grp.columns):
            nights = pd.to_numeric(grp["stays_in_weekend_nights"], errors="coerce").fillna(0) + pd.to_numeric(
                grp["stays_in_week_nights"], errors="coerce"
            ).fillna(0)
            mean_nights = _safe_float(nights.mean(), 2)
        mean_req = (
            _safe_float(
                pd.to_numeric(grp["total_of_special_requests"], errors="coerce").mean(),
                2,
            )
            if "total_of_special_requests" in grp.columns
            else None
        )
        cancel_rate = None
        if "is_canceled" in grp.columns:
            c_s = pd.to_numeric(grp["is_canceled"], errors="coerce").dropna()
            if len(c_s) > 0:
                cancel_rate = round(float((c_s == 1).mean() * 100), 2)

        top_segment = None
        if "market_segment" in grp.columns and len(grp) > 0:
            mode_s = grp["market_segment"].dropna().astype(str).mode()
            if len(mode_s) > 0:
                top_segment = str(mode_s.iloc[0])

        clusters.append(
            {
                "clusterId": cid,
                "label": f"Segment {cid + 1}",
                "size": cnt,
                "sharePercent": round((cnt / len(work)) * 100, 2),
                "meanAdr": mean_adr,
                "meanLeadTime": mean_lead,
                "meanStayNights": mean_nights,
                "meanSpecialRequests": mean_req,
                "cancellationRate": cancel_rate,
                "dominantMarketSegment": top_segment,
            }
        )

    elapsed = round(time.perf_counter() - t0, 3)

    return {
        "nClusters": n_clusters,
        "rowsAnalyzed": int(len(work)),
        "featuresUsed": used_cols,
        "silhouetteScore": round(sil_score, 4),
        "pcaExplainedVariancePercent": explained_var,
        "executionTimeSeconds": elapsed,
        "elbowCurve": elbow,
        "clusters": clusters,
        "scatterPoints": scatter_points,
    }


# ---------------------------------------------------------------------------
# 5. Anomaly Detection (Isolation Forest & Local Outlier Factor)
# ---------------------------------------------------------------------------


def run_anomaly_detection(
    df: pd.DataFrame,
    algorithm: str = "isolation_forest",
    contamination: float = 0.02,
    max_sample_rows: int = 40000,
) -> dict[str, Any]:
    candidate_cols = [
        "adr",
        "lead_time",
        "adults",
        "children",
        "babies",
        "stays_in_weekend_nights",
        "stays_in_week_nights",
        "booking_changes",
        "days_in_waiting_list",
        "required_car_parking_spaces",
    ]
    used_cols = [c for c in candidate_cols if c in df.columns]
    if len(used_cols) < 2:
        used_cols = [
            c
            for c in df.columns
            if c not in LEAKAGE_COLUMNS and pd.api.types.is_numeric_dtype(df[c])
        ][:8]

    if len(used_cols) < 2:
        raise MLValidationError(
            "At least 2 numeric columns are required for anomaly detection."
        )

    work = df.copy()
    work["__orig_row"] = np.arange(1, len(work) + 1)
    if len(work) > max_sample_rows:
        work = work.sample(n=max_sample_rows, random_state=42)

    if len(work) < 20:
        raise MLValidationError("At least 20 rows are required for anomaly detection.")

    X_raw = work[used_cols].apply(pd.to_numeric, errors="coerce")
    X_imputed = SimpleImputer(strategy="median").fit_transform(X_raw)
    X_scaled = StandardScaler().fit_transform(X_imputed)

    t0 = time.perf_counter()
    algo_key = algorithm.lower()
    if algo_key == "isolation_forest":
        detector = IsolationForest(
            n_estimators=150,
            contamination=contamination,
            random_state=42,
            n_jobs=-1,
        )
        preds = detector.fit_predict(X_scaled)
        scores = detector.decision_function(X_scaled)
        algo_label = "Isolation Forest"
    elif algo_key == "lof":
        # LOF scales quadratically, cap safely at 20,000 if huge
        if len(work) > 20000:
            work = work.iloc[:20000].copy()
            X_scaled = X_scaled[:20000]
        n_neighbors = min(25, max(5, len(work) // 10))
        detector = LocalOutlierFactor(
            n_neighbors=n_neighbors,
            contamination=contamination,
            n_jobs=-1,
        )
        preds = detector.fit_predict(X_scaled)
        scores = detector.negative_outlier_factor_
        algo_label = "Local Outlier Factor (LOF)"
    else:
        raise MLValidationError(f"Unsupported anomaly detection algorithm: {algorithm}")

    elapsed = round(time.perf_counter() - t0, 3)

    is_anomaly = preds == -1
    anomaly_count = int(is_anomaly.sum())
    normal_count = int((~is_anomaly).sum())

    # Histogram of decision / outlier scores
    hist_counts, hist_edges = np.histogram(scores, bins=16)
    score_histogram = [
        {
            "range": f"{hist_edges[i]:.2f}..{hist_edges[i+1]:.2f}",
            "count": int(hist_counts[i]),
            "isOutlierRegion": bool(hist_edges[i + 1] <= np.percentile(scores, contamination * 100)),
        }
        for i in range(len(hist_counts))
    ]

    work["_anomaly"] = is_anomaly
    work["_score"] = scores

    normal_df = work[~work["_anomaly"]]
    anom_df = work[work["_anomaly"]].sort_values("_score", ascending=True)

    comparison_metrics = []
    for col in [c for c in ["adr", "lead_time", "stays_in_week_nights", "adults", "booking_changes"] if c in work.columns]:
        norm_mean = _safe_float(pd.to_numeric(normal_df[col], errors="coerce").mean(), 2)
        anom_mean = _safe_float(pd.to_numeric(anom_df[col], errors="coerce").mean(), 2)
        anom_max = _safe_float(pd.to_numeric(anom_df[col], errors="coerce").max(), 2)
        comparison_metrics.append(
            {
                "feature": col,
                "normalMean": norm_mean,
                "anomalyMean": anom_mean,
                "anomalyMax": anom_max,
            }
        )

    # Compute threshold hints for human-readable reason flags
    adr_series = pd.to_numeric(work["adr"], errors="coerce").dropna() if "adr" in work.columns else pd.Series(dtype=float)
    lead_series = pd.to_numeric(work["lead_time"], errors="coerce").dropna() if "lead_time" in work.columns else pd.Series(dtype=float)
    adr_p99 = _safe_float(np.percentile(adr_series, 99), 2) if len(adr_series) > 0 else None
    lead_p99 = _safe_float(np.percentile(lead_series, 99), 2) if len(lead_series) > 0 else None

    top_anomalies: list[dict[str, Any]] = []
    for _, row in anom_df.head(25).iterrows():
        flags: list[str] = []
        adr_v = _safe_float(row.get("adr"), 2)
        lead_v = _safe_float(row.get("lead_time"), 0)
        adults_v = _safe_float(row.get("adults"), 0)
        changes_v = _safe_float(row.get("booking_changes"), 0)
        if adr_v is not None and adr_v < 0:
            flags.append("Negative ADR")
        elif adr_v is not None and adr_p99 is not None and adr_v >= adr_p99:
            flags.append("Extreme High ADR")
        if lead_v is not None and lead_p99 is not None and lead_v >= lead_p99:
            flags.append("Extreme Lead Time")
        if adults_v is not None and adults_v == 0:
            flags.append("Zero Adults")
        if changes_v is not None and changes_v >= 5:
            flags.append("High Booking Changes")
        if not flags:
            flags.append("Multivariate Outlier")

        top_anomalies.append(
            {
                "csvRow": int(row["__orig_row"]),
                "hotel": str(row["hotel"]) if "hotel" in row and pd.notna(row["hotel"]) else "—",
                "adr": adr_v,
                "leadTime": lead_v,
                "adults": adults_v,
                "bookingChanges": changes_v,
                "marketSegment": str(row["market_segment"]) if "market_segment" in row and pd.notna(row["market_segment"]) else "—",
                "score": round(float(row["_score"]), 4),
                "reasons": flags,
            }
        )

    return {
        "algorithm": algo_key,
        "algorithmLabel": algo_label,
        "contamination": contamination,
        "rowsEvaluated": int(len(work)),
        "anomalyCount": anomaly_count,
        "normalCount": normal_count,
        "anomalyPercent": round((anomaly_count / len(work)) * 100, 2),
        "featuresUsed": used_cols,
        "executionTimeSeconds": elapsed,
        "scoreHistogram": score_histogram,
        "comparisonMetrics": comparison_metrics,
        "topAnomalies": top_anomalies,
    }


# ---------------------------------------------------------------------------
# 6. Algorithm Performance Lab (Multi-Model Scikit-learn + XGBoost Benchmark)
# ---------------------------------------------------------------------------


def run_performance_lab(
    df: pd.DataFrame,
    test_size: float = 0.2,
    max_rows: Optional[int] = 30000,
) -> dict[str, Any]:
    X, y, num_cols, cat_cols = _prepare_classification_data(df, max_rows=max_rows)
    min_class_count = int(y.value_counts().min())
    stratify_arg = y if min_class_count >= 2 else None

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=42, stratify=stratify_arg
    )

    # Fit shared preprocessor once so model runtime benchmarks are fair & fast
    preprocessor = _build_preprocessor(num_cols, cat_cols, scale_numeric=True)
    X_train_proc = preprocessor.fit_transform(X_train)
    X_test_proc = preprocessor.transform(X_test)
    y_train_arr = y_train.to_numpy()
    y_test_arr = y_test.to_numpy()

    candidates = [
        (
            "logistic_regression",
            "Logistic Regression",
            "Scikit-learn",
            LogisticRegression(max_iter=500, random_state=42),
        ),
        (
            "decision_tree",
            "Decision Tree Classifier",
            "Scikit-learn",
            DecisionTreeClassifier(max_depth=12, min_samples_leaf=5, random_state=42),
        ),
        (
            "random_forest",
            "Random Forest Classifier",
            "Scikit-learn",
            RandomForestClassifier(
                n_estimators=80, max_depth=14, min_samples_leaf=3, n_jobs=-1, random_state=42
            ),
        ),
        (
            "hist_gradient_boosting",
            "HistGradientBoosting Classifier",
            "Scikit-learn",
            HistGradientBoostingClassifier(max_iter=100, max_depth=6, random_state=42),
        ),
        (
            "xgboost",
            "XGBoost Classifier",
            "XGBoost",
            XGBClassifier(
                n_estimators=100,
                max_depth=6,
                learning_rate=0.1,
                subsample=0.85,
                colsample_bytree=0.85,
                eval_metric="logloss",
                n_jobs=-1,
                random_state=42,
            ),
        ),
    ]

    benchmarks: list[dict[str, Any]] = []
    roc_overlays: list[dict[str, Any]] = []
    grid_fpr = np.linspace(0.0, 1.0, 26)
    roc_grid_rows: list[dict[str, float]] = [
        {"fpr": round(float(f), 3)} for f in grid_fpr
    ]

    for model_id, label, library, estimator in candidates:
        t_train_start = time.perf_counter()
        estimator.fit(X_train_proc, y_train_arr)
        train_sec = round(time.perf_counter() - t_train_start, 4)

        t_inf_start = time.perf_counter()
        y_pred = estimator.predict(X_test_proc)
        y_prob = estimator.predict_proba(X_test_proc)[:, 1]
        inf_elapsed_ms = (time.perf_counter() - t_inf_start) * 1000.0
        inf_per_1k = round((inf_elapsed_ms / max(1, len(X_test_proc))) * 1000.0, 3)

        roc_auc = float(roc_auc_score(y_test_arr, y_prob))
        f1 = float(f1_score(y_test_arr, y_pred, zero_division=0))
        acc = float(accuracy_score(y_test_arr, y_pred))
        prec = float(precision_score(y_test_arr, y_pred, zero_division=0))
        rec = float(recall_score(y_test_arr, y_pred, zero_division=0))

        fpr, tpr, _ = roc_curve(y_test_arr, y_prob)
        interp_tpr = np.interp(grid_fpr, fpr, tpr)
        for idx, val in enumerate(interp_tpr):
            roc_grid_rows[idx][model_id] = round(float(val), 4)

        benchmarks.append(
            {
                "id": model_id,
                "model": label,
                "library": library,
                "accuracy": round(acc, 4),
                "precision": round(prec, 4),
                "recall": round(rec, 4),
                "f1Score": round(f1, 4),
                "rocAuc": round(roc_auc, 4),
                "trainTimeSec": train_sec,
                "inferenceMsPer1kRows": inf_per_1k,
            }
        )
        roc_overlays.append({"id": model_id, "label": label})

    benchmarks.sort(key=lambda b: b["rocAuc"], reverse=True)
    best_auc = benchmarks[0]
    best_f1 = max(benchmarks, key=lambda b: b["f1Score"])
    fastest = min(benchmarks, key=lambda b: b["trainTimeSec"])

    return {
        "rowsEvaluated": int(len(X)),
        "trainRows": int(len(X_train)),
        "testRows": int(len(X_test)),
        "featureCount": int(X_train_proc.shape[1]),
        "excludedLeakageColumns": sorted(list(LEAKAGE_COLUMNS & set(df.columns))),
        "benchmarks": benchmarks,
        "rocSeries": roc_grid_rows,
        "rocModels": roc_overlays,
        "winners": {
            "bestRocAuc": {"model": best_auc["model"], "value": best_auc["rocAuc"]},
            "bestF1": {"model": best_f1["model"], "value": best_f1["f1Score"]},
            "fastestTrain": {"model": fastest["model"], "value": fastest["trainTimeSec"]},
        },
    }
