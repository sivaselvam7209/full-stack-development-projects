# from fastapi import APIRouter, Depends, HTTPException, Form
# from sqlalchemy.orm import Session

# from app.core.dependencies import get_db
# from app.services.request_service import RequestService
# from app.schemas.request import RequestReview

# router = APIRouter(prefix="/admin", tags=["Admin Requests"])


# @router.get("/{admin_id}/requests/pending")
# async def get_pending_requests(admin_id: int, db: Session = Depends(get_db)):
#     service = RequestService(db)
#     return await service.get_pending_requests(admin_id)


# @router.get("/{admin_id}/requests/{request_id}")
# async def get_request_detail(
#     admin_id: int,
#     request_id: int,
#     db: Session = Depends(get_db)
# ):
#     """
#     Get detailed information about a specific request including images
#     """
#     service = RequestService(db)
#     return await service.get_request_detail(request_id, admin_id)


# @router.post("/{admin_id}/requests/{request_id}/approve")
# async def approve_request(
#     admin_id: int,
#     request_id: int,
#     admin_remark: str = Form(...),
#     block_vendor: bool = Form(False),
#     db: Session = Depends(get_db)
# ):
#     """
#     Approve a vendor request
#     """
#     review = RequestReview(
#         status="approved",
#         admin_remark=admin_remark,
#         block_vendor=block_vendor
#     )

#     service = RequestService(db)
#     return await service.review_request(request_id, admin_id, review)


# @router.post("/{admin_id}/requests/{request_id}/reject")
# async def reject_request(
#     admin_id: int,
#     request_id: int,
#     admin_remark: str = Form(...),
#     block_vendor: bool = Form(False),
#     db: Session = Depends(get_db)
# ):
#     """
#     Reject a vendor request
#     """

#     if not admin_remark:
#         raise HTTPException(
#             status_code=400,
#             detail="Rejection reason is required"
#         )

#     review = RequestReview(
#         status="rejected",
#         admin_remark=admin_remark,
#         block_vendor=block_vendor
#     )

#     service = RequestService(db)
#     return await service.review_request(request_id, admin_id, review)

# #================================================
# #vendor to partner check an aproved
# #===============================================

# @router.get("/vendor_to_partner_details")
# def vendor_to_partner(db: Session = Depends(get_db)):
#     service = PartnerAgencyService(db)
#     return service.get_partner_agency_list()


# # @router.get("/Approved_vendor")
# # def vendor_to_partner(admin_id:int,user_id:int,Agency_id:int,db: Session = Depends(get_db)):
# #     service = PartnerAgencyService(db)
# #     return service.get_partner_agency_id(admin_id,user_id,Agency_id)

# @router.get("/Approved_vendor")
# def vendor_to_partner(admin_id:int,Agency_id:int,db: Session = Depends(get_db)):
#     service = PartnerAgencyService(db)
#     return service.get_partner_agency_id(admin_id,Agency_id)

# @router.get("/Reject_vendor")
# def vendor_to_partner(admin_id:int,Agency_id:int,db: Session = Depends(get_db)):
#     service = PartnerAgencyService(db)
#     return service.get_partner_agency_id_rejected(admin_id,Agency_id)

# @router.get("/Pending Vendor_to_partner")
# def vendor_to_partner(status:str,db: Session = Depends(get_db)):
#     service = PartnerAgencyService(db)
#     return service.get_partner_agency_status(status)