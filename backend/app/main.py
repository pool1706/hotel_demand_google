from __future__ import annotations

from contextlib import asynccontextmanager
import json
import traceback

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import numpy as np
import pandas as pd
import sklearn
from starlette.exceptions import HTTPException as StarletteHTTPException
import xgboost

from app.core.state import ACTIVE_CSV_PATH, ACTIVE_META_PATH, dataset_store
from app.routers import dataset, modules
from app.services.dataset_service import parse_csv_file, profile_dataframe


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Restore last uploaded dataset on startup if present
    if ACTIVE_CSV_PATH.exists() and ACTIVE_META_PATH.exists():
        try:
            meta = json.loads(ACTIVE_META_PATH.read_text(encoding="utf-8"))
            filename = meta.get("filename", "hotel_bookings.csv")
            file_size = int(meta.get("file_size_bytes") or ACTIVE_CSV_PATH.stat().st_size)
            uploaded_at = meta.get("uploaded_at", "")
            df, encoding = parse_csv_file(ACTIVE_CSV_PATH, filename)
            profile = profile_dataframe(
                df=df,
                filename=filename,
                file_size_bytes=file_size,
                uploaded_at=uploaded_at,
                encoding=encoding,
            )
            dataset_store.set_dataset_from_file(
                df=df,
                source_path=ACTIVE_CSV_PATH,
                file_size_bytes=file_size,
                filename=filename,
                encoding=encoding,
                profile=profile,
                uploaded_at=uploaded_at,
            )
        except Exception:
            dataset_store.clear()
    yield


app = FastAPI(
    title="Hotel Demand Intelligence API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": str(exc.detail)},
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    summary = "; ".join(
        f"{'.'.join(str(loc) for loc in err.get('loc', []))}: {err.get('msg', 'invalid')}"
        for err in errors[:3]
    )
    return JSONResponse(
        status_code=422,
        content={
            "detail": f"Request validation failed ({summary})" if summary else "Request validation failed.",
            "errors": errors,
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    traceback.print_exc()
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"Unhandled Python backend error on {request.url.path} ({type(exc).__name__}): {exc}",
        },
    )


app.include_router(dataset.router)
app.include_router(modules.router)


@app.get("/api/health")
def health_check() -> dict:
    session = dataset_store.get_session()
    return {
        "status": "ok",
        "backend": "fastapi",
        "hasDataset": session is not None,
        "libraries": {
            "pandas": pd.__version__,
            "numpy": np.__version__,
            "scikit_learn": sklearn.__version__,
            "xgboost": xgboost.__version__,
        },
    }
