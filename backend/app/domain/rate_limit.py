import time
from collections import defaultdict


class SlidingWindow:
    """Счётчик попыток в памяти одного процесса."""

    def __init__(self, limit: int, window_seconds: int) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, list[float]] = defaultdict(list)

    def blocked(self, key: str) -> bool:
        self._prune(key)
        return len(self._hits[key]) >= self.limit

    def add(self, key: str) -> None:
        self._prune(key)
        self._hits[key].append(time.monotonic())

    def allow(self, key: str) -> bool:
        if self.blocked(key):
            return False
        self.add(key)
        return True

    def clear(self) -> None:
        self._hits.clear()

    def _prune(self, key: str) -> None:
        moment = time.monotonic()
        self._hits[key] = [item for item in self._hits[key] if moment - item < self.window_seconds]
