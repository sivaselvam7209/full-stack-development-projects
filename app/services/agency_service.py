import hashlib
import secrets
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.agency import DistributionAgency, AgencyStatus
from app.repositories.agency_repository import AgencyRepository
from app.schemas.agency import (
    AgencyCreate, AgencyUpdate, AgencyResponse, AgencyCreatedResponse, AgencyCredentialsResponse,
)


def _hash_key(plain_key: str) -> str:
    return hashlib.sha256(plain_key.encode("utf-8")).hexdigest()


class AgencyService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = AgencyRepository(db)

    def _to_response(self, agency: DistributionAgency) -> AgencyResponse:
        return AgencyResponse(
            id=agency.id,
            agency_code=agency.agency_code,
            name=agency.name,
            contact_phone=agency.contact_phone,
            contact_email=agency.contact_email,
            status=agency.status.value if hasattr(agency.status, "value") else str(agency.status),
            commission_rate=agency.commission_rate,
            total_users=agency.total_users,
            credentials_configured=bool(agency.api_key_hash),
            api_key_last4=agency.api_key_last4,
            created_at=agency.created_at,
        )

    def _generate_unique_code(self) -> str:
        for _ in range(20):
            code = f"AG-{secrets.randbelow(900000) + 100000}"
            if not self.repo.get_by_code(code):
                return code
        raise HTTPException(status_code=500, detail="Could not generate a unique agency code, please retry")

    def _generate_key(self) -> tuple[str, str, str]:
        """Returns (plain_key, key_hash, last4). The plain key is only ever
        available at this moment — callers must return it to the admin now."""
        plain_key = f"sk_live_{secrets.token_urlsafe(24)}"
        return plain_key, _hash_key(plain_key), plain_key[-4:]

    def list_agencies(self, search: Optional[str] = None) -> list[AgencyResponse]:
        return [self._to_response(a) for a in self.repo.search(search)]

    def check_email(self, email: str, exclude_id: Optional[int] = None) -> tuple[str, str]:
        """(status, message): 'ok' / 'unknown' (DNS unreachable) are fine;
        'invalid', 'no_domain', 'no_mail', 'taken' are not."""
        from app.utils.email_domain import check_email
        email = (email or "").strip().lower()
        taken = self.db.query(DistributionAgency.id).filter(
            DistributionAgency.contact_email == email,
            DistributionAgency.id != (exclude_id or 0),
        ).first()
        if taken:
            return "taken", "Another agency already uses this email."
        return check_email(email)

    def _require_good_email(self, email: str, exclude_id: Optional[int] = None) -> None:
        status, message = self.check_email(email, exclude_id)
        if status not in ("ok", "unknown"):
            raise HTTPException(status_code=409 if status == "taken" else 400, detail=message)

    def create(self, data: AgencyCreate, admin_id: Optional[int]) -> AgencyCreatedResponse:
        self._require_good_email(str(data.contact_email))
        plain_key, key_hash, last4 = self._generate_key()
        agency = self.repo.create(
            agency_code=self._generate_unique_code(),
            name=data.name.strip(),
            contact_phone=data.contact_phone.strip(),
            contact_email=str(data.contact_email).strip().lower(),
            status=AgencyStatus.ACTIVE,
            commission_rate=data.commission_rate,
            total_users=1,
            api_key_hash=key_hash,
            api_key_last4=last4,
            created_by_admin_id=admin_id,
        )
        return AgencyCreatedResponse(agency=self._to_response(agency), api_key=plain_key)

    def update(self, agency_id: int, data: AgencyUpdate) -> AgencyResponse:
        agency = self.repo.get(agency_id)
        if not agency:
            raise HTTPException(status_code=404, detail="Agency not found")

        if data.name is not None:
            agency.name = data.name.strip()
        if data.contact_phone is not None:
            agency.contact_phone = data.contact_phone.strip()
        if data.contact_email is not None:
            email = str(data.contact_email).strip().lower()
            if email != agency.contact_email:
                self._require_good_email(email, exclude_id=agency.id)
            agency.contact_email = email
        if data.commission_rate is not None:
            agency.commission_rate = data.commission_rate
        if data.status is not None:
            agency.status = AgencyStatus(data.status.value)

        self.db.commit()
        self.db.refresh(agency)
        return self._to_response(agency)

    def toggle_status(self, agency_id: int) -> AgencyResponse:
        agency = self.repo.get(agency_id)
        if not agency:
            raise HTTPException(status_code=404, detail="Agency not found")
        agency.status = AgencyStatus.INACTIVE if agency.status == AgencyStatus.ACTIVE else AgencyStatus.ACTIVE
        self.db.commit()
        self.db.refresh(agency)
        return self._to_response(agency)

    def rotate_key(self, agency_id: int) -> AgencyCredentialsResponse:
        agency = self.repo.get(agency_id)
        if not agency:
            raise HTTPException(status_code=404, detail="Agency not found")
        plain_key, key_hash, last4 = self._generate_key()
        agency.api_key_hash = key_hash
        agency.api_key_last4 = last4
        self.db.commit()
        self.db.refresh(agency)
        return AgencyCredentialsResponse(agency_id=agency.agency_code, api_key=plain_key)

    def delete(self, agency_id: int) -> None:
        from app.models.booking import Booking
        from app.services.distribution_service import DistributionService

        DistributionService(self.db).remove_agency(agency_id)
        # Its bookings stay (they're real trips) — they just lose the link
        self.db.query(Booking).filter(Booking.agency_id == agency_id).update(
            {Booking.agency_id: None}, synchronize_session=False,
        )
        if not self.repo.delete(agency_id):
            raise HTTPException(status_code=404, detail="Agency not found")
