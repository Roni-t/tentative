"""Replies people send to our texts (DEV-115). Twilio posts each inbound SMS here.

Keywords match the A2P 10DLC campaign registration, and so do the replies. Advanced Opt-Out must be off on
the Twilio Messaging Service so this is the only thing that answers (otherwise people get two replies).
"""
import logging
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import settings
from app.core.encryption import hash_phone, validate_phone
from app.database import get_db
from app.services import sms_templates
from app.services.messaging_service import messaging_service

logger = logging.getLogger("tentative.sms")
router = APIRouter(prefix="/api/sms", tags=["Invitees & SMS"])

OPT_OUT = {"STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"}
OPT_IN = {"START", "UNSTOP"}
HELP = {"HELP", "INFO"}


def _twiml(message: str = "") -> Response:
    body = f"<Message>{escape(message)}</Message>" if message else ""
    return Response(content=f'<?xml version="1.0" encoding="UTF-8"?><Response>{body}</Response>',
                    media_type="application/xml")


def _public_url(request: Request) -> str:
    """The URL Twilio called, as Twilio saw it. Render ends https before the app, so trust its forwarded headers."""
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    host = request.headers.get("x-forwarded-host", request.headers.get("host", request.url.netloc))
    query = f"?{request.url.query}" if request.url.query else ""
    return f"{proto}://{host}{request.url.path}{query}"


def _from_twilio(request: Request, form: dict) -> bool:
    if not settings.uses_twilio_verify:
        return True  # console mode (local dev and tests): nothing to check against
    from twilio.request_validator import RequestValidator
    signature = request.headers.get("x-twilio-signature", "")
    return RequestValidator(settings.TWILIO_AUTH_TOKEN).validate(_public_url(request), form, signature)


@router.post("/inbound")
async def inbound(request: Request, db: Session = Depends(get_db)):
    """Handle STOP / START / HELP (any case, surrounding spaces ignored). Anything else gets no reply."""
    form = dict(await request.form())
    if not _from_twilio(request, form):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid Twilio signature.")

    keyword = str(form.get("Body", "")).strip().upper()
    try:
        phone_hash = hash_phone(validate_phone(str(form.get("From", ""))))
    except ValueError:
        return _twiml()

    if keyword in OPT_OUT:
        messaging_service.opt_out(phone_hash, db)
        return _twiml(sms_templates.opted_out())
    if keyword in OPT_IN:
        messaging_service.opt_in_again(phone_hash, db)
        return _twiml(sms_templates.opt_in_confirmation())
    if keyword in HELP:
        return _twiml(sms_templates.help_reply())
    return _twiml()
