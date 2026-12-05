from pydantic import BaseModel, Field


class ExchangeStatusResponse(BaseModel):
    connected: bool
    server: str | None
    email: str | None
    username: str | None
    last_error: str | None


class ExchangeWrite(BaseModel):
    server: str = Field(min_length=1, max_length=500)
    email: str = Field(min_length=3, max_length=320)
    username: str = Field(default="", max_length=320)
    password: str = Field(default="", max_length=500)
