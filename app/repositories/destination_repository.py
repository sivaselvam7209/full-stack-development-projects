# from fastapi import HTTPException, status
# from sqlalchemy.orm import Session
# from sqlalchemy.exc import IntegrityError
# from app.models.destination import Destination
# from app.schemas.destination import DestinationCreate, DestinationUpdate
 
 
# class DestinationRepository:
#     def __init__(self, db: Session):
#         self.db = db
 
#     # ✅ Get all destinations
#     def get_all(self):
#         return self.db.query(Destination).order_by(Destination.id.asc()).all()
 
#     # ✅ Get destination by ID
#     def get_by_id(self, destination_id: int):
#         destination = self.db.query(Destination).filter(Destination.id == destination_id).first()
#         if not destination:
#             raise HTTPException(
#                 status_code=status.HTTP_404_NOT_FOUND,
#                 detail="Destination not found"
#             )
#         return destination
 
#     # ✅ Create destination
#     # def create(self, destination_data: DestinationCreate):
#     #     db_destination = Destination(**destination_data.model_dump())
 
#     #     try:
#     #         self.db.add(db_destination)
#     #         self.db.commit()
#     #         self.db.refresh(db_destination)
#     #         return db_destination
 
#     #     except IntegrityError:
#     #         self.db.rollback()
#     #         raise HTTPException(
#     #             status_code=status.HTTP_400_BAD_REQUEST,
#     #             detail="Destination name already exists"
#     #         )
 
#     # ✅ Update destination
#     def update(self, destination_id: int, update_data: DestinationUpdate):
#         destination = self.get_by_id(destination_id)
 
#         for field, value in update_data.model_dump(exclude_unset=True).items():
#             setattr(destination, field, value)
 
#         try:
#             self.db.commit()
#             self.db.refresh(destination)
#             return destination
 
#         except IntegrityError:
#             self.db.rollback()
#             raise HTTPException(
#                 status_code=status.HTTP_400_BAD_REQUEST,
#                 detail="Destination name already exists"
#             )
 
#     # ✅ Delete destination
#     def delete(self, destination_id: int):
#         destination = self.get_by_id(destination_id)
 
#         self.db.delete(destination)
#         self.db.commit()
 
#         return {"message": "Destination deleted successfully"}