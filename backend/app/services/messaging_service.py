"""One place that decides who may be texted, sends the text, and logs it (DEV-113, DEV-115).

Who gets what:
- Login and verification codes: anyone who asks for one. Sent by Twilio Verify, not here.
- Invitees (final time, reminders, cancellations): a verified number that checked the box to get texts
  about events they're invited to (SmsConsent), and hasn't replied STOP.
- Host updates: the same, plus the invitee checked "also text me updates from the host" for that event.
- Hosts ("all invitees responded"): checked the SMS box at signup (User.host_alerts_opt_in), no STOP.
Every message, sent or not, is logged per recipient in the notifications table.
"""
import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.adapters.sms_adapter import get_sms_adapter
from app.core.encryption import decrypt_phone
from app.models.event import Event
from app.models.invitee import Invitee, SmsConsent, SmsOptOut
from app.models.notification import Notification
from app.models.user import User
from app.services import sms_templates

logger = logging.getLogger("tentative.messaging")


class MessagingService:
    # ------------------------------------------------------------ consent

    def is_opted_out(self, phone_hash: Optional[str], db: Session) -> bool:
        return bool(phone_hash) and db.query(SmsOptOut).filter(SmsOptOut.phone_hash == phone_hash).first() is not None

    def has_consent(self, phone_hash: Optional[str], db: Session) -> bool:
        return bool(phone_hash) and db.query(SmsConsent).filter(SmsConsent.phone_hash == phone_hash).first() is not None

    def record_consent(self, phone_hash: str, source: str, db: Session) -> None:
        """They checked the box. Checking it again also undoes an earlier STOP."""
        if not self.has_consent(phone_hash, db):
            db.add(SmsConsent(phone_hash=phone_hash, source=source, created_at=datetime.now(timezone.utc)))
        db.query(SmsOptOut).filter(SmsOptOut.phone_hash == phone_hash).delete()
        db.commit()

    def opt_out(self, phone_hash: str, db: Session) -> None:
        if not self.is_opted_out(phone_hash, db):
            db.add(SmsOptOut(phone_hash=phone_hash, created_at=datetime.now(timezone.utc)))
            db.commit()

    def opt_in_again(self, phone_hash: str, db: Session) -> None:
        """START or UNSTOP: undo a STOP. Consent they gave before comes back with it."""
        db.query(SmsOptOut).filter(SmsOptOut.phone_hash == phone_hash).delete()
        db.commit()

    def can_text_invitee(self, invitee: Invitee, db: Session, host_update: bool = False) -> bool:
        if not invitee.phone_hash or not self.has_consent(invitee.phone_hash, db):
            return False
        if self.is_opted_out(invitee.phone_hash, db):
            return False
        return invitee.host_updates_opt_in or not host_update

    def can_alert_host(self, user: User, db: Session) -> bool:
        return bool(user.host_alerts_opt_in) and not self.is_opted_out(user.phone_hash, db)

    # ------------------------------------------------------------ sending

    def send(self, phone: Optional[str], body: str, notification_type: str, db: Session,
             recipient: str, event: Optional[Event] = None, user_id: Optional[int] = None) -> bool:
        """Text one person and log it. Returns whether the text went out."""
        ok = bool(phone) and get_sms_adapter().send_notification(phone, body)
        db.add(Notification(
            user_id=user_id,
            event_id=event.id if event else None,
            recipient=recipient,
            message=body,
            notification_type=notification_type,
            status="sent" if ok else "failed",
            sent_at=datetime.now(timezone.utc),
        ))
        db.commit()
        if not ok:
            logger.warning(f"{notification_type} text to {recipient} failed")
        return ok

    def log_only(self, body: str, notification_type: str, db: Session, recipient: str,
                 event: Optional[Event] = None, user_id: Optional[int] = None) -> None:
        """An in-app notice that is never texted (for example a single RSVP change)."""
        db.add(Notification(user_id=user_id, event_id=event.id if event else None, recipient=recipient,
                            message=body, notification_type=notification_type, status="logged",
                            sent_at=datetime.now(timezone.utc)))
        db.commit()

    def text_invitee(self, event: Event, invitee: Invitee, body: str, notification_type: str, db: Session,
                     host_update: bool = False) -> bool:
        if not self.can_text_invitee(invitee, db, host_update=host_update):
            return False
        return self.send(decrypt_phone(invitee.phone_encrypted), body, notification_type, db,
                         recipient=invitee.name, event=event)

    def text_host(self, event: Event, body: str, notification_type: str, db: Session) -> bool:
        host = event.creator
        if not host:
            return False
        if not self.can_alert_host(host, db):
            self.log_only(body, notification_type, db, recipient=host.name, event=event, user_id=host.id)
            return False
        return self.send(decrypt_phone(host.phone_number_encrypted), body, notification_type, db,
                         recipient=host.name, event=event, user_id=host.id)

    def send_opt_in_confirmation(self, phone: str, db: Session, recipient: str) -> bool:
        return self.send(phone, sms_templates.opt_in_confirmation(), "opt_in_confirmation", db, recipient=recipient)


messaging_service = MessagingService()
