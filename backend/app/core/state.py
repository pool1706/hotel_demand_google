from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
from threading import RLock
from typing import Any, Optional

import pandas as pd

BACKEND_ROOT = Path(__file__).resolve().parents[2]
UPLOADS_DIR = BACKEND_ROOT / "uploads"
CHUNKS_DIR = UPLOADS_DIR / "chunks"
ACTIVE_CSV_PATH = UPLOADS_DIR / "active_dataset.csv"
ACTIVE_META_PATH = UPLOADS_DIR / "active_meta.json"


@dataclass
class DatasetSession:
    df: pd.DataFrame
    filename: str
    file_size_bytes: int
    uploaded_at: str
    encoding: str


class DatasetStore:
    """Thread-safe active dataset & trained ML artifact state persisted on disk."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._session: Optional[DatasetSession] = None
        self._cached_profile: Optional[dict] = None
        self._ml_artifacts: dict[str, Any] = {}
        UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
        CHUNKS_DIR.mkdir(parents=True, exist_ok=True)

    def set_dataset_from_file(
        self,
        df: pd.DataFrame,
        source_path: Path,
        file_size_bytes: int,
        filename: str,
        encoding: str,
        profile: dict,
        uploaded_at: Optional[str] = None,
    ) -> DatasetSession:
        with self._lock:
            UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
            if source_path.resolve() != ACTIVE_CSV_PATH.resolve():
                shutil.move(str(source_path), str(ACTIVE_CSV_PATH))
            timestamp = uploaded_at or datetime.now(timezone.utc).isoformat()
            meta = {
                "filename": filename,
                "file_size_bytes": file_size_bytes,
                "uploaded_at": timestamp,
                "encoding": encoding,
            }
            ACTIVE_META_PATH.write_text(json.dumps(meta), encoding="utf-8")
            session = DatasetSession(
                df=df,
                filename=filename,
                file_size_bytes=file_size_bytes,
                uploaded_at=timestamp,
                encoding=encoding,
            )
            self._session = session
            self._cached_profile = profile
            # Invalidate any previously trained ML models when dataset changes
            self._ml_artifacts = {}
            return session

    def set_dataset(
        self,
        df: pd.DataFrame,
        raw_bytes: bytes,
        filename: str,
        encoding: str,
        profile: dict,
    ) -> DatasetSession:
        with self._lock:
            UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
            ACTIVE_CSV_PATH.write_bytes(raw_bytes)
            return self.set_dataset_from_file(
                df=df,
                source_path=ACTIVE_CSV_PATH,
                file_size_bytes=len(raw_bytes),
                filename=filename,
                encoding=encoding,
                profile=profile,
            )

    def get_session(self) -> Optional[DatasetSession]:
        with self._lock:
            return self._session

    def get_cached_profile(self) -> Optional[dict]:
        with self._lock:
            return self._cached_profile

    def set_cached_profile(self, profile: dict) -> None:
        with self._lock:
            self._cached_profile = profile

    def set_artifact(self, key: str, value: Any) -> None:
        with self._lock:
            self._ml_artifacts[key] = value

    def get_artifact(self, key: str) -> Any:
        with self._lock:
            return self._ml_artifacts.get(key)

    def clear(self) -> None:
        with self._lock:
            self._session = None
            self._cached_profile = None
            self._ml_artifacts = {}
            if ACTIVE_CSV_PATH.exists():
                ACTIVE_CSV_PATH.unlink()
            if ACTIVE_META_PATH.exists():
                ACTIVE_META_PATH.unlink()


dataset_store = DatasetStore()
