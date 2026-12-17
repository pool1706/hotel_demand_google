from __future__ import annotations

from pathlib import Path
import random
import sys
import unittest

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.ml_service import (
    compute_booking_overview,
    predict_single_cancellation,
    run_anomaly_detection,
    run_customer_segmentation,
    run_demand_forecasting,
    run_performance_lab,
    train_cancellation_model,
)


def _synthetic_hotel_df(rows: int = 240) -> pd.DataFrame:
    rng = random.Random(42)
    months = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    ]
    records = []
    for i in range(rows):
        canceled = 1 if (i % 3 == 0 or (i % 7 == 0)) else 0
        lead = 180 + (i % 90) if canceled else 15 + (i % 60)
        adr = 145.0 + (i % 50) if i % 2 == 0 else 88.5 + (i % 35)
        if i == 5:
            adr = 1850.0  # Intentional extreme outlier
            lead = 650
        records.append(
            {
                "hotel": "City Hotel" if i % 2 == 0 else "Resort Hotel",
                "is_canceled": canceled,
                "lead_time": lead,
                "arrival_date_year": 2015 + (i // 120),
                "arrival_date_month": months[(i // 10) % 12],
                "arrival_date_week_number": ((i // 5) % 52) + 1,
                "arrival_date_day_of_month": (i % 28) + 1,
                "stays_in_weekend_nights": i % 3,
                "stays_in_week_nights": 1 + (i % 5),
                "adults": 2 if i != 12 else 0,
                "children": 0 if i % 4 else 1,
                "babies": 0,
                "meal": "BB",
                "country": "PRT" if i % 2 == 0 else "GBR",
                "market_segment": "Online TA" if canceled else "Direct",
                "distribution_channel": "TA/TO",
                "is_repeated_guest": 0,
                "previous_cancellations": 1 if canceled and i % 4 == 0 else 0,
                "previous_bookings_not_canceled": 0,
                "reserved_room_type": "A",
                "assigned_room_type": "A",
                "booking_changes": 5 if i == 5 else (i % 2),
                "deposit_type": "Non Refund" if canceled and i % 5 == 0 else "No Deposit",
                "days_in_waiting_list": 0,
                "customer_type": "Transient",
                "adr": adr,
                "required_car_parking_spaces": 0,
                "total_of_special_requests": 0 if canceled else (1 + (i % 3)),
                "reservation_status": "Canceled" if canceled else "Check-Out",
                "reservation_status_date": "2016-05-01",
            }
        )
    return pd.DataFrame(records)


class MLServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.df = _synthetic_hotel_df(240)

    def test_booking_overview_computes_real_aggregations(self) -> None:
        overview = compute_booking_overview(self.df)
        self.assertGreater(len(overview["monthlySeries"]), 0)
        self.assertGreater(len(overview["marketSegments"]), 0)
        self.assertIsNotNone(overview["adrStats"])

    def test_cancellation_train_and_predict(self) -> None:
        res, artifact = train_cancellation_model(
            self.df, algorithm="xgboost", test_size=0.2, max_rows=None
        )
        self.assertEqual(res["rowsUsed"], 240)
        self.assertIn("reservation_status", res["excludedLeakageColumns"])
        self.assertGreater(res["metrics"]["rocAuc"], 0.5)
        pred = predict_single_cancellation(
            artifact, {"lead_time": 210, "adr": 150.0, "deposit_type": "Non Refund"}
        )
        self.assertGreaterEqual(pred["cancellationProbability"], 0.0)
        self.assertLessEqual(pred["cancellationProbability"], 1.0)

    def test_demand_forecasting_monthly(self) -> None:
        res = run_demand_forecasting(
            self.df, granularity="monthly", horizon_periods=3, algorithm="ridge"
        )
        self.assertEqual(len(res["forecastSummary"]), 3)
        self.assertIn("mae", res["metrics"])

    def test_customer_segmentation(self) -> None:
        res = run_customer_segmentation(self.df, n_clusters=3, max_sample_rows=500)
        self.assertEqual(len(res["clusters"]), 3)
        self.assertEqual(len(res["elbowCurve"]), 6)

    def test_anomaly_detection(self) -> None:
        res = run_anomaly_detection(
            self.df, algorithm="isolation_forest", contamination=0.05
        )
        self.assertGreater(res["anomalyCount"], 0)
        self.assertGreater(len(res["topAnomalies"]), 0)

    def test_performance_lab(self) -> None:
        res = run_performance_lab(self.df, test_size=0.25, max_rows=None)
        self.assertEqual(len(res["benchmarks"]), 5)
        self.assertIn("bestRocAuc", res["winners"])


if __name__ == "__main__":
    unittest.main()
