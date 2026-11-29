import secrets
import string
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.partner import Partner, PartnerStatus, PartnerAccess
from app.repositories.partner_management_repository import PartnerManagementRepository
from app.schemas.partner_management import PartnerCreate, PartnerUpdate, PartnerResponse
from app.services.email_service import EmailService
from app.core.security import security


class PartnerManagementService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = PartnerManagementRepository(db)
        self.email_service = EmailService(db)

    def _generate_temp_password(self, length: int = 12) -> str:
        alphabet = string.ascii_letters + string.digits + "!@#$%"
        while True:
            pwd = "".join(secrets.choice(alphabet) for _ in range(length))
            if (any(c.isupper() for c in pwd) and any(c.isdigit() for c in pwd)
                    and any(c in "!@#$%" for c in pwd)):
                return pwd

    def _to_response(self, partner: Partner) -> Optional[PartnerResponse]:
        if not partner.user:
            return None
        return PartnerResponse(
            id=partner.id,
            user_id=partner.user_id,
            partner_name=partner.user.full_name or "",
            company_name=partner.company_name or "",
            email=partner.user.email,
            status=partner.status.value if hasattr(partner.status, "value") else str(partner.status),
            access=partner.access.value if hasattr(partner.access, "value") else str(partner.access),
            suspended_until=(
                partner.suspended_until.date().isoformat()
                if getattr(partner, "suspended_until", None) else None
            ),
        )

    def _sync_partner_rows(self) -> None:
        """Ensure every user with role='partner' has a partners table row."""
        try:
            from app.models.user import UserRole
            existing_user_ids = {p.user_id for p in self.db.query(Partner).all()}
            partner_users = self.db.query(User).filter(User.role == UserRole.PARTNER).all()
            created = False
            for user in partner_users:
                if user.id not in existing_user_ids:
                    self.db.add(Partner(
                        user_id=user.id,
                        company_name="",
                        status=PartnerStatus.ACTIVE,
                        access=PartnerAccess.ENABLED,
                    ))
                    created = True
            if created:
                self.db.commit()
        except Exception:
            self.db.rollback()

    def list_partners(self, status_filter: Optional[str] = None, search: Optional[str] = None) -> List[PartnerResponse]:
        self._sync_partner_rows()
        try:
            partners = self.repo.get_all_with_filters(status=status_filter, search=search)
            results = []
            for p in partners:
                try:
                    resp = self._to_response(p)
                    if resp is not None:
                        results.append(resp)
                except Exception:
                    continue
            return results
        except Exception:
            self.db.rollback()
            return []

    def create_partner(self, data: PartnerCreate, admin_id: int) -> PartnerResponse:
        email = data.email.lower().strip()
        user = self.db.query(User).filter(User.email.ilike(email)).first()
        temp_password = None

        if user:
            if self.repo.get_by_user_id(user.id):
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This email is already a partner")
            user.role = "partner"
            user.full_name = data.partner_name or user.full_name
        else:
            temp_password = self._generate_temp_password()
            user = User(
                full_name=data.partner_name,
                email=email,
                password_hash=security.hash_password(temp_password),
                role="partner",
                is_active=True,
            )
            self.db.add(user)
        self.db.commit()
        self.db.refresh(user)

        partner = Partner(
            user_id=user.id,
            company_name=data.company_name,
            status=PartnerStatus.ACTIVE,
            access=PartnerAccess.ENABLED if data.enable_access else PartnerAccess.DISABLED,
            created_by_admin_id=admin_id,
        )
        self.db.add(partner)
        self.db.commit()
        self.db.refresh(partner)

        self._send_welcome_email(user, data.company_name, temp_password)
        return self._to_response(partner)

    def update_partner(self, partner_id: int, data: PartnerUpdate) -> PartnerResponse:
        partner = self.repo.get(partner_id)
        if not partner:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Partner not found")

        if data.partner_name is not None:
            partner.user.full_name = data.partner_name
        if data.company_name is not None:
            partner.company_name = data.company_name

        email_changed = False
        new_temp_password = None
        if data.email is not None:
            new_email = data.email.lower().strip()
            if new_email != (partner.user.email or "").lower().strip():
                existing = self.db.query(User).filter(
                    User.email.ilike(new_email), User.id != partner.user_id
                ).first()
                if existing:
                    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This email is already used by another account")
                partner.user.email = new_email
                email_changed = True
                # Changing the login email issues a fresh temp password too — the
                # old one shouldn't silently carry over to a different address.
                new_temp_password = self._generate_temp_password()
                partner.user.password_hash = security.hash_password(new_temp_password)
        if data.enable_access is not None:
            partner.access = PartnerAccess.ENABLED if data.enable_access else PartnerAccess.DISABLED

        status_changed_to_suspended = False
        status_changed_to_active = False
        if data.status is not None and data.status != partner.status.value:
            if data.status == PartnerStatus.SUSPENDED.value:
                status_changed_to_suspended = True
            elif data.status == PartnerStatus.ACTIVE.value:
                status_changed_to_active = True
            partner.status = PartnerStatus(data.status)

        # Suspension end date: set when suspending (optional), cleared when reactivating.
        if status_changed_to_suspended or partner.status == PartnerStatus.SUSPENDED:
            from datetime import datetime as _dt
            partner.suspended_at = _dt.utcnow()
            raw = (data.suspended_until or "").strip()
            if raw:
                try:
                    partner.suspended_until = _dt.fromisoformat(raw)
                except ValueError:
                    partner.suspended_until = None   # unparseable → treat as indefinite
            else:
                partner.suspended_until = None       # no date → indefinite
        if status_changed_to_active:
            partner.suspended_until = None

        self.db.commit()
        self.db.refresh(partner)

        if email_changed:
            self._send_email_changed_credentials(partner.user, new_temp_password)
        if status_changed_to_suspended:
            self._send_status_email(partner.user, suspended=True)
        elif status_changed_to_active:
            self._send_status_email(partner.user, suspended=False)

        return self._to_response(partner)

    def _send_email_changed_credentials(self, user: User, temp_password: str):
        body = f"""
        <div style="font-family:sans-serif;max-width:600px;margin:auto;">
            <h2 style="color:#2563eb;">Your iCruise Partner Login Email Has Changed</h2>
            <p>Dear {user.full_name or "Partner"},</p>
            <p>An admin has updated your iCruise Partner Portal login email to this address. Use the credentials below to log in going forward:</p>
            <p><strong>Email:</strong> {user.email}</p>
            <p><strong>Temporary Password:</strong> <code>{temp_password}</code></p>
            <p style="color:#ef4444;">Please log in and change your password immediately.</p>
        </div>
        """
        try:
            self.email_service._send_email(user.email, "iCruise — Your Partner Login Email Has Changed", body)
        except Exception:
            pass

    def _send_welcome_email(self, user: User, company_name: str, temp_password: Optional[str]):
        if temp_password:
            credentials_block = (
                f"<p><strong>Email:</strong> {user.email}</p>"
                f"<p><strong>Temporary Password:</strong> <code>{temp_password}</code></p>"
                f"<p style='color:#ef4444;'>Please log in and change your password immediately.</p>"
            )
        else:
            credentials_block = "<p>Your existing account has been upgraded to <strong>Partner</strong> status.</p>"

        body = f"""
        <div style="font-family:sans-serif;max-width:600px;margin:auto;">
            <h2 style="color:#2563eb;">Welcome to iCruise Partner Portal</h2>
            <p>Dear {user.full_name or "Partner"},</p>
            <p>An account has been created for <strong>{company_name}</strong> on the iCruise Partner Portal.</p>
            {credentials_block}
        </div>
        """
        try:
            self.email_service._send_email(user.email, "Welcome to iCruise — Partner Account Created", body)
        except Exception:
            pass

    def _send_status_email(self, user: User, suspended: bool):
        subject = "Your iCruise Partner Account Has Been Suspended" if suspended else "Your iCruise Partner Account Has Been Reactivated"
        message = (
            "Your partner account access has been suspended. Please contact support for more information."
            if suspended else
            "Your partner account has been reactivated. You can now log in as usual."
        )
        body = f"""
        <div style="font-family:sans-serif;max-width:600px;margin:auto;">
            <h2 style="color:{'#dc2626' if suspended else '#16a34a'};">{subject}</h2>
            <p>Dear {user.full_name or "Partner"},</p>
            <p>{message}</p>
        </div>
        """
        try:
            self.email_service._send_email(user.email, subject, body)
        except Exception:
            pass
