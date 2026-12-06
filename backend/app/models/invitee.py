from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database import Base


class Invitee(Base):
    # Someone invited to an event. Their personal link token is also their availability edit_token.
    # The phone fields stay empty until the invitee verifies their own number.
    __tablename__ = "invitees"
    __table_args__ = (UniqueConstraint("event_id", "phone_hash", name="uq_invitee_event_phone"),)

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(128), nullable=False)
    phone_encrypted = Column(String(512), nullable=True)
    phone_hash = Column(String(64), nullable=True, index=True)
    timezone = Column(String(64), nullable=True)  # falls back to the event's timezone
    response_token = Column(String(64), unique=True, index=True, nullable=False)

    joined_via_link = Column(Boolean, default=False, nullable=False)
    responded_at = Column(DateTime, nullable=True)
    reminder_sent_at = Column(DateTime, nullable=True)
    # Checked "also text me updates from the host" when verifying their number (DEV-65, DEV-185)
    host_updates_opt_in = Column(Boolean, default=False, nullable=False)
    # RSVP after the host picks a time, made through the invitee's RSVP link: 'going', 'maybe', 'not_going'
    rsvp_status = Column(String(16), nullable=True)
    rsvp_updated_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    event = relationship("Event")


class RemovedInviteLink(Base):
    # Personal link tokens of invitees the host removed (DEV-176). Kept so the old link can't add the
    # person back as a "joined via link" guest. A new table, so existing databases need no reset.
    __tablename__ = "removed_invite_links"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String(64), unique=True, index=True, nullable=False)
    removed_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)


class SmsOptOut(Base):
    # Phone numbers that replied STOP, stored as hashes only
    __tablename__ = "sms_opt_outs"

    id = Column(Integer, primary_key=True, index=True)
    phone_hash = Column(String(64), unique=True, index=True, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)


class SmsConsent(Base):
    # Numbers that checked the box to get texts about events they're invited to (DEV-185, DEV-186).
    # Kept per number, not per event, so it covers later events too. Hashes only.
    __tablename__ = "sms_consents"

    id = Column(Integer, primary_key=True, index=True)
    phone_hash = Column(String(64), unique=True, index=True, nullable=False)
    source = Column(String(32), nullable=False)  # 'signup' or 'response'
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
