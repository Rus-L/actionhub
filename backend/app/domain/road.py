"""Где на шкале времени стоит дорога относительно буфера и начала."""

from dataclasses import dataclass
from datetime import datetime, timedelta


@dataclass(frozen=True)
class RoadLayout:
    road_start: datetime
    road_end: datetime
    buffer_end: datetime


def layout_road(
    starts_at: datetime,
    main_before: int | None,
    travel: int | None,
) -> RoadLayout | None:
    """Дорога кончается у буфера основного события или у его начала."""
    if travel is None or travel <= 0:
        return None
    main = main_before or 0
    buffer_end = starts_at - timedelta(minutes=main)
    road_start = buffer_end - timedelta(minutes=travel)
    return RoadLayout(road_start, buffer_end, buffer_end)


def departure_text(
    *,
    title: str,
    points: list[str],
    when: str,
    travel: int,
) -> str:
    route = " → ".join(point for point in points if point.strip())
    parts = [f"Выезд {when}", title]
    if route:
        parts.append(route)
    parts.append(f"{travel} мин")
    return " · ".join(parts)
