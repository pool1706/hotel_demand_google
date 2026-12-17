from __future__ import annotations

import asyncio
import io
import json
from pathlib import Path
import sys
import unittest

from fastapi import HTTPException
from starlette.datastructures import UploadFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.state import dataset_store
from app.main import app, unhandled_exception_handler
from app.routers.dataset import (
    ChunkCompleteRequest,
    ChunkInitRequest,
    complete_chunked_upload,
    init_chunked_upload,
    upload_chunk,
    upload_dataset,
)
from app.services.dataset_service import EXPECTED_HOTEL_COLUMNS, parse_csv_file


def _strict_json_roundtrip(payload: dict) -> dict:
    raw = json.dumps(payload, allow_nan=False)
    return json.loads(raw)


class DatasetUploadApiTests(unittest.TestCase):
    def tearDown(self) -> None:
        dataset_store.clear()

    def test_single_upload_kaggle_edge_cases_and_strict_json(self) -> None:
        header = ",".join(EXPECTED_HOTEL_COLUMNS)
        row1 = (
            "Resort Hotel,0,342,2015,July,27,1,0,0,2,NA,0,BB,NULL,Direct,Direct,0,0,0,"
            "C,C,3,No Deposit,NULL,NULL,0,Transient,-6.38,0,0,Check-Out,2015-07-01"
        )
        row2 = (
            "City Hotel,1,85,2016,August,33,14,1,3,2,0,0,BB,GBR,Online TA,TA/TO,0,0,0,"
            "A,A,0,No Deposit,9,NULL,0,Transient,5400.0,0,1,Canceled,2016-06-01"
        )
        csv_bytes = ("\ufeff" + f"{header}\r\n{row1}\r\n{row2}\r\n{row1}\r\n").encode("utf-8")

        upload = UploadFile(filename="hotel_bookings.csv", file=io.BytesIO(csv_bytes))
        profile = asyncio.run(upload_dataset(upload))
        strict = _strict_json_roundtrip(profile)

        self.assertTrue(strict["hasDataset"])
        self.assertEqual(strict["statistics"]["rowCount"], 3)
        self.assertEqual(strict["statistics"]["columnCount"], 32)
        self.assertEqual(strict["duplicates"]["exactDuplicateRows"], 1)

    def test_chunked_upload_roundtrip(self) -> None:
        header = ",".join(EXPECTED_HOTEL_COLUMNS)
        row1 = (
            "City Hotel,0,12,2016,May,19,8,1,2,2,0,0,BB,PRT,Direct,Direct,0,0,0,"
            "A,A,0,No Deposit,14,NULL,0,Transient,98.5,0,1,Check-Out,2016-05-11"
        )
        csv_bytes = f"{header}\n{row1}\n{row1}\n".encode("utf-8")
        mid = len(csv_bytes) // 2

        init_res = init_chunked_upload(
            ChunkInitRequest(
                filename="hotel_bookings.csv",
                fileSizeBytes=len(csv_bytes),
                totalChunks=2,
            )
        )
        upload_id = init_res["uploadId"]

        for idx, part in enumerate((csv_bytes[:mid], csv_bytes[mid:])):
            chunk_file = UploadFile(filename="part.bin", file=io.BytesIO(part))
            res = asyncio.run(upload_chunk(uploadId=upload_id, chunkIndex=idx, chunk=chunk_file))
            self.assertEqual(res["chunkIndex"], idx)

        profile = asyncio.run(complete_chunked_upload(ChunkCompleteRequest(uploadId=upload_id)))
        strict = _strict_json_roundtrip(profile)
        self.assertEqual(strict["statistics"]["rowCount"], 2)

    def test_duplicate_column_headers_are_deduplicated(self) -> None:
        tmp = Path("/tmp/dup_cols_test.csv")
        tmp.write_bytes(b"hotel,adr, adr \nCity Hotel,100,200\nResort Hotel,120,220\n")
        try:
            df, _ = parse_csv_file(tmp, "dup.csv")
            self.assertEqual(list(df.columns), ["hotel", "adr", "adr_2"])
            profile = asyncio.run(
                upload_dataset(UploadFile(filename="dup.csv", file=io.BytesIO(tmp.read_bytes())))
            )
            self.assertEqual(len(profile["columns"]), 3)
        finally:
            tmp.unlink(missing_ok=True)

    def test_invalid_upload_and_unhandled_exception_return_json(self) -> None:
        upload = UploadFile(filename="broken.txt", file=io.BytesIO(b"a,b\n1,2\n"))
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(upload_dataset(upload))
        self.assertEqual(ctx.exception.status_code, 400)

        self.assertIn(Exception, app.exception_handlers)
        self.assertIsNotNone(unhandled_exception_handler)


if __name__ == "__main__":
    unittest.main()
