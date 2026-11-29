from pydantic import BaseModel, ConfigDict
from typing import List
from enum import Enum


class deck_status(str, Enum):
    active = "Active"
    inactive = "Inactive"


class deck_create(BaseModel):
    name: str
    status: deck_status


class deck_response(BaseModel):
    id: int
    name: str
    status: deck_status

    model_config = ConfigDict(from_attributes=True)


class deck_list_response(BaseModel):
    decks: List[deck_response]
