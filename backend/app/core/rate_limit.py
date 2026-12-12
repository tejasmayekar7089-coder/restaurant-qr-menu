from collections import defaultdict, deque
import threading
import time

from fastapi import Request

from app.core.exceptions import AppError


class InMemoryRateLimiter:
    """
    Lightweight per-worker sliding-window rate limiter.

    Note: In-memory limits are scoped to each application worker process.
    In multi-worker production deployments (e.g., 2 Uvicorn workers behind Nginx/Caddy),
    pair this app-level guard with reverse-proxy rate limiting for global enforcement.
    """

    def __init__(self, *, window_seconds: int = 60) -> None:
        self._window = max(1, window_seconds)
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int) -> None:
        if limit <= 0:
            return
        now = time.monotonic()
        cutoff = now - self._window
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                raise AppError(
                    "Too many requests. Please wait a moment and try again.",
                    code="RATE_LIMITED",
                    status_code=429,
                )
            bucket.append(now)
            # Prune stale keys opportunistically so memory stays bounded
            if len(self._buckets) > 4096:
                empty_keys = [k for k, q in self._buckets.items() if not q or q[-1] <= cutoff]
                for stale in empty_keys:
                    self._buckets.pop(stale, None)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = InMemoryRateLimiter(window_seconds=60)


def extract_client_key(request: Request, scope: str) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    host = forwarded or (request.client.host if request.client else "unknown")
    return f"{scope}:{host}"
