#request_service.py                                                                  import asyncio
import asyncio
import json
import logging
import os
from datetime import datetime
from typing import List
 
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
 
from app.repositories.request_repository import RequestRepository
from app.repositories.cruise_repository import CruiseRepository
from app.repositories.user_repository import UserRepository
from app.repositories.admin_repository import AdminRepository
from app.schemas.request import AddCruiseRequestForm, UpdateCruiseRequestForm, DeleteCruiseRequestForm, RequestReview
from app.db.session import SessionLocal
from app.models.cruise_image import CruiseImage
 
logger = logging.getLogger(__name__)
 
class RequestService:
    def __init__(self, db: Session):
        self.db = db
        self.request_repo = RequestRepository(db)
        self.cruise_repo = CruiseRepository(db)
        self.user_repo = UserRepository(db)
        self.admin_repo = AdminRepository(db)
 
    def check_vendor_block_status(self, vendor_id: int):
        vendor = self.user_repo.get(vendor_id)
        if not vendor or vendor.role != "vendor":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found")
        recent_requests = self.request_repo.get_vendor_request_count(vendor_id, 30)
        if recent_requests > 10:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Too many requests. Please contact admin.")
 
    async def request_add_cruise(self, vendor_id: int, form_data: AddCruiseRequestForm, images: List[str] = None) -> dict:
        self.check_vendor_block_status(vendor_id)
        request_data = {
            "request_type": "add_cruise",
            "cruise_name": form_data.name,
            "cruise_description": form_data.description,
            "cruise_destination": form_data.destination,
            "cruise_duration_days": form_data.duration_days,
            "cruise_duration_nights": form_data.duration_nights,
            "cruise_base_price": form_data.base_price,
            "cruise_currency": form_data.currency,
            "cruise_departure_port": form_data.departure_port,
            "cruise_arrival_port": form_data.arrival_port,
            "cruise_route_type": form_data.route_type,
            "cruise_start_date": datetime.fromisoformat(form_data.start_date),
            "cruise_end_date": datetime.fromisoformat(form_data.end_date),
            "cruise_max_capacity": form_data.max_capacity,
            "description": form_data.reason,
            "status": "pending"
        }
        request = await asyncio.to_thread(self.request_repo.create_request, vendor_id, request_data)
        if images:
            # Store image paths as JSON string
            await asyncio.to_thread(self.request_repo.update, request.id, cruise_images=json.dumps(images))
        return {
            "message": "Add cruise request submitted successfully",
            "request_id": request.id,
            "images_uploaded": len(images) if images else 0,
            "status": "pending"
        }
 
    async def request_update_cruise(self, vendor_id: int, cruise_id: int, form_data: UpdateCruiseRequestForm, new_images: List[str] = None) -> dict:
        self.check_vendor_block_status(vendor_id)
        cruise = await asyncio.to_thread(self.cruise_repo.get, cruise_id)
        if not cruise or cruise.vendor_id != vendor_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cruise not found or not owned by you")
        request_data = {
            "request_type": "update_cruise",
            "cruise_id": cruise_id,
            "description": form_data.reason,
            "status": "pending"
        }
        if form_data.name:
            request_data["cruise_name"] = form_data.name
        if form_data.description:
            request_data["cruise_description"] = form_data.description
        if form_data.destination:
            request_data["cruise_destination"] = form_data.destination
        if form_data.duration_days is not None:
            request_data["cruise_duration_days"] = form_data.duration_days
        if form_data.duration_nights is not None:
            request_data["cruise_duration_nights"] = form_data.duration_nights
        if form_data.base_price is not None:
            request_data["cruise_base_price"] = form_data.base_price
        if form_data.departure_port:
            request_data["cruise_departure_port"] = form_data.departure_port
        if form_data.arrival_port:
            request_data["cruise_arrival_port"] = form_data.arrival_port
        if form_data.route_type:
            request_data["cruise_route_type"] = form_data.route_type
        if form_data.start_date:
            request_data["cruise_start_date"] = datetime.fromisoformat(form_data.start_date)
        if form_data.end_date:
            request_data["cruise_end_date"] = datetime.fromisoformat(form_data.end_date)
        if form_data.max_capacity is not None:
            request_data["cruise_max_capacity"] = form_data.max_capacity
 
        request = await asyncio.to_thread(self.request_repo.create_request, vendor_id, request_data)
        if new_images:
            await asyncio.to_thread(self.request_repo.update, request.id, cruise_images=json.dumps(new_images))
        return {
            "message": "Update cruise request submitted successfully",
            "request_id": request.id,
            "images_uploaded": len(new_images) if new_images else 0,
            "status": "pending"
        }
 
    async def request_delete_cruise(self, vendor_id: int, cruise_id: int, reason: str) -> dict:
        self.check_vendor_block_status(vendor_id)
        cruise = await asyncio.to_thread(self.cruise_repo.get, cruise_id)
        if not cruise or cruise.vendor_id != vendor_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cruise not found or not owned by you")
        request = await asyncio.to_thread(
            self.request_repo.create_request,
            vendor_id,
            {
                "request_type": "delete_cruise",
                "cruise_id": cruise_id,
                "cruise_name": cruise.name,
                "description": reason,
                "status": "pending"
            }
        )
        return {"message": "Delete cruise request submitted successfully", "request_id": request.id, "status": "pending"}
 
    async def get_vendor_requests(self, vendor_id: int) -> list:
        requests = await asyncio.to_thread(self.request_repo.get_vendor_requests, vendor_id)
        result = []
        for r in requests:
            result.append({
                "id": r.id,
                "request_type": r.request_type,
                "cruise_name": r.cruise_name or (r.cruise.name if r.cruise else None),
                "cruise_destination": r.cruise_destination,
                "cruise_duration_days": r.cruise_duration_days,
                "cruise_base_price": r.cruise_base_price,
                "cruise_images": json.loads(r.cruise_images) if r.cruise_images else [],
                "status": r.status,
                "description": r.description,
                "admin_remark": r.admin_remark,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None
            })
        return result
 
    async def get_vendor_request_detail(self, request_id: int, vendor_id: int) -> dict:
        request = await asyncio.to_thread(self.request_repo.get_vendor_request, request_id, vendor_id)
        if not request:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
        return {
            "id": request.id,
            "request_type": request.request_type,
            "cruise": {"id": request.cruise.id if request.cruise else None, "name": request.cruise.name if request.cruise else None},
            "requested_cruise": {
                "name": request.cruise_name,
                "description": request.cruise_description,
                "destination": request.cruise_destination,
                "duration_days": request.cruise_duration_days,
                "duration_nights": request.cruise_duration_nights,
                "base_price": request.cruise_base_price,
                "departure_port": request.cruise_departure_port,
                "arrival_port": request.cruise_arrival_port,
                "route_type": request.cruise_route_type,
                "start_date": request.cruise_start_date.isoformat() if request.cruise_start_date else None,
                "end_date": request.cruise_end_date.isoformat() if request.cruise_end_date else None,
                "max_capacity": request.cruise_max_capacity,
                "images": json.loads(request.cruise_images) if request.cruise_images else []
            },
            "description": request.description,
            "status": request.status,
            "admin_remark": request.admin_remark,
            "created_at": request.created_at.isoformat() if request.created_at else None,
            "reviewed_at": request.reviewed_at.isoformat() if request.reviewed_at else None,
            "reviewed_by": request.admin.full_name if request.admin else None
        }
 
    async def get_pending_requests(self, admin_id: int) -> list:
        admin = await asyncio.to_thread(self.admin_repo.get, admin_id)
        if not admin:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Admin not found")
        requests = await asyncio.to_thread(self.request_repo.get_pending_requests, admin_id)
        return [
            {
                "id": r.id,
                "vendor_name": r.vendor.full_name,
                "vendor_email": r.vendor.email,
                "request_type": r.request_type,
                "cruise_name": r.cruise_name or (r.cruise.name if r.cruise else None),
                "description": r.description,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "has_images": bool(r.cruise_images)
            }
            for r in requests
        ]
 
    async def get_request_detail(self, request_id: int, admin_id: int) -> dict:
        admin = await asyncio.to_thread(self.admin_repo.get, admin_id)
        if not admin:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Admin not found")
        request = await asyncio.to_thread(self.request_repo.get_request_detail, request_id)
        if not request:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
        return {
            "id": request.id,
            "vendor": {
                "id": request.vendor.id,
                "name": request.vendor.full_name,
                "email": request.vendor.email,
                "total_requests": await asyncio.to_thread(self.request_repo.get_vendor_request_count, request.vendor.id)
            },
            "request_type": request.request_type,
            "current_cruise": {"id": request.cruise.id if request.cruise else None, "name": request.cruise.name if request.cruise else None, "current_status": request.cruise.status if request.cruise else None} if request.cruise else None,
            "requested_cruise": {
                "name": request.cruise_name,
                "description": request.cruise_description,
                "destination": request.cruise_destination,
                "duration_days": request.cruise_duration_days,
                "duration_nights": request.cruise_duration_nights,
                "base_price": request.cruise_base_price,
                "currency": request.cruise_currency,
                "departure_port": request.cruise_departure_port,
                "arrival_port": request.cruise_arrival_port,
                "route_type": request.cruise_route_type,
                "start_date": request.cruise_start_date.isoformat() if request.cruise_start_date else None,
                "end_date": request.cruise_end_date.isoformat() if request.cruise_end_date else None,
                "max_capacity": request.cruise_max_capacity,
                "images": json.loads(request.cruise_images) if request.cruise_images else []
            },
            "description": request.description,
            "status": request.status,
            "created_at": request.created_at.isoformat() if request.created_at else None
        }
 
    async def review_request(self, request_id: int, admin_id: int, review: RequestReview) -> dict:
        # Fetch request in main thread
        request = await asyncio.to_thread(self.request_repo.get_request_detail, request_id)
        if not request:
            raise HTTPException(status_code=404, detail="Request not found")
 
        # Update request status
        update_data = {
            "status": review.status,
            "admin_remark": review.admin_remark,
            "reviewed_by": admin_id,
            "reviewed_at": datetime.utcnow()
        }
        await asyncio.to_thread(self.request_repo.update, request_id, **update_data)
 
        # If approved, process in separate thread with fresh session
        if review.status == "approved":
            logger.info(f"Approving request {request_id} – starting processing thread")
            await asyncio.to_thread(self._process_approved_request_by_id, request_id)
 
        if review.block_vendor:
            await asyncio.to_thread(self.user_repo.update, request.vendor_id, is_blocked=True)
 
        return {"message": f"Request {review.status.value} successfully", "request_id": request_id}
 
    def _process_approved_request_by_id(self, request_id: int):
            """Process an approved request using a fresh database session."""
            logger.info(f"Processing approved request {request_id} in thread")

            db = SessionLocal()

            try:
                request_repo = RequestRepository(db)
                cruise_repo = CruiseRepository(db)

                request = request_repo.get_request_detail(request_id)

                if not request:
                    logger.error(f"Request {request_id} not found")
                    return

                # -----------------------------
                # ADD CRUISE
                # -----------------------------
                if request.request_type == "add_cruise":

                    cruise_data = {
                        "name": request.cruise_name,
                        "description": request.cruise_description,
                        "destination": request.cruise_destination,
                        "duration_days": request.cruise_duration_days,
                        "duration_nights": request.cruise_duration_nights,
                        "base_price": request.cruise_base_price,
                        "currency": request.cruise_currency,
                        "departure_port": request.cruise_departure_port,
                        "arrival_port": request.cruise_arrival_port,
                        "route_type": request.cruise_route_type,
                        "start_date": request.cruise_start_date.date() if request.cruise_start_date else None,
                        "end_date": request.cruise_end_date.date() if request.cruise_end_date else None,
                        "max_capacity": request.cruise_max_capacity,
                        "vendor_id": request.vendor_id,
                        "status": "active"
                    }

                    new_cruise = cruise_repo.create(**cruise_data)

                    logger.info(f"Created cruise {new_cruise.id}")

                    # -----------------------------
                    # TRANSFER IMAGES
                    # -----------------------------
                    if request.cruise_images:

                        image_paths = json.loads(request.cruise_images)
                        saved_images = 0

                        for idx, path in enumerate(image_paths):

                            image_url = path.replace("\\", "/")

                            # Absolute path check
                            absolute_path = os.path.join(os.getcwd(), image_url)

                            if not os.path.exists(absolute_path):
                                logger.warning(f"Image file not found: {absolute_path}")

                            image = CruiseImage(
                                cruise_id=new_cruise.id,
                                image_url=image_url,
                                is_primary=(idx == 0)
                            )

                            db.add(image)
                            saved_images += 1

                        db.commit()

                        logger.info(f"{saved_images} images saved for cruise {new_cruise.id}")

                    else:
                        logger.info("No images found in request")

                # -----------------------------
                # UPDATE CRUISE
                # -----------------------------
                elif request.request_type == "update_cruise" and request.cruise_id:

                    cruise = cruise_repo.get(request.cruise_id)

                    if cruise:

                        update_data = {}

                        if request.cruise_name:
                            update_data["name"] = request.cruise_name

                        if request.cruise_description:
                            update_data["description"] = request.cruise_description

                        if request.cruise_destination:
                            update_data["destination"] = request.cruise_destination

                        if request.cruise_duration_days:
                            update_data["duration_days"] = request.cruise_duration_days

                        if request.cruise_duration_nights:
                            update_data["duration_nights"] = request.cruise_duration_nights

                        if request.cruise_base_price:
                            update_data["base_price"] = request.cruise_base_price

                        if request.cruise_departure_port:
                            update_data["departure_port"] = request.cruise_departure_port

                        if request.cruise_arrival_port:
                            update_data["arrival_port"] = request.cruise_arrival_port

                        if request.cruise_route_type:
                            update_data["route_type"] = request.cruise_route_type

                        if request.cruise_start_date:
                            update_data["start_date"] = request.cruise_start_date.date()

                        if request.cruise_end_date:
                            update_data["end_date"] = request.cruise_end_date.date()

                        if request.cruise_max_capacity:
                            update_data["max_capacity"] = request.cruise_max_capacity

                        cruise_repo.update(request.cruise_id, **update_data)

                        # Add new images
                        if request.cruise_images:

                            image_paths = json.loads(request.cruise_images)

                            for path in image_paths:

                                image_url = path.replace("\\", "/")

                                image = CruiseImage(
                                    cruise_id=request.cruise_id,
                                    image_url=image_url,
                                    is_primary=False
                                )

                                db.add(image)

                            db.commit()

                # -----------------------------
                # DELETE CRUISE
                # -----------------------------
                elif request.request_type == "delete_cruise" and request.cruise_id:

                    cruise_repo.delete(request.cruise_id)

            except Exception as e:

                logger.exception(f"Error processing request {request_id}: {e}")
                db.rollback()

            finally:

                db.close()
        