# app/schemas/dashboard.py
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from datetime import date

class DashboardSummary(BaseModel):
    total_cruises: int
    active_cruises: int
    total_bookings: int
    total_revenue: float
    upcoming_sailings: int
    currency: str = "EGP"

class VendorDashboardSummary(DashboardSummary):
    recent_bookings: List[Dict[str, Any]]
    popular_destinations: List[Dict[str, Any]]
    revenue_chart: Optional[Dict[str, List[float]]] = None

class AdminDashboardSummary(DashboardSummary):
    total_vendors: int
    total_travelers: int
    pending_approvals: int