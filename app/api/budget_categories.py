from typing import List
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from starlette import status

from app.core.dependencies import get_db
from app.services.budget_category_service import BudgetCategoryService
from app.schemas.budget_category import (
    BudgetCategoryCreate,
    BudgetCategoryUpdate,
    BudgetCategoryResponse,
    BudgetStatus,
)

router = APIRouter(prefix="/budget_categories", tags=["Budget Categories"])


@router.get("", response_model=List[BudgetCategoryResponse])
def get_all_budget_categories(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    return BudgetCategoryService(db).get_all_categories(skip=skip, limit=limit)


@router.get("/{category_id}", response_model=BudgetCategoryResponse)
def get_budget_category_by_id(category_id: int, db: Session = Depends(get_db)):
    return BudgetCategoryService(db).get_category_by_id(category_id)


@router.post("", response_model=BudgetCategoryResponse, status_code=status.HTTP_201_CREATED)
def create_budget_category(data: BudgetCategoryCreate, db: Session = Depends(get_db)):
    return BudgetCategoryService(db).create_category(data)


@router.post("/{category_id}/status_mark")
def update_budget_status(category_id: int, status: BudgetStatus, db: Session = Depends(get_db)):
    return BudgetCategoryService(db).set_status(category_id, status)


@router.put("/{category_id}", response_model=BudgetCategoryResponse)
def update_budget_category(category_id: int, data: BudgetCategoryUpdate, db: Session = Depends(get_db)):
    return BudgetCategoryService(db).update_category(category_id, data)


@router.delete("/{category_id}")
def delete_budget_category(category_id: int, db: Session = Depends(get_db)):
    return BudgetCategoryService(db).delete_category(category_id)
