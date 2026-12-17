from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
import uuid

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.core.state import CHUNKS_DIR, UPLOADS_DIR, dataset_store
from app.models.dataset import DatasetPreviewResponse, DatasetProfileResponse
from app.services.dataset_service import (
    DatasetValidationError,
    parse_csv_file,
    profile_dataframe,
    query_preview,
)

router = APIRouter(prefix="/api/dataset", tags=["dataset"])

CHUNK_READ_BYTES = 1024 * 1024  # 1 MB streaming buffer


class ChunkInitRequest(BaseModel):
    filename: str
    fileSizeBytes: int
    totalChunks: int


class ChunkCompleteRequest(BaseModel):
    uploadId: str


def _process_and_activate_csv(tmp_path: Path, filename: str, file_size_bytes: int) -> dict:
    df, encoding = parse_csv_file(tmp_path, filename)
    uploaded_at = datetime.now(timezone.utc).isoformat()
    profile = profile_dataframe(
        df=df,
        filename=filename,
        file_size_bytes=file_size_bytes,
        uploaded_at=uploaded_at,
        encoding=encoding,
    )
    dataset_store.set_dataset_from_file(
        df=df,
        source_path=tmp_path,
        file_size_bytes=file_size_bytes,
        filename=filename,
        encoding=encoding,
        profile=profile,
        uploaded_at=uploaded_at,
    )
    return profile


@router.post("/upload", response_model=DatasetProfileResponse)
async def upload_dataset(file: UploadFile = File(...)) -> dict:
    filename = file.filename or "dataset.csv"
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    tmp_path = UPLOADS_DIR / f"upload_{uuid.uuid4().hex}.tmp.csv"
    total_bytes = 0

    try:
        with tmp_path.open("wb") as out_fh:
            while True:
                chunk = await file.read(CHUNK_READ_BYTES)
                if not chunk:
                    break
                out_fh.write(chunk)
                total_bytes += len(chunk)
    except Exception as exc:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400, detail=f"Failed to receive uploaded CSV stream: {exc}"
        ) from exc
    finally:
        await file.close()

    print(
        f"[dataset] Received single-part upload: filename={filename!r} bytes={total_bytes}",
        flush=True,
    )

    try:
        return await run_in_threadpool(
            _process_and_activate_csv,
            tmp_path,
            filename,
            total_bytes,
        )
    except DatasetValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to parse and profile CSV dataset ({type(exc).__name__}): {exc}",
        ) from exc
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)


@router.post("/upload/init")
def init_chunked_upload(req: ChunkInitRequest) -> dict:
    if not req.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Please upload a valid .csv file.",
        )
    if req.fileSizeBytes <= 0 or req.totalChunks <= 0:
        raise HTTPException(
            status_code=400,
            detail="The uploaded CSV file is empty.",
        )
    upload_id = uuid.uuid4().hex
    session_dir = CHUNKS_DIR / upload_id
    session_dir.mkdir(parents=True, exist_ok=True)
    meta = {
        "uploadId": upload_id,
        "filename": req.filename,
        "fileSizeBytes": req.fileSizeBytes,
        "totalChunks": req.totalChunks,
    }
    (session_dir / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    return {"uploadId": upload_id, "status": "initialized"}


@router.post("/upload/chunk")
async def upload_chunk(
    uploadId: str = Form(...),
    chunkIndex: int = Form(...),
    chunk: UploadFile = File(...),
) -> dict:
    safe_id = Path(uploadId).name
    session_dir = CHUNKS_DIR / safe_id
    if not session_dir.exists() or not (session_dir / "meta.json").exists():
        raise HTTPException(status_code=404, detail="Chunk upload session not found.")

    if chunkIndex < 0:
        raise HTTPException(status_code=400, detail="Invalid chunk index.")

    chunk_path = session_dir / f"part_{chunkIndex:06d}.bin"
    written = 0
    try:
        with chunk_path.open("wb") as out_fh:
            while True:
                buf = await chunk.read(CHUNK_READ_BYTES)
                if not buf:
                    break
                out_fh.write(buf)
                written += len(buf)
    finally:
        await chunk.close()

    return {"uploadId": safe_id, "chunkIndex": chunkIndex, "bytesWritten": written}


@router.post("/upload/complete", response_model=DatasetProfileResponse)
async def complete_chunked_upload(req: ChunkCompleteRequest) -> dict:
    safe_id = Path(req.uploadId).name
    session_dir = CHUNKS_DIR / safe_id
    meta_path = session_dir / "meta.json"
    if not meta_path.exists():
        raise HTTPException(status_code=404, detail="Chunk upload session expired or missing.")

    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    total_chunks = int(meta["totalChunks"])
    filename = str(meta.get("filename") or "dataset.csv")

    merged_path = UPLOADS_DIR / f"merged_{safe_id}.tmp.csv"
    total_bytes = 0
    try:
        with merged_path.open("wb") as merged_fh:
            for idx in range(total_chunks):
                part_path = session_dir / f"part_{idx:06d}.bin"
                if not part_path.exists():
                    raise HTTPException(
                        status_code=400,
                        detail=f"Missing upload chunk {idx + 1} of {total_chunks}.",
                    )
                with part_path.open("rb") as part_fh:
                    shutil.copyfileobj(part_fh, merged_fh, length=CHUNK_READ_BYTES)
                    total_bytes += part_path.stat().st_size

        print(
            f"[dataset] Completed chunked upload: filename={filename!r} bytes={total_bytes} chunks={total_chunks}",
            flush=True,
        )

        return await run_in_threadpool(
            _process_and_activate_csv,
            merged_path,
            filename,
            total_bytes,
        )
    except DatasetValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to assemble and profile CSV dataset ({type(exc).__name__}): {exc}",
        ) from exc
    finally:
        if merged_path.exists():
            merged_path.unlink(missing_ok=True)
        shutil.rmtree(session_dir, ignore_errors=True)


@router.get("/profile", response_model=DatasetProfileResponse)
def get_dataset_profile() -> dict:
    cached = dataset_store.get_cached_profile()
    if cached is not None:
        return cached

    session = dataset_store.get_session()
    if session is None:
        return {"hasDataset": False}

    profile = profile_dataframe(
        df=session.df,
        filename=session.filename,
        file_size_bytes=session.file_size_bytes,
        uploaded_at=session.uploaded_at,
        encoding=session.encoding,
    )
    dataset_store.set_cached_profile(profile)
    return profile


@router.get("/preview", response_model=DatasetPreviewResponse)
def get_dataset_preview(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    search: str = Query(""),
) -> dict:
    session = dataset_store.get_session()
    if session is None:
        raise HTTPException(
            status_code=404,
            detail="No dataset is currently loaded. Upload a CSV file first.",
        )

    return query_preview(
        df=session.df,
        filename=session.filename,
        page=page,
        page_size=page_size,
        search=search,
    )


@router.delete("")
def clear_dataset() -> dict:
    dataset_store.clear()
    return {"cleared": True, "hasDataset": False}
