from datetime import datetime, timezone
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints

DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
RoomName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
RoomCode = Annotated[str, StringConstraints(pattern=r"^[A-Z0-9]{6}$", min_length=6, max_length=6)]


class CreateRoomRequest(BaseModel):
    room_name: RoomName
    display_name: DisplayName
    email: EmailStr


class JoinRoomRequest(BaseModel):
    display_name: DisplayName
    email: EmailStr


class ChatRequest(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class Member(BaseModel):
    display_name: str
    email: EmailStr
    joined_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class SourceCitation(BaseModel):
    file_name: str
    page: int | None = None
