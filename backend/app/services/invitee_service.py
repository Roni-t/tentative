"""Invitees and the texts we send them.

Invitees are added by name and get a personal link. We only text people who
verified their own phone number. Opt-outs (STOP) are honored everywhere.
"""
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.config import settings
from app.core.encryption import decrypt_phone, encrypt_phone, hash_phone, validate_name, validate_phone
from app.core.security import create_access_token, decode_access_token, generate_secure_token
from app.core.timefmt import date_local, format_local, is_valid_timezone, time_local, to_utc
from app.models.availability import Availability
from app.models.event import Event
from app.models.invitee import Invitee, RemovedInviteLink
from app.models.notification import Notification
from app.models.user import User
from app.services.auth_service import auth_service
from app.services.event_service import event_service
from app.services import sms_templates
from app.services.messaging_service import messaging_service


ACCOUNT_CLAIM_MINUTES = 15


def _bad_request(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


class InviteeService:
    # ------------------------------------------------------------ helpers

    def _require_host(self, event_id: int, user: User, db: Session) -> Event:
        event = event_service.get_event(event_id, user, db)
        if not event_service.is_host_or_cohost(event, user, db):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the host or a co-host can do this.")
        return event

    def remove_invitee(self, event_id: int, invitee_id: int, user: User, db: Session) -> None:
        """Host removes someone from the list (DEV-176), before or after the time is set.

        Their availability and RSVP go with them, and their personal link stops working: the token is
        recorded so it can't add them back as a "joined via link" guest.
        """
        event = self._require_host(event_id, user, db)
        invitee = db.query(Invitee).filter(Invitee.id == invitee_id, Invitee.event_id == event.id).first()
        if not invitee:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitee not found.")
        db.query(Availability).filter(
            Availability.event_id == event.id, Availability.edit_token == invitee.response_token
        ).delete(synchronize_session=False)
        if not db.query(RemovedInviteLink).filter(RemovedInviteLink.token == invitee.response_token).first():
            db.add(RemovedInviteLink(event_id=event.id, token=invitee.response_token,
                                     removed_at=datetime.now(timezone.utc)))
        name = invitee.name
        db.delete(invitee)
        db.commit()
        from app.services.heatmap_service import heatmap_service
        heatmap_service.invalidate_cache(event.id)
        event_service.log_change(event.id, user.id, "invitee_removed", f"{name} was removed from the invitee list.", db)

    def is_removed_link(self, token: Optional[str], db: Session) -> bool:
        return bool(token) and db.query(RemovedInviteLink).filter(RemovedInviteLink.token == token).first() is not None

    def respond_link(self, event: Event, invitee: Invitee) -> str:
        return f"{settings.PUBLIC_APP_URL}/events/{event.id}/respond?invite={invitee.response_token}"

    def rsvp_link(self, invitee: Invitee) -> str:
        # Same personal token as the response link, so it works on any device without a login
        return f"{settings.PUBLIC_APP_URL}/rsvp/{invitee.response_token}"

    def finalize_link(self, event: Event) -> str:
        return f"{settings.PUBLIC_APP_URL}/events/{event.id}/finalize"

    def _tz(self, event: Event, invitee: Invitee) -> str:
        return invitee.timezone or event.timezone

    def is_opted_out(self, phone_hash: str, db: Session) -> bool:
        return messaging_service.is_opted_out(phone_hash, db)

    def _host_name(self, event: Event) -> str:
        return event.creator.name if event.creator else "Your host"

    # ------------------------------------------------------------ invitees

    def add_invitee(self, event_id: int, name: str, user: User, db: Session) -> Invitee:
        event = self._require_host(event_id, user, db)
        if event.status != "collecting":
            raise _bad_request("Invitees can only be added while the event is collecting responses.")
        # The host types a label like "Alex", so this is looser than an account name
        clean_name = " ".join((name or "").split())
        if not clean_name or len(clean_name) > 128 or any(ord(ch) < 32 for ch in clean_name):
            raise _bad_request("Enter the invitee's name (up to 128 characters).")

        invitee = Invitee(
            event_id=event.id,
            name=clean_name,
            response_token=generate_secure_token(24),
            created_at=datetime.now(timezone.utc),
        )
        db.add(invitee)
        db.commit()
        db.refresh(invitee)
        return invitee

    def list_invitees(self, event_id: int, user: User, db: Session) -> List[Dict]:
        event = self._require_host(event_id, user, db)
        rows = db.query(Invitee).filter(Invitee.event_id == event_id).order_by(Invitee.created_at, Invitee.id).all()
        return [self.to_out(event, inv, db) for inv in rows]

    # ------------------------------------------------------------ DEV-175: invitees' own view

    def invitee_for_user(self, event_id: int, user: Optional[User], db: Session) -> Optional[Invitee]:
        """The viewer's entry on this event's invitee list, matched by their account's phone number."""
        if not user:
            return None
        return db.query(Invitee).filter(Invitee.event_id == event_id, Invitee.phone_hash == user.phone_hash).first()

    def viewer_invitee(self, event_id: int, token: Optional[str], user: Optional[User], db: Session) -> Optional[Invitee]:
        """The viewer's invitee entry: from the personal or group-link token saved in their browser, else their account.

        Invitees who never made an account are only known by that token. A removed invitee's row is gone, so
        their old token no longer matches.
        """
        if token:
            mine = db.query(Invitee).filter(Invitee.event_id == event_id, Invitee.response_token == token).first()
            if mine:
                return mine
        return self.invitee_for_user(event_id, user, db)

    def attending_events(self, user: User, db: Session) -> List[Event]:
        """Events the user is invited to, leaving out ones they host or co-host."""
        event_ids = [i.event_id for i in db.query(Invitee).filter(Invitee.phone_hash == user.phone_hash).all()]
        events = db.query(Event).filter(Event.id.in_(event_ids)).order_by(Event.created_at.desc()).all()
        return [e for e in events if not event_service.is_host_or_cohost(e, user, db)]

    def list_guests(self, event_id: int, user: Optional[User], db: Session, token: Optional[str] = None) -> List[Dict]:
        event = db.query(Event).filter(Event.id == event_id).first()
        if not event:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
        if not (event_service.is_host_or_cohost(event, user, db) or self.viewer_invitee(event_id, token, user, db)):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only people on this event can see who's invited.")
        rows = db.query(Invitee).filter(Invitee.event_id == event_id).order_by(Invitee.created_at, Invitee.id).all()
        return [{"id": i.id, "name": i.name, "responded": i.responded_at is not None,
                 "joined_via_link": i.joined_via_link, "rsvp_status": i.rsvp_status} for i in rows]

    def to_out(self, event: Event, inv: Invitee, db: Session) -> Dict:
        # Phone numbers are never returned, only whether we can text this person
        opted_out = bool(inv.phone_hash) and self.is_opted_out(inv.phone_hash, db)
        # "Gets texts" on the host's list: verified, agreed to texts, and hasn't replied STOP
        return {
            "id": inv.id,
            "name": inv.name,
            "responded_at": inv.responded_at,
            "reminder_sent_at": inv.reminder_sent_at,
            "joined_via_link": inv.joined_via_link,
            "can_text": messaging_service.can_text_invitee(inv, db),
            "sms_opted_out": opted_out,
            "response_token": inv.response_token,
            "link": self.respond_link(event, inv),
            "rsvp_status": inv.rsvp_status,
            "rsvp_link": self.rsvp_link(inv),
        }

    def regenerate_link(self, event_id: int, invitee_id: int, user: User, db: Session) -> Dict:
        event = self._require_host(event_id, user, db)
        invitee = db.query(Invitee).filter(Invitee.id == invitee_id, Invitee.event_id == event_id).first()
        if not invitee:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitee not found.")
        old_token = invitee.response_token
        invitee.response_token = generate_secure_token(24)
        # Keep their saved availability attached to the new link
        db.query(Availability).filter(
            Availability.event_id == event_id, Availability.edit_token == old_token
        ).update({"edit_token": invitee.response_token})
        db.commit()
        return self.to_out(event, invitee, db)

    # ------------------------------------------------------------ invitee adds their own phone

    def _find_by_token(self, token: str, db: Session) -> Invitee:
        invitee = db.query(Invitee).filter(Invitee.response_token == token).first()
        if not invitee:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This link is not valid.")
        return invitee

    def request_phone_code(self, token: str, phone: str, db: Session) -> Dict:
        self._find_by_token(token, db)
        try:
            normalized = validate_phone(phone)
        except ValueError as e:
            raise _bad_request(str(e))
        return auth_service.send_code(normalized, db)

    def verify_phone(self, token: str, phone: str, code: str, tz: Optional[str], texts_opt_in: bool,
                     host_updates_opt_in: bool, db: Session) -> Dict:
        """Check the code and save the number on the invitee for texts (DEV-65, DEV-185).

        The form exists to sign up for texts, so the consent box is required. No account is created here:
        the response page asks first, and save_to_account does it if they say yes.
        """
        invitee = self._find_by_token(token, db)
        if not texts_opt_in:
            raise _bad_request("Check the box to agree to texts about events you're invited to.")
        try:
            normalized = validate_phone(phone)
        except ValueError as e:
            raise _bad_request(str(e))
        if tz and not is_valid_timezone(tz):
            raise _bad_request(f"Unknown timezone '{tz}'.")
        auth_service.consume_code(normalized, code, db)

        phone_hash = hash_phone(normalized)
        taken = db.query(Invitee).filter(
            Invitee.event_id == invitee.event_id, Invitee.phone_hash == phone_hash, Invitee.id != invitee.id
        ).first()
        if taken:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That number is already on this event.")
        invitee.phone_encrypted = encrypt_phone(normalized)
        invitee.phone_hash = phone_hash
        invitee.timezone = tz or invitee.timezone
        invitee.host_updates_opt_in = bool(host_updates_opt_in)
        db.commit()

        messaging_service.record_consent(phone_hash, "response", db)
        messaging_service.send_opt_in_confirmation(normalized, db, recipient=invitee.name)

        has_account = db.query(User).filter(User.phone_hash == phone_hash).first() is not None
        # Proves for a short while that this browser verified this number, so "save to an account" needs
        # no second code
        claim = create_access_token(
            {"typ": "account_claim", "inv": invitee.id, "ph": phone_hash},
            expires_delta=timedelta(minutes=ACCOUNT_CLAIM_MINUTES),
        )
        return {"message": "Done. We'll text you when the time is set.", "has_account": has_account,
                "account_claim": claim}

    def save_to_account(self, token: str, claim: str, db: Session) -> User:
        """They said yes to "save this to an account": create the account or use the existing one, and attach
        this response to it. The caller signs them in."""
        invitee = self._find_by_token(token, db)
        data = decode_access_token(claim or "")
        if (not data or data.get("typ") != "account_claim" or data.get("inv") != invitee.id
                or not invitee.phone_hash or data.get("ph") != invitee.phone_hash):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED,
                                detail="Verify your number again to save this to an account.")

        user = db.query(User).filter(User.phone_hash == invitee.phone_hash).first()
        if user is None:
            try:
                account_name = validate_name(invitee.name)
            except ValueError:
                account_name = "Tentative User"
            user = User(name=account_name, phone_number_encrypted=invitee.phone_encrypted,
                        phone_hash=invitee.phone_hash, created_at=datetime.now(timezone.utc))
            db.add(user)
            db.flush()
        db.query(Availability).filter(
            Availability.event_id == invitee.event_id, Availability.edit_token == invitee.response_token
        ).update({"user_id": user.id})
        db.commit()
        db.refresh(user)
        return user

    def opt_out(self, phone: str, db: Session) -> None:
        try:
            normalized = validate_phone(phone)
        except ValueError as e:
            raise _bad_request(str(e))
        messaging_service.opt_out(hash_phone(normalized), db)

    # ------------------------------------------------------------ FR-20

    def all_responded(self, event: Event, db: Session) -> bool:
        invitees = db.query(Invitee).filter(Invitee.event_id == event.id).all()
        return bool(invitees) and all(i.responded_at is not None for i in invitees)

    def record_response(self, event: Event, edit_token: str, name: str, user: Optional[User], db: Session) -> None:
        """Called after availability is saved. Marks the invitee as responded.

        Someone who answers through the general link is added to the list as "joined via link".
        Once everyone has responded, the host gets a text.
        """
        invitee = db.query(Invitee).filter(Invitee.event_id == event.id, Invitee.response_token == edit_token).first()
        is_host = user is not None and event_service.is_host_or_cohost(event, user, db)
        if not invitee:
            if is_host:
                return
            invitee = Invitee(event_id=event.id, name=user.name if user else name.strip(), joined_via_link=True,
                              response_token=edit_token, created_at=datetime.now(timezone.utc))
            if user:
                invitee.phone_encrypted = user.phone_number_encrypted
                invitee.phone_hash = user.phone_hash
            db.add(invitee)
        elif user and not is_host and not invitee.phone_hash and not self.invitee_for_user(event.id, user, db):
            # A logged-in person answering on their personal link: link the entry to their account so the
            # event shows under "Attending" (DEV-175). Skipped if they already have their own entry here.
            invitee.phone_encrypted = user.phone_number_encrypted
            invitee.phone_hash = user.phone_hash
            db.commit()
            if invitee.responded_at is not None:
                return
        elif invitee.responded_at is not None:
            if user and not is_host and invitee.joined_via_link and not invitee.phone_hash:
                # They answered as a guest and have since logged in, so the response is theirs
                invitee.phone_encrypted = user.phone_number_encrypted
                invitee.phone_hash = user.phone_hash
                db.commit()
            return
        invitee.responded_at = datetime.now(timezone.utc)
        db.commit()

        if event.status != "collecting" or not self.all_responded(event, db):
            return
        already = db.query(Notification).filter(
            Notification.event_id == event.id, Notification.notification_type == "ready_to_finalize"
        ).first()
        if already:
            return
        count = db.query(Invitee).filter(Invitee.event_id == event.id).count()
        # Texted only if the host checked the SMS box at signup; logged either way so it's sent once
        messaging_service.text_host(
            event, sms_templates.all_responded(count, event.title, self.finalize_link(event)), "ready_to_finalize", db
        )

    # ------------------------------------------------------------ FR-18

    def send_deadline_reminders(self, db: Session, now: Optional[datetime] = None) -> int:
        """Text each invitee who hasn't responded, once, when the deadline is within REMINDER_LEAD_HOURS."""
        now = to_utc(now or datetime.now(timezone.utc))
        lead = timedelta(hours=settings.REMINDER_LEAD_HOURS)
        sent = 0
        events = db.query(Event).filter(Event.status == "collecting", Event.deadline.isnot(None)).all()
        for event in events:
            deadline = to_utc(event.deadline)
            if not (deadline - lead <= now < deadline):
                continue
            pending = db.query(Invitee).filter(
                Invitee.event_id == event.id, Invitee.responded_at.is_(None), Invitee.reminder_sent_at.is_(None)
            ).all()
            for invitee in pending:
                message = sms_templates.reminder(self._host_name(event), event.title,
                                                 format_local(deadline, self._tz(event, invitee)),
                                                 self.respond_link(event, invitee))
                if messaging_service.text_invitee(event, invitee, message, "deadline_reminder", db):
                    invitee.reminder_sent_at = now
                    db.commit()
                    sent += 1
        return sent

    # ------------------------------------------------------------ FR-19

    def host_update(self, event_id: int, message: str, preview: bool, user: User, db: Session) -> Dict:
        event = self._require_host(event_id, user, db)
        body = " ".join((message or "").split())
        if not body:
            raise _bad_request("Write an update to send.")
        if len(body) > settings.HOST_UPDATE_MAX_LENGTH:
            raise _bad_request(f"Updates must be {settings.HOST_UPDATE_MAX_LENGTH} characters or fewer.")

        text = sms_templates.host_update(user.name, event.title, body)
        invitees = db.query(Invitee).filter(Invitee.event_id == event.id).all()
        # Only people who asked for host updates get them (DEV-65). "Turned off texts" counts those who
        # asked for them and later replied STOP.
        wants_updates = [i for i in invitees if i.phone_hash and i.host_updates_opt_in
                         and messaging_service.has_consent(i.phone_hash, db)]
        opted_out = [i for i in wants_updates if self.is_opted_out(i.phone_hash, db)]
        recipients = [i for i in wants_updates if i not in opted_out]

        def plural(n: int) -> str:
            return f"{n} invitee" + ("" if n == 1 else "s")

        confirm = f"Text this update to {plural(len(recipients))}?"
        if opted_out:
            confirm += f" {len(opted_out)} {'has' if len(opted_out) == 1 else 'have'} turned off texts."
        result = {"preview": text, "recipients_count": len(recipients), "opted_out_count": len(opted_out),
                  "confirm_text": confirm}
        if preview:
            return {**result, "sent_count": 0, "message": "Preview only; nothing was sent."}

        sent = sum(1 for i in recipients
                   if messaging_service.text_invitee(event, i, text, "host_update", db, host_update=True))
        # Activity feed (change history) is visible to everyone on the event page, opted out or not
        event_service.log_change(event.id, user.id, "host_update", f"Update from {user.name}: {body}", db)
        return {**result, "sent_count": sent, "message": f"Update sent to {plural(sent)}."}

    # ------------------------------------------------------------ FR-22

    def notify_finalized(self, event: Event, db: Session) -> int:
        """Text each invitee the final time in their own timezone. The link is their RSVP page, which also
        has the add-to-calendar buttons the registered wording promises."""
        start = event.finalized_start_time
        sent = 0
        for invitee in db.query(Invitee).filter(Invitee.event_id == event.id).all():
            tz = self._tz(event, invitee)
            message = sms_templates.finalized(event.title, date_local(start, tz), time_local(start, tz),
                                              self.rsvp_link(invitee))
            if messaging_service.text_invitee(event, invitee, message, "finalized", db):
                sent += 1
        return sent

    def notify_canceled(self, event: Event, db: Session) -> int:
        """Text every invitee who gets texts that the event was canceled."""
        # "on [Date]" is the event's date once a time was set, otherwise the day it was canceled
        when = event.finalized_start_time or datetime.now(timezone.utc)
        sent = 0
        for invitee in db.query(Invitee).filter(Invitee.event_id == event.id).all():
            message = sms_templates.canceled(self._host_name(event), event.title, date_local(when, self._tz(event, invitee)))
            if messaging_service.text_invitee(event, invitee, message, "canceled", db):
                sent += 1
        return sent


invitee_service = InviteeService()
