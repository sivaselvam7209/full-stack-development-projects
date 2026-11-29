# from fastapi import APIRouter, Depends
# from sqlalchemy.orm import Session

# from app.core.dependencies import get_db
# from app.services.vendor_service import VendorService

# router = APIRouter(prefix="/partner", tags=["partner"])

# # @router.get("/{vendor_id}/dashboard")
# # def get_vendor_dashboard(
# #     vendor_id: int,
# #     db: Session = Depends(get_db)
# # ):
# #     """Get vendor dashboard summary"""
# #     service = VendorService(db)
# #     return service.get_dashboard_summary(vendor_id)

# # @router.get("/{vendor_id}/cruises")
# # def get_vendor_cruises(
# #     vendor_id: int,
# #     db: Session = Depends(get_db)
# # ):
# #     """Get all cruises for vendor (read-only)"""
# #     service = VendorService(db)
# #     return service.get_cruises(vendor_id)

# # @router.get("/{vendor_id}/cruises/{cruise_id}")
# # def get_cruise(
# #     vendor_id: int,
# #     cruise_id: int,
# #     db: Session = Depends(get_db)
# # ):
# #     """Get cruise details (read-only)"""
# #     service = VendorService(db)
# #     return service.get_cruise(cruise_id, vendor_id)

# # @router.get("/{vendor_id}/bookings")
# # def get_vendor_bookings(
# #     vendor_id: int,
# #     db: Session = Depends(get_db)
# # ):
# #     """Get all bookings for vendor's cruises"""
# #     service = VendorService(db)
# #     return service.get_bookings(vendor_id)

# @router.get("/{partner_id}/dashboard")
# def get_vendor_dashboard(
#     partner_id: int,
#     db: Session = Depends(get_db)
# ):
#     """Get vendor dashboard summary"""
#     service = VendorService(db)
#     return service.get_dashboard_summary(partner_id)

from fastapi import APIRouter, Depends, status, Form
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.dependencies import require_admin
from app.services.partner_service import PartnerService
from app.schemas.partner import PartnerApplicationCreate, PartnerApplicationOut

# router = APIRouter(prefix="/partner")
router = APIRouter()


# @router.post("/partner/apply", response_model=PartnerApplicationOut, status_code=status.HTTP_201_CREATED)
@router.post("/apply", response_model=PartnerApplicationOut, status_code=status.HTTP_201_CREATED)
def apply_partner(
    application: PartnerApplicationCreate,
    db: Session = Depends(get_db)
):
    service = PartnerService(db)
    return service.create_application(application)

@router.post("/admin/{admin_id}/requests/{request_id}/approve", status_code=status.HTTP_200_OK)
def approve_request(
    admin_id: int,
    request_id: int,
    admin_remark: str = Form(...),
    block_partner: bool = Form(False),
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    # Use the authenticated admin's real id, not the (possibly stale/hardcoded)
    # value in the URL — reviewed_by_id FK-references admins.id.
    service = PartnerService(db)
    return service.approve_application(request_id, admin.id, admin_remark, block_partner)

@router.post("/admin/{admin_id}/requests/{request_id}/reject", status_code=status.HTTP_200_OK)
def reject_request(
    admin_id: int,
    request_id: int,
    admin_remark: str = Form(...),
    block_partner: bool = Form(False),
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    service = PartnerService(db)
    return service.reject_application(request_id, admin.id, admin_remark, block_partner)

@router.get("/admin/partner-requests", response_model=list[PartnerApplicationOut])
def list_applications(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db)
):
    service = PartnerService(db)
    return service.repo.get_all(skip=skip, limit=limit) 