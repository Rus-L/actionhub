from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.deps import current_user, get_work_service
from app.domain.work import WorkService
from app.models.settings import UserSettings
from app.models.user import User
from app.schemas.work import (
    EventOccurrenceResponse,
    EventPatch,
    EventResponse,
    EventWrite,
    LabelPatch,
    LabelResponse,
    LabelWrite,
    NoteLinkChoice,
    NoteLinkResult,
    NoteLinkWrite,
    NotePatch,
    NoteResponse,
    NoteWrite,
    OccurrenceBufferWrite,
    OccurrenceMove,
    OccurrenceResponse,
    ProjectPatch,
    ProjectResponse,
    ProjectWrite,
    TaskBlockResponse,
    TaskBlockWrite,
    TaskOrderWrite,
    TaskPatch,
    TaskResponse,
    TaskWrite,
)

router = APIRouter(tags=["work"])


@router.get("/projects", response_model=list[ProjectResponse])
async def list_projects(
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[ProjectResponse]:
    return [
        ProjectResponse.model_validate(row, from_attributes=True)
        for row in await work.list_projects(user[0])
    ]


@router.post("/projects", response_model=ProjectResponse, status_code=201)
async def create_project(
    body: ProjectWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> ProjectResponse:
    return ProjectResponse.model_validate(
        await work.create_project(user[0], body), from_attributes=True
    )


@router.patch("/projects/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: UUID,
    body: ProjectPatch,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> ProjectResponse:
    return ProjectResponse.model_validate(
        await work.update_project(user[0], project_id, body), from_attributes=True
    )


@router.delete("/projects/{project_id}", status_code=204)
async def delete_project(
    project_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.delete_project(user[0], project_id)


@router.get("/labels", response_model=list[LabelResponse])
async def list_labels(
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[LabelResponse]:
    return [
        LabelResponse.model_validate(row, from_attributes=True)
        for row in await work.list_labels(user[0])
    ]


@router.get("/addresses", response_model=list[str])
async def list_addresses(
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[str]:
    return await work.list_addresses(user[0])


@router.post("/labels", response_model=LabelResponse, status_code=201)
async def create_label(
    body: LabelWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> LabelResponse:
    return LabelResponse.model_validate(
        await work.create_label(user[0], body), from_attributes=True
    )


@router.patch("/labels/{label_id}", response_model=LabelResponse)
async def update_label(
    label_id: UUID,
    body: LabelPatch,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> LabelResponse:
    return LabelResponse.model_validate(
        await work.update_label(user[0], label_id, body), from_attributes=True
    )


@router.delete("/labels/{label_id}", status_code=204)
async def delete_label(
    label_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.delete_label(user[0], label_id)


@router.get("/tasks", response_model=list[TaskResponse])
async def list_tasks(
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[TaskResponse]:
    return [
        TaskResponse.model_validate(row, from_attributes=True)
        for row in await work.list_tasks(user[0])
    ]


@router.post("/tasks", response_model=TaskResponse, status_code=201)
async def create_task(
    body: TaskWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> TaskResponse:
    return TaskResponse.model_validate(await work.create_task(user[0], body), from_attributes=True)


@router.put("/tasks/order", status_code=204)
async def order_tasks(
    body: TaskOrderWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.order_tasks(user[0], body.ids)


@router.patch("/tasks/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: UUID,
    body: TaskPatch,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> TaskResponse:
    return TaskResponse.model_validate(
        await work.update_task(user[0], task_id, body), from_attributes=True
    )


@router.post("/tasks/{task_id}/duplicate", response_model=TaskResponse, status_code=201)
async def duplicate_task(
    task_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> TaskResponse:
    return TaskResponse.model_validate(
        await work.duplicate_task(user[0], task_id), from_attributes=True
    )


@router.get("/tasks/{task_id}/blocks", response_model=list[TaskBlockResponse])
async def list_task_blocks(
    task_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[TaskBlockResponse]:
    rows = await work.list_task_blocks(user[0], task_id)
    return [TaskBlockResponse.model_validate(row, from_attributes=True) for row in rows]


@router.post("/tasks/{task_id}/blocks", response_model=TaskBlockResponse, status_code=201)
async def place_task_block(
    task_id: UUID,
    body: TaskBlockWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> TaskBlockResponse:
    row = await work.place_block(user[0], task_id, body.starts_at)
    return TaskBlockResponse.model_validate(row, from_attributes=True)


@router.get("/task-blocks", response_model=list[TaskBlockResponse])
async def list_task_blocks_between(
    starts_from: datetime = Query(),
    starts_to: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[TaskBlockResponse]:
    rows = await work.list_blocks(user[0], starts_from, starts_to)
    return [TaskBlockResponse.model_validate(row, from_attributes=True) for row in rows]


@router.patch("/task-blocks/{block_id}", response_model=TaskBlockResponse)
async def move_task_block(
    block_id: UUID,
    body: TaskBlockWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> TaskBlockResponse:
    changes = body.model_dump(exclude_unset=True)
    buffers = {
        key: changes[key]
        for key in ("buffer_before_minutes", "buffer_after_minutes")
        if key in changes
    }
    road = {
        key: changes[key]
        for key in (
            "route_points",
            "transport",
            "travel_minutes",
        )
        if key in changes
    }
    row = await work.move_block(
        user[0],
        block_id,
        body.starts_at,
        changes.get("ends_at"),
        buffers or None,
        road or None,
    )
    return TaskBlockResponse.model_validate(row, from_attributes=True)


@router.delete("/tasks/{task_id}/calendar", status_code=204)
async def clear_task_calendar(
    task_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.clear_calendar(user[0], task_id)


@router.delete("/task-blocks/{block_id}", status_code=204)
async def delete_task_block(
    block_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.delete_block(user[0], block_id)


@router.delete("/tasks/{task_id}", status_code=204)
async def delete_task(
    task_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.delete_task(user[0], task_id)


@router.get("/note-links/choices", response_model=list[NoteLinkChoice])
async def note_link_choices(
    side: Literal["notes", "objects"] = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[NoteLinkChoice]:
    account, _settings = user
    return await work.note_link_choices(account, side)


@router.post("/note-links", response_model=NoteLinkResult)
async def create_note_link(
    body: NoteLinkWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> NoteLinkResult:
    account, _settings = user
    return await work.link_note(account, body.note_id, body.object_id)


@router.delete("/note-links/{note_id}/{object_id}", status_code=204)
async def delete_note_link(
    note_id: UUID,
    object_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    account, _settings = user
    await work.unlink_note(account, note_id, object_id)


@router.get("/notes", response_model=list[NoteResponse])
async def list_notes(
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[NoteResponse]:
    return [
        NoteResponse.model_validate(row, from_attributes=True)
        for row in await work.list_notes(user[0])
    ]


@router.post("/notes", response_model=NoteResponse, status_code=201)
async def create_note(
    body: NoteWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> NoteResponse:
    return NoteResponse.model_validate(await work.create_note(user[0], body), from_attributes=True)


@router.patch("/notes/{note_id}", response_model=NoteResponse)
async def update_note(
    note_id: UUID,
    body: NotePatch,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> NoteResponse:
    return NoteResponse.model_validate(
        await work.update_note(user[0], note_id, body), from_attributes=True
    )


@router.delete("/notes/{note_id}", status_code=204)
async def delete_note(
    note_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.delete_note(user[0], note_id)


@router.get("/events", response_model=list[EventResponse])
async def list_events(
    starts_from: datetime = Query(),
    starts_to: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[EventResponse]:
    rows = await work.list_events(user[0], starts_from, starts_to)
    return [EventResponse.model_validate(row, from_attributes=True) for row in rows]


@router.post("/events", response_model=EventResponse, status_code=201)
async def create_event(
    body: EventWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> EventResponse:
    return EventResponse.model_validate(
        await work.create_event(user[0], body), from_attributes=True
    )


@router.patch("/events/{event_id}", response_model=EventResponse)
async def update_event(
    event_id: UUID,
    body: EventPatch,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> EventResponse:
    return EventResponse.model_validate(
        await work.update_event(user[0], event_id, body), from_attributes=True
    )


@router.delete("/events/{event_id}", status_code=204)
async def delete_event(
    event_id: UUID,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.delete_event(user[0], event_id)


@router.get("/events/{event_id}/occurrences", response_model=list[EventOccurrenceResponse])
async def event_occurrences(
    event_id: UUID,
    starts_from: datetime = Query(),
    starts_to: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[EventOccurrenceResponse]:
    rows = await work.list_event_occurrences(
        user[0], starts_from, starts_to, user[1].timezone, event_id=event_id
    )
    return [EventOccurrenceResponse.model_validate(row, from_attributes=True) for row in rows]


@router.delete("/events/{event_id}/occurrences", status_code=204)
async def exclude_event_occurrence(
    event_id: UUID,
    original_starts_at: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.exclude_event_occurrence(user[0], event_id, original_starts_at, user[1].timezone)


@router.post("/events/{event_id}/occurrences/buffer", status_code=204)
async def set_occurrence_buffer(
    event_id: UUID,
    body: OccurrenceBufferWrite,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> None:
    await work.set_occurrence_buffer(
        user[0],
        event_id,
        body.original_starts_at,
        body.buffer_before_minutes,
        body.buffer_after_minutes,
        user[1].timezone,
    )


@router.post("/events/{event_id}/occurrences/move", response_model=EventOccurrenceResponse)
async def move_event_occurrence(
    event_id: UUID,
    body: OccurrenceMove,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> EventOccurrenceResponse:
    row = await work.move_event_occurrence(user[0], event_id, body, user[1].timezone)
    return EventOccurrenceResponse.model_validate(row, from_attributes=True)


@router.get("/event-occurrences", response_model=list[EventOccurrenceResponse])
async def list_event_occurrences(
    starts_from: datetime = Query(),
    starts_to: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[EventOccurrenceResponse]:
    rows = await work.list_event_occurrences(
        user[0], starts_from, starts_to, user[1].timezone
    )
    return [EventOccurrenceResponse.model_validate(row, from_attributes=True) for row in rows]


@router.get("/tasks/{task_id}/occurrences", response_model=list[OccurrenceResponse])
async def task_occurrences(
    task_id: UUID,
    starts_from: datetime = Query(),
    starts_to: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[OccurrenceResponse]:
    rows = await work.list_occurrences(
        user[0], starts_from, starts_to, user[1].timezone, task_id=task_id
    )
    return [OccurrenceResponse.model_validate(row, from_attributes=True) for row in rows]


@router.post("/tasks/{task_id}/occurrences/move", response_model=OccurrenceResponse)
async def move_task_occurrence(
    task_id: UUID,
    body: OccurrenceMove,
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> OccurrenceResponse:
    row = await work.move_occurrence(user[0], task_id, body, user[1].timezone)
    return OccurrenceResponse.model_validate(row, from_attributes=True)


@router.get("/task-occurrences", response_model=list[OccurrenceResponse])
async def list_task_occurrences(
    starts_from: datetime = Query(),
    starts_to: datetime = Query(),
    user: tuple[User, UserSettings] = Depends(current_user),
    work: WorkService = Depends(get_work_service),
) -> list[OccurrenceResponse]:
    rows = await work.list_occurrences(user[0], starts_from, starts_to, user[1].timezone)
    return [OccurrenceResponse.model_validate(row, from_attributes=True) for row in rows]
