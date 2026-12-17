from __future__ import annotations

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.dataset_service import (
    DatasetValidationError,
    EXPECTED_HOTEL_COLUMNS,
    parse_csv_bytes,
    profile_dataframe,
    query_preview,
)


def _sample_hotel_csv() -> bytes:
    header = ",".join(EXPECTED_HOTEL_COLUMNS)
    row1 = (
        "Resort Hotel,0,342,2015,July,27,1,0,0,2,0,0,BB,PRT,Direct,Direct,0,0,0,"
        "C,C,3,No Deposit,NULL,NULL,0,Transient,0,0,0,Check-Out,2015-07-01"
    )
    row2 = (
        "City Hotel,1,85,2016,August,33,14,1,3,2,NULL,0,BB,GBR,Online TA,TA/TO,0,0,0,"
        "A,A,0,No Deposit,9,NULL,0,Transient,115.5,0,1,Canceled,2016-06-01"
    )
    # Exact duplicate of row1
    row3 = row1
    return f"{header}\n{row1}\n{row2}\n{row3}\n".encode("utf-8")


class DatasetServiceTests(unittest.TestCase):
    def test_valid_hotel_csv_profile(self) -> None:
        raw = _sample_hotel_csv()
        df, encoding = parse_csv_bytes(raw, "hotel_bookings.csv")
        self.assertEqual(encoding, "utf-8-sig")
        self.assertEqual(len(df), 3)
        self.assertEqual(len(df.columns), 32)

        profile = profile_dataframe(
            df=df,
            filename="hotel_bookings.csv",
            file_size_bytes=len(raw),
            uploaded_at="2026-12-16T00:00:00Z",
            encoding=encoding,
        )
        self.assertTrue(profile["validation"]["isValidHotelSchema"])
        self.assertEqual(profile["validation"]["schemaStatus"], "valid")
        self.assertEqual(profile["statistics"]["rowCount"], 3)
        self.assertEqual(profile["statistics"]["columnCount"], 32)
        self.assertEqual(profile["duplicates"]["exactDuplicateRows"], 1)
        self.assertEqual(profile["duplicates"]["uniqueRows"], 2)

        missing_cols = {m["column"]: m["missingCount"] for m in profile["missingAnalysis"]}
        self.assertEqual(missing_cols["company"], 3)
        self.assertEqual(missing_cols["agent"], 2)
        self.assertEqual(missing_cols["children"], 1)

        preview = query_preview(df, "hotel_bookings.csv", page=1, page_size=2, search="City Hotel")
        self.assertEqual(preview["filteredRows"], 1)
        self.assertEqual(preview["rows"][0]["hotel"], "City Hotel")

    def test_rejects_empty_and_non_csv_files(self) -> None:
        with self.assertRaises(DatasetValidationError):
            parse_csv_bytes(b"", "empty.csv")
        with self.assertRaises(DatasetValidationError):
            parse_csv_bytes(b"a,b\n1,2\n", "not_csv.xlsx")
        with self.assertRaises(DatasetValidationError):
            parse_csv_bytes(b"only_one_col\n1\n2\n", "single_col.csv")
        with self.assertRaises(DatasetValidationError):
            parse_csv_bytes(b"col_a,col_b\n", "headers_only.csv")

    def test_partial_schema_reports_missing_expected_columns(self) -> None:
        raw = b"hotel,is_canceled,lead_time,adr\nCity Hotel,1,45,120.5\n"
        df, encoding = parse_csv_bytes(raw, "partial.csv")
        profile = profile_dataframe(
            df=df,
            filename="partial.csv",
            file_size_bytes=len(raw),
            uploaded_at="2026-12-16T00:00:00Z",
            encoding=encoding,
        )
        self.assertFalse(profile["validation"]["isValidHotelSchema"])
        self.assertEqual(profile["validation"]["schemaStatus"], "non_standard")
        self.assertIn("market_segment", profile["validation"]["missingExpectedColumns"])


if __name__ == "__main__":
    unittest.main()
