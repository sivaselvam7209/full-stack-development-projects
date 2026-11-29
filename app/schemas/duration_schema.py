from pydantic import BaseModel
from typing import Optional
from datetime import datetime

class DurationBase(BaseModel):

    category_name: str

    min_nights: int

    max_nights: int

    is_active: bool = True

class DurationCreate(DurationBase):

    pass

class DurationUpdate(DurationBase):

    pass

class DurationResponse(DurationBase):

    id: int

    category_name_ar: Optional[str] = None

    created_at: datetime

    class Config:

        from_attributes = True
 