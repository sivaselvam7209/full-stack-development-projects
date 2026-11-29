import re
from typing import List, Optional
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.utils.ar_translate import translate_to_arabic


def _cascade_mappings_inactive(db: Session, field: str, value_id: int) -> int:
    """Set is_active=False on all cruise_mappings where the given FK field matches value_id."""
    from app.models.cruise_mapping import CruiseMapping
    updated = (
        db.query(CruiseMapping)
        .filter(getattr(CruiseMapping, field) == value_id, CruiseMapping.is_active == True)
        .all()
    )
    for m in updated:
        m.is_active = False
    return len(updated)


def _cascade_mappings_reactivate(db: Session, field: str, value_id: int) -> int:
    """Set is_active=True on all cruise_mappings where the given FK field matches value_id."""
    from app.models.cruise_mapping import CruiseMapping
    updated = (
        db.query(CruiseMapping)
        .filter(getattr(CruiseMapping, field) == value_id, CruiseMapping.is_active == False)
        .all()
    )
    for m in updated:
        m.is_active = True
    return len(updated)


def _cascade_mappings_delete(db: Session, field: str, value_id: int) -> int:
    """Hard-delete all cruise_mappings where the given FK field matches value_id."""
    from app.models.cruise_mapping import CruiseMapping
    deleted = (
        db.query(CruiseMapping)
        .filter(getattr(CruiseMapping, field) == value_id)
        .all()
    )
    count = len(deleted)
    for m in deleted:
        db.delete(m)
    return count

from app.repositories.budget_category_repository import BudgetCategoryRepository
from app.schemas.budget_category import (
    BudgetCategoryCreate,
    BudgetCategoryUpdate,
    BudgetCategoryResponse,
    BudgetStatus,
)
from app.models.budget_category import BudgetCategory


SYMBOL_TO_CURRENCY = {
    "$":  "USD",
    "€":  "EUR",
    "£":  "GBP",
    "¥":  "JPY",
    "₹":  "INR",
    "₩":  "KRW",
    "₪":  "ILS",
    "₺":  "TRY",
    "₫":  "VND",
    "₴":  "UAH",
    "₦":  "NGN",
    "₨":  "PKR",
}


def _parse_price_range(range_price: str):
    """Extract min_price, max_price, and currency from a range string like '$300 - $400'."""
    if not range_price:
        return None, None, None
    # detect currency from the first symbol found
    currency = None
    for symbol, code in SYMBOL_TO_CURRENCY.items():
        if symbol in range_price:
            currency = code
            break
    numbers = re.findall(r'[\d,]+', range_price)
    if len(numbers) >= 2:
        try:
            min_val = float(numbers[0].replace(",", ""))
            max_val = float(numbers[1].replace(",", ""))
            return min_val, max_val, currency
        except ValueError:
            pass
    return None, None, currency


class BudgetCategoryService:
    def __init__(self, db: Session):
        self.db = db
        self.repository = BudgetCategoryRepository(db)

    def create_category(self, category_data: BudgetCategoryCreate) -> BudgetCategoryResponse:
        existing = self.repository.get_by_name(category_data.category_name)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Budget category '{category_data.category_name}' already exists"
            )
        min_price, max_price, detected_currency = _parse_price_range(category_data.range_price)
        currency = detected_currency or category_data.currency
        category = BudgetCategory(
            category_name=category_data.category_name,
            category_name_ar=translate_to_arabic(category_data.category_name),
            range_price=category_data.range_price,
            currency=currency,
            status=category_data.status.value,
            min_price=min_price,
            max_price=max_price,
        )
        self.db.add(category)
        self.db.commit()
        self.db.refresh(category)
        return BudgetCategoryResponse.model_validate(category)

    def get_all_categories(self, skip: int = 0, limit: int = 100) -> List[BudgetCategoryResponse]:
        categories = self.db.query(BudgetCategory).filter(
            (BudgetCategory.is_deleted == False) | (BudgetCategory.is_deleted == None)
        ).offset(skip).limit(limit).all()
        return [BudgetCategoryResponse.model_validate(c) for c in categories]

    def get_category_by_id(self, category_id: int) -> BudgetCategoryResponse:
        category = self.db.query(BudgetCategory).filter(BudgetCategory.id == category_id).first()
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Budget category with ID {category_id} not found"
            )
        return BudgetCategoryResponse.model_validate(category)

    def update_category(self, category_id: int, update_data: BudgetCategoryUpdate) -> BudgetCategoryResponse:
        category = self.db.query(BudgetCategory).filter(BudgetCategory.id == category_id).first()
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Budget category with ID {category_id} not found"
            )
        if update_data.category_name and update_data.category_name != category.category_name:
            existing = self.repository.get_by_name(update_data.category_name)
            if existing and existing.id != category_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Budget category '{update_data.category_name}' already exists"
                )
        update_dict = update_data.model_dump(exclude_unset=True)
        for key, value in update_dict.items():
            setattr(category, key, value)
        # Re-translate if name changed
        if "category_name" in update_dict and update_dict["category_name"]:
            ar = translate_to_arabic(update_dict["category_name"])
            if ar:
                category.category_name_ar = ar
        # keep min_price / max_price / currency in sync with range_price
        if "range_price" in update_dict and update_dict["range_price"]:
            min_price, max_price, detected_currency = _parse_price_range(update_dict["range_price"])
            category.min_price = min_price
            category.max_price = max_price
            if detected_currency:
                category.currency = detected_currency
        # Cascade active/inactive state to related cruise_mappings
        # BudgetStatus inherits from str so direct == comparison works for both
        # the enum value and a plain string (avoids str() enum repr bug in Py3.10)
        new_status = update_dict.get("status")
        if new_status == "INACTIVE":
            _cascade_mappings_inactive(self.db, "budget_id", category_id)
        elif new_status == "ACTIVE":
            _cascade_mappings_reactivate(self.db, "budget_id", category_id)
        self.db.commit()
        self.db.refresh(category)
        return BudgetCategoryResponse.model_validate(category)

    def set_status(self, budget_id: int, new_status: BudgetStatus):
        category = self.db.query(BudgetCategory).filter(BudgetCategory.id == budget_id).first()
        if not category:
            raise HTTPException(status_code=404, detail="Budget Not Found")
        category.status = new_status.value
        # Cascade active/inactive state to related cruise_mappings
        if new_status.value == "INACTIVE":
            _cascade_mappings_inactive(self.db, "budget_id", budget_id)
        elif new_status.value == "ACTIVE":
            _cascade_mappings_reactivate(self.db, "budget_id", budget_id)
        self.db.commit()
        self.db.refresh(category)
        return {"message": "Status updated successfully"}

    def delete_category(self, category_id: int) -> dict:
        category = self.db.query(BudgetCategory).filter(BudgetCategory.id == category_id).first()
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Budget category with ID {category_id} not found"
            )
        # Rename to free the unique name so it can be re-created later
        category.category_name = f"__deleted_{category_id}_{category.category_name}"
        category.is_deleted = True
        category.status = "INACTIVE"
        # Cascade: delete all cruise_mappings that used this budget
        _cascade_mappings_delete(self.db, "budget_id", category_id)
        self.db.commit()
        return {"message": "Budget category deleted successfully"}
