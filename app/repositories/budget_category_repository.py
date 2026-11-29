from typing import Optional, List
from sqlalchemy.orm import Session, Query
from app.models.budget_category import BudgetCategory
from app.repositories.base_repository import BaseRepository


class BudgetCategoryRepository(BaseRepository[BudgetCategory]):
    def __init__(self, db: Session):
        super().__init__(BudgetCategory, db)
    
    def get_by_name(self, category_name: str) -> Optional[BudgetCategory]:
        """Get budget category by name (any status) — DB unique constraint covers all non-deleted rows."""
        return self.db.query(BudgetCategory).filter(
            BudgetCategory.category_name == category_name,
            BudgetCategory.is_deleted != True,
        ).first()
    
    def get_active_categories(self) -> List[BudgetCategory]:
        """Get all active budget categories"""
        return self.db.query(BudgetCategory).filter(
            BudgetCategory.is_active == True
        ).all()
    
    def get_by_price_range(self, price: float) -> Optional[BudgetCategory]:
        """Find budget category that contains the given price"""
        return self.db.query(BudgetCategory).filter(
            BudgetCategory.min_price <= price,
            BudgetCategory.max_price >= price,
            BudgetCategory.is_active == True
        ).first()
    
    def get_all_query(self) -> Query:
        """Return query object for all categories"""
        return self.db.query(BudgetCategory)