"""Settings the Settings page can change while the app runs."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from core import user_settings


router = APIRouter(prefix="/api")


class SettingsChange(BaseModel):
    prefetch_next: bool | None = None
    background_history: bool | None = None
    facts_language: str | None = Field(default=None, min_length=2, max_length=40)


@router.get("/settings")
def get_settings():
    return user_settings.get_all()


@router.put("/settings")
def change_settings(body: SettingsChange):
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(422, "Nothing to change.")
    try:
        return user_settings.update(changes)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
