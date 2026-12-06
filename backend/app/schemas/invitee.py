from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class InviteeCreatePayload(BaseModel):
    name: str = Field(..., max_length=512)


class InviteeOut(BaseModel):
    id: int
    name: str
    responded_at: Optional[datetime] = None
    reminder_sent_at: Optional[datetime] = None
    joined_via_link: bool = False
    can_text: bool = False
    sms_opted_out: bool = False
    response_token: str
    link: str
    rsvp_status: Optional[str] = None  # going / maybe / not_going, after the host picks a time
    rsvp_link: str


class GuestOut(BaseModel):
    """The invitee list as invitees see it (DEV-175): names and status only, no links, tokens or text settings."""
    id: int
    name: str
    responded: bool
    joined_via_link: bool = False
    rsvp_status: Optional[str] = None


class InviteePhonePayload(BaseModel):
    phone: str = Field(..., max_length=64)


class InviteePhoneVerifyPayload(BaseModel):
    phone: str = Field(..., max_length=64)
    code: str = Field(..., max_length=16)
    timezone: Optional[str] = Field(None, max_length=64)
    # The two boxes on the response page (DEV-185). The first is required; both start unchecked.
    texts_opt_in: bool = False
    host_updates_opt_in: bool = False


class InviteePhoneVerifyOut(BaseModel):
    message: str
    has_account: bool  # the number already has an account, so the page offers to log in instead
    account_claim: str  # pass to /account within 15 minutes if they want an account


class InviteeAccountPayload(BaseModel):
    account_claim: str = Field(..., max_length=2048)


class HostUpdatePayload(BaseModel):
    message: str = Field(..., max_length=2000)


class HostUpdateOut(BaseModel):
    preview: str
    recipients_count: int
    opted_out_count: int
    confirm_text: str
    sent_count: int
    message: str


class OptOutPayload(BaseModel):
    phone: str = Field(..., max_length=64)
