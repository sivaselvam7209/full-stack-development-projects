from sqlalchemy.orm import Session
from app.repositories.partner_repository import PartnerRepository
from app.schemas.partner import PartnerApplicationCreate
from app.models.partner_request import PartnerRequest, RequestStatus
from app.services.email_service import EmailService
from app.core.security import security
from app.core.config import settings
from fastapi import HTTPException, status
from typing import List
import secrets
import string
 
 
class PartnerService:
    def __init__(self, db: Session):
        self.repo = PartnerRepository(db)
        self.email_service = EmailService(db)
 
    def create_application(self, application_data: PartnerApplicationCreate) -> PartnerRequest:
        from app.models.user import User
        import logging
        logger = logging.getLogger(__name__)

        # ── Duplicate email checks ────────────────────────────────────────────
        if self.repo.get_pending_by_email(application_data.agency_email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"field": "agencyEmail", "message": "This email is already registered as an Agency Email."}
            )
        if self.repo.get_pending_by_owner_email(application_data.agency_email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"field": "agencyEmail", "message": "This email is already registered as an Owner Email. Please use a different email."}
            )
        if self.repo.get_pending_by_owner_email(application_data.owner_email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"field": "ownerEmail", "message": "This email is already registered as an Owner Email."}
            )
        if self.repo.get_pending_by_email(application_data.owner_email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"field": "ownerEmail", "message": "This email is already registered as an Agency Email. Please use a different email."}
            )

        # ── Save the partner request as PENDING (awaiting admin review) ───────
        # No account is created and NO credentials are sent yet — those are only
        # issued after an admin approves the application.
        new_request = PartnerRequest(
            region=application_data.region,
            agency_name=application_data.agency_name,
            agency_email=application_data.agency_email,
            agency_address=application_data.agency_address,
            owner_first_name=application_data.owner_first_name,
            owner_last_name=application_data.owner_last_name,
            owner_email=application_data.owner_email,
            state=application_data.state,
            country=application_data.country,
            post_code=application_data.post_code,
            phone=application_data.phone,
            confirmation=application_data.confirmation,
            status=RequestStatus.PENDING,
        )
        created = self.repo.create(new_request)

        owner_email = application_data.owner_email.lower().strip()

        # Notify the admin so the request appears in Partner Management for review.
        try:
            from app.services.notification_service import notify_partner_application
            notify_partner_application(self.repo.db, created.id, created.agency_name)
        except Exception:
            logger.exception("Admin partner-application notification FAILED for %s", owner_email)

        # Acknowledgment email only ("Application Received" — no credentials).
        try:
            logger.info("Sending partner application acknowledgment email to %s", owner_email)
            self._send_submission_email(created)
            logger.info("Partner acknowledgment email sent successfully to %s", owner_email)
        except Exception:
            logger.exception("Partner acknowledgment email FAILED for %s", owner_email)

        return created
 
    def _generate_temp_password(self, length: int = 8) -> str:
        """Generate a secure temporary password with letters, digits and symbols."""
        alphabet = string.ascii_letters + string.digits + "!@#$%"
        while True:
            pwd = "".join(secrets.choice(alphabet) for _ in range(length))
            # Ensure at least one uppercase, one digit, one symbol
            if (any(c.isupper() for c in pwd) and
                any(c.isdigit() for c in pwd) and
                any(c in "!@#$%" for c in pwd)):
                return pwd

    def approve_application(self, request_id: int, admin_id: int, admin_remark: str, block_partner: bool) -> dict:
        from app.models.user import User
        from app.models.partner import Partner, PartnerStatus, PartnerAccess

        partner_request = self.repo.get_by_id(request_id)
        if not partner_request:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found")

        partner_request.status = RequestStatus.APPROVED.value
        partner_request.admin_notes = admin_remark
        # reviewed_by_id FK-references admins.id — only set it if that admin truly
        # exists, otherwise leave it NULL so approval/rejection can't 500 on the FK.
        from app.models.admin import Admin
        partner_request.reviewed_by_id = (
            admin_id if (admin_id and self.repo.db.query(Admin).filter(Admin.id == admin_id).first()) else None
        )

        owner_email = partner_request.owner_email.lower().strip()
        temp_password = None

        user = self.repo.db.query(User).filter(
            User.email.ilike(owner_email)
        ).first()

        if user:
            # Existing traveler account — just upgrade role to partner
            user.role = "partner"
            self.repo.db.commit()
        else:
            # No account exists → auto-create a partner account with temp password
            temp_password = self._generate_temp_password()
            hashed = security.hash_password(temp_password)

            full_name = f"{partner_request.owner_first_name} {partner_request.owner_last_name}".strip()

            new_partner = User(
                full_name=full_name,
                email=owner_email,
                password_hash=hashed,
                mobile_number=partner_request.phone,
                role="partner",
                is_active=True,
            )
            self.repo.db.add(new_partner)
            self.repo.db.commit()
            self.repo.db.refresh(new_partner)
            user = new_partner

        # Ensure the partners table (which drives the admin Partner Management
        # list/company-name column) has a row carrying the agency name from
        # the application — the plain User upgrade above doesn't create one.
        partner_row = self.repo.db.query(Partner).filter(Partner.user_id == user.id).first()
        if partner_row:
            if partner_request.agency_name and not partner_row.company_name:
                partner_row.company_name = partner_request.agency_name
        else:
            self.repo.db.add(Partner(
                user_id=user.id,
                company_name=partner_request.agency_name or "",
                status=PartnerStatus.ACTIVE,
                access=PartnerAccess.ENABLED,
            ))
        self.repo.db.commit()

        updated = self.repo.update(partner_request)

        # Send approval email — non-fatal; approval succeeds even if email fails
        try:
            import logging as _log
            _log.getLogger(__name__).info(
                "Sending approval email to %s (temp_password=%s)",
                updated.owner_email,
                "YES" if temp_password else "NO (existing user upgraded)",
            )
            self._send_approval_email(updated, temp_password)
        except Exception:
            import logging as _log
            _log.getLogger(__name__).exception(
                "Approval email FAILED for %s — approval still succeeded", updated.owner_email
            )

        return {"message": "Request approved successfully", "request_id": request_id}
 
    def reject_application(self, request_id: int, admin_id: int, admin_remark: str, block_partner: bool) -> dict:
        partner_request = self.repo.get_by_id(request_id)
 
        if not partner_request:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found")
 
        partner_request.status = RequestStatus.REJECTED
        partner_request.admin_notes = admin_remark
        # reviewed_by_id FK-references admins.id — only set it if that admin truly
        # exists, otherwise leave it NULL so approval/rejection can't 500 on the FK.
        from app.models.admin import Admin
        partner_request.reviewed_by_id = (
            admin_id if (admin_id and self.repo.db.query(Admin).filter(Admin.id == admin_id).first()) else None
        )
 
        self.repo.db.commit()
 
        self._send_status_email(partner_request)
 
        return {"message": "Request rejected successfully", "request_id": request_id}
 
    def get_all_applications(self, skip: int = 0, limit: int = 100) -> List[PartnerRequest]:
        return self.repo.get_all(skip=skip, limit=limit)
 
    def _send_submission_email(self, partner_request: PartnerRequest):
        subject = "iCruise Partner Application Received"
        full_name = f"{partner_request.owner_first_name} {partner_request.owner_last_name}".strip()
        submitted_on = partner_request.submitted_at.strftime("%d %b %Y, %H:%M") if partner_request.submitted_at else ""

        body = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Application Received</title></head>
<body style="margin:0;padding:0;background:#F1F5F9;font-family:'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F1F5F9;padding:40px 0;">
  <tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" border="0"
           style="max-width:560px;width:100%;border-radius:16px;overflow:hidden;
                  box-shadow:0 4px 24px rgba(0,0,0,0.10);">
      <tr><td style="background:#0B1E3F;padding:28px 36px;text-align:center;">
        <p style="margin:0;font-size:28px;font-weight:900;color:#FFFFFF;letter-spacing:0.12em;text-transform:uppercase;">iCruise</p>
        <p style="margin:5px 0 0;font-size:11px;color:#C9A84C;letter-spacing:0.2em;text-transform:uppercase;font-weight:600;">Explore &#8226; Experience &#8226; Enjoy</p>
      </td></tr>
      <tr><td style="background:#FFFFFF;padding:32px 36px;">
        <p style="margin:0 0 6px;font-size:22px;font-weight:800;color:#0B1E3F;">Application Received &#10003;</p>
        <p style="margin:0 0 20px;font-size:14px;color:#64748B;line-height:1.7;">
          Hi <strong>{full_name}</strong>, thank you for applying to join the iCruise Partner Network.<br>
          Your application for <strong>{partner_request.agency_name}</strong> has been received
          and is currently under review. Our admin team will notify you once a decision is made.
        </p>
        <table width="100%" cellpadding="0" cellspacing="0" border="0"
               style="background:#F8FAFC;border-radius:10px;border:1px solid #E2E8F0;">
          <tr><td style="padding:12px 16px;font-size:13px;color:#64748B;border-bottom:1px solid #E2E8F0;">
            <strong style="color:#0B1E3F;">Agency:</strong>&nbsp; {partner_request.agency_name}
          </td></tr>
          <tr><td style="padding:12px 16px;font-size:13px;color:#64748B;border-bottom:1px solid #E2E8F0;">
            <strong style="color:#0B1E3F;">Owner:</strong>&nbsp; {full_name}
          </td></tr>
          <tr><td style="padding:12px 16px;font-size:13px;color:#64748B;">
            <strong style="color:#0B1E3F;">Submitted:</strong>&nbsp; {submitted_on} UTC
          </td></tr>
        </table>
        <p style="margin:20px 0 0;font-size:12px;color:#94A3B8;">
          If you did not submit this application contact
          <a href="mailto:support@icruise.com" style="color:#2563EB;text-decoration:none;">support@icruise.com</a>
        </p>
      </td></tr>
      <tr><td style="background:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 36px;text-align:center;">
        <p style="margin:0;font-size:11px;color:#CBD5E1;">&copy; 2025 iCruise. All rights reserved.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>"""

        # Send to owner email (primary contact who applied)
        self.email_service._send_email(
            to_email=partner_request.owner_email,
            subject=subject,
            body=body,
        )
        # Also notify agency email if it's a different address
        if partner_request.agency_email and partner_request.agency_email.lower() != partner_request.owner_email.lower():
            self.email_service._send_email(
                to_email=partner_request.agency_email,
                subject=subject,
                body=body,
            )
 
    def _send_approval_email(self, partner_request: PartnerRequest, temp_password: str = None):
        """Send beautiful welcome email — iCruise Partner Network design with inline logo."""
        import smtplib, pathlib
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        from email.mime.image import MIMEImage

        subject    = "Welcome to the iCruise Partner Network!"
        login_url  = f"{settings.FRONTEND_URL}/admin-partner-login"
        owner_email = partner_request.owner_email
        pwd_display = temp_password or "—"

        # Brand colours (lighter palette)
        NAVY  = "#1E4080"
        GOLD  = "#C9A84C"
        LGOLD = "#B8952A"

        # Try to load the real logo for CID embedding
        logo_bytes = None
        try:
            logo_path = (
                pathlib.Path(__file__).parent.parent.parent
                / "iCruise-Frontend" / "src" / "assets" / "icruise-logo.png"
            )
            logo_bytes = logo_path.read_bytes()
        except Exception:
            pass

        # logo_tag — use CID if logo loaded, else styled text fallback
        if logo_bytes:
            logo_tag = '<img src="cid:icruise_logo" alt="iCruise" height="44" style="display:block;height:44px;width:auto;max-width:180px;">'
            footer_logo_tag = '<img src="cid:icruise_logo" alt="iCruise" height="32" style="display:block;height:32px;width:auto;max-width:130px;">'
        else:
            logo_tag = f'<span style="font-size:20px;font-weight:900;"><span style="color:{NAVY};">i</span><span style="color:{GOLD};">Cruise</span></span>'
            footer_logo_tag = f'<span style="font-size:14px;font-weight:900;"><span style="color:{NAVY};">i</span><span style="color:{GOLD};">Cruise</span></span>'

        body = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Welcome to iCruise Partner Network</title></head>
<body style="margin:0;padding:0;background:#EEF2F9;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">

<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#EEF2F9;padding:32px 0;">
<tr><td align="center">
<table width="620" cellpadding="0" cellspacing="0" border="0"
       style="max-width:620px;width:100%;background:#FFFFFF;border-radius:14px;
              overflow:hidden;box-shadow:0 8px 36px rgba(30,64,128,0.13);">

  <!-- ══ HEADER ══ -->
  <tr>
    <td style="background:#FFFFFF;padding:20px 30px;border-bottom:1px solid #E2EBF6;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <!-- Logo -->
          <td style="vertical-align:middle;">
            {logo_tag}
          </td>
          <!-- Tagline right -->
          <td align="right" style="vertical-align:middle;font-size:11px;color:#6B7A99;
                                    font-style:italic;white-space:nowrap;">
            Explore. Experience. Enjoy.
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- ══ HERO BANNER ══ -->
  <tr>
    <td style="background:linear-gradient(135deg,{NAVY} 0%,#2E5DB3 100%);padding:40px 36px 36px;text-align:center;">
      <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:{GOLD};letter-spacing:0.08em;
                 text-transform:uppercase;">Welcome to the</p>
      <p style="margin:0 0 16px;font-size:30px;font-weight:900;color:#FFFFFF;line-height:1.2;">
        iCruise Partner Network!
      </p>
      <div style="height:2px;width:60px;background:{GOLD};margin:0 auto 18px;border-radius:1px;"></div>
      <p style="margin:0 0 26px;font-size:13px;color:#C8D8F5;line-height:1.7;max-width:420px;
                 margin-left:auto;margin-right:auto;">
        We&#39;re thrilled to partner with you. Get ready to offer your clients premium cruise
        experiences, unforgettable destinations, and seamless booking tools.
      </p>
      <a href="{login_url}"
         style="display:inline-block;background:{GOLD};color:#1A2B10;
                 padding:13px 32px;border-radius:8px;text-decoration:none;
                 font-size:13px;font-weight:800;letter-spacing:0.03em;">
        &#9875;&nbsp; Access Your Partner Portal
      </a>
    </td>
  </tr>

  <!-- ══ HELLO PARTNER ══ -->
  <tr>
    <td style="background:#FFFFFF;padding:38px 40px 22px;text-align:center;">
      <div style="width:48px;height:48px;background:{GOLD};border-radius:50%;
                  margin:0 auto 16px;text-align:center;line-height:48px;font-size:24px;color:#FFF;">
        &#10084;
      </div>
      <p style="margin:0 0 8px;font-size:28px;font-weight:900;color:{NAVY};">Hello Partner!</p>
      <p style="margin:0 0 12px;font-size:18px;color:{GOLD};letter-spacing:0.3em;">&#8226; &#8226; &#8226;</p>
      <p style="margin:0;font-size:13px;color:#5A6A8A;line-height:1.8;max-width:440px;
                 margin-left:auto;margin-right:auto;">
        Your <strong style="color:{NAVY};">iCruise Egypt Partner</strong> account is officially active.<br>
        You are now equipped with industry-leading tools to help your clients travel, discover, and cruise.
      </p>
    </td>
  </tr>

  <!-- ══ CREDENTIALS CARD ══ -->
  <tr>
    <td style="background:#FFFFFF;padding:8px 36px 36px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0"
             style="border:2px solid #D0DDF0;border-radius:14px;overflow:hidden;background:#F7FAFF;">
        <!-- Card header -->
        <tr>
          <td style="background:{NAVY};padding:14px 24px;">
            <p style="margin:0;font-size:13px;font-weight:700;color:#FFFFFF;letter-spacing:0.04em;">
              &#128272;&nbsp; Your Login Credentials
            </p>
          </td>
        </tr>
        <!-- Email row -->
        <tr>
          <td style="padding:18px 24px;border-bottom:1px solid #D8E6F5;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="44" style="vertical-align:middle;">
                  <div style="width:36px;height:36px;border:1.5px solid #B0C8E8;border-radius:50%;
                              text-align:center;line-height:34px;font-size:16px;color:#5080B0;">&#9993;</div>
                </td>
                <td style="vertical-align:middle;font-size:13px;font-weight:700;color:#2A3F6A;padding-left:4px;">
                  Your Email
                </td>
                <td align="right" style="vertical-align:middle;">
                  <span style="display:inline-block;background:#DDE9FF;color:#1A50C0;
                               padding:8px 20px;border-radius:24px;font-size:13px;font-weight:600;">
                    {owner_email}
                  </span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <!-- Password row -->
        <tr>
          <td style="padding:18px 24px;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="44" style="vertical-align:middle;">
                  <div style="width:36px;height:36px;border:1.5px solid #B0C8E8;border-radius:50%;
                              text-align:center;line-height:34px;font-size:16px;color:#5080B0;">&#128274;</div>
                </td>
                <td style="vertical-align:middle;font-size:13px;font-weight:700;color:#2A3F6A;padding-left:4px;">
                  Your Password
                </td>
                <td align="right" style="vertical-align:middle;">
                  <span style="display:inline-block;background:#DDE9FF;color:#1A50C0;
                               padding:8px 20px;border-radius:24px;font-size:13px;font-weight:700;
                               letter-spacing:0.1em;font-family:monospace;">
                    {pwd_display}
                  </span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <!-- Tip row -->
        <tr>
          <td style="background:#EBF2FF;padding:10px 24px;border-top:1px solid #D0DDF0;">
            <p style="margin:0;font-size:11px;color:#4A6090;">
              &#9888;&nbsp; Please change your password after your first login for security.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- ══ FEATURES STRIP ══ -->
  <tr>
    <td style="background:{NAVY};padding:32px 20px 28px;">
      <p style="margin:0 0 22px;font-size:12px;font-weight:700;color:{GOLD};text-align:center;
                 letter-spacing:0.12em;text-transform:uppercase;">What You Get as a Partner</p>
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="25%" align="center" style="padding:0 6px;">
            <div style="width:52px;height:52px;background:{GOLD};border-radius:50%;
                        margin:0 auto 10px;text-align:center;line-height:52px;font-size:22px;">&#128674;</div>
            <p style="margin:0;font-size:11px;font-weight:700;color:#FFFFFF;text-align:center;line-height:1.5;">
              Premium<br>Inventory</p>
          </td>
          <td width="25%" align="center" style="padding:0 6px;">
            <div style="width:52px;height:52px;background:{GOLD};border-radius:50%;
                        margin:0 auto 10px;text-align:center;line-height:52px;font-size:22px;">&#128200;</div>
            <p style="margin:0;font-size:11px;font-weight:700;color:#FFFFFF;text-align:center;line-height:1.5;">
              Competitive<br>Commissions</p>
          </td>
          <td width="25%" align="center" style="padding:0 6px;">
            <div style="width:52px;height:52px;background:{GOLD};border-radius:50%;
                        margin:0 auto 10px;text-align:center;line-height:52px;font-size:20px;
                        font-weight:900;color:{NAVY};">%</div>
            <p style="margin:0;font-size:11px;font-weight:700;color:#FFFFFF;text-align:center;line-height:1.5;">
              Exclusive<br>B2B Rates</p>
          </td>
          <td width="25%" align="center" style="padding:0 6px;">
            <div style="width:52px;height:52px;background:{GOLD};border-radius:50%;
                        margin:0 auto 10px;text-align:center;line-height:52px;font-size:22px;">&#127775;</div>
            <p style="margin:0;font-size:11px;font-weight:700;color:#FFFFFF;text-align:center;line-height:1.5;">
              Dedicated<br>Support</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- ══ CTA ══ -->
  <tr>
    <td style="background:#FFFFFF;padding:32px 40px 30px;text-align:center;">
      <p style="margin:0 0 20px;font-size:15px;font-style:italic;font-weight:700;color:{LGOLD};">
        Let&#39;s build extraordinary journeys for your clients!
      </p>
      <a href="{login_url}"
         style="display:inline-block;background:{NAVY};color:#FFFFFF;
                 padding:15px 42px;border-radius:9px;text-decoration:none;
                 font-size:14px;font-weight:800;letter-spacing:0.03em;">
        &#9875;&nbsp; Log In to Dashboard
      </a>
    </td>
  </tr>

  <!-- ══ FOOTER ══ -->
  <tr>
    <td style="background:#F5F8FF;border-top:1px solid #DDE6F5;padding:20px 30px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="vertical-align:middle;">
            <div style="margin-bottom:6px;">{footer_logo_tag}</div>
            <p style="margin:0;font-size:10px;color:#8A9ABB;line-height:1.6;">
              Thank you for partnering with iCruise Egypt.<br>
              We look forward to a highly successful collaboration.
            </p>
          </td>
          <td align="right" style="vertical-align:middle;">
            <p style="margin:0 0 8px;font-size:10px;color:#8A9ABB;text-align:right;">Follow us</p>
            <table cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding-left:6px;">
                  <div style="width:30px;height:30px;background:#1877F2;border-radius:50%;
                              text-align:center;line-height:30px;font-size:14px;font-weight:900;color:#FFF;">f</div>
                </td>
                <td style="padding-left:6px;">
                  <div style="width:30px;height:30px;background:#E1306C;border-radius:50%;
                              text-align:center;line-height:30px;font-size:15px;color:#FFF;">&#128247;</div>
                </td>
                <td style="padding-left:6px;">
                  <div style="width:30px;height:30px;background:#FF0000;border-radius:50%;
                              text-align:center;line-height:30px;font-size:13px;color:#FFF;">&#9654;</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body>
</html>"""

        # Build MIME message — multipart/related so CID inline image works in Gmail/Outlook
        msg = MIMEMultipart("related")
        msg["Subject"] = subject
        msg["From"]    = settings.EMAIL_USERNAME
        msg["To"]      = owner_email

        alt = MIMEMultipart("alternative")
        alt.attach(MIMEText("Welcome to the iCruise Partner Network! Please view this email in an HTML-compatible client.", "plain"))
        alt.attach(MIMEText(body, "html"))
        msg.attach(alt)

        if logo_bytes:
            img_part = MIMEImage(logo_bytes, _subtype="png")
            img_part.add_header("Content-ID", "<icruise_logo>")
            img_part.add_header("Content-Disposition", "inline", filename="icruise-logo.png")
            msg.attach(img_part)

        import logging as _log
        _logger = _log.getLogger(__name__)
        try:
            # The same transport as every other email (timeout + clear failure reason)
            from app.services.email_service import smtp_connection
            server = smtp_connection()
            server.send_message(msg)
            server.quit()
            _logger.info("Partner welcome email sent to %s", owner_email)
        except Exception as e:
            from app.services.email_service import email_problem
            _logger.exception("Partner welcome email ERROR for %s: %s", owner_email, email_problem(e))
            raise

    def _send_status_email(self, partner_request: PartnerRequest):
        """Rejection email — only called for rejected applications."""
        subject = "Your iCruise Partner Application — Update"

        admin_notes_block = (
            f"<p><strong>Reason:</strong> {partner_request.admin_notes}</p>"
            if partner_request.admin_notes else ""
        )

        body = f"""
        <div style="font-family:sans-serif;max-width:600px;margin:auto;">
            <h2 style="color:#dc2626;">Partner Application Status Update</h2>
            <p>Dear <strong>{partner_request.owner_first_name} {partner_request.owner_last_name}</strong>,</p>
            <p>Thank you for applying to become an iCruise Partner Agency.</p>
            <p>After careful review, we regret to inform you that your application for
               <strong>{partner_request.agency_name}</strong> has not been approved at this time.</p>
            {admin_notes_block}
            <p>You are welcome to apply again after addressing the feedback above.</p>
            <p>Thank you for your interest in iCruise.</p>
        </div>
        """

        self.email_service._send_email(
            to_email=partner_request.owner_email,
            subject=subject,
            body=body
        )
 