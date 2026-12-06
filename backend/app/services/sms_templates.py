"""Every text Tentative sends to an event participant (DEV-113, DEV-115).

The wording must match the samples registered with the A2P 10DLC campaign word for word, so change it
there first. Links are full https links on the app's own domain (PUBLIC_APP_URL), never shortened, and
texts never contain phone numbers. Login codes are sent by Twilio Verify and are not listed here.
"""
from app.config import settings

BRAND = "Tentative"


def finalized(event: str, date: str, time: str, link: str) -> str:
    return f"{BRAND}: {event} is set for {date} at {time}. Add it to your calendar: {link} Reply STOP to opt out."


def all_responded(count: int, event: str, link: str) -> str:
    return f"{BRAND}: All {count} invitees have responded to {event}. Pick the final time here: {link} Reply STOP to opt out."


def reminder(host: str, event: str, date: str, link: str) -> str:
    return f"{BRAND}: {host} still needs your availability for {event}. Responses close {date}: {link} Reply STOP to opt out."


def canceled(host: str, event: str, date: str) -> str:
    return f"{BRAND}: {host} canceled {event} on {date}. Reply STOP to opt out."


def host_update(host: str, event: str, message: str) -> str:
    return f"{BRAND}: Update from {host} about {event}: {message} Reply STOP to opt out."


def opt_in_confirmation() -> str:
    return (f"{BRAND}: You're signed up for event texts. Msg frequency varies. Msg & data rates may apply. "
            "Reply HELP for help, STOP to opt out.")


def opted_out() -> str:
    return f"{BRAND}: You've been unsubscribed and will not receive any more texts from us. Reply START to resubscribe."


def help_reply() -> str:
    return (f"{BRAND}: Need help? Email {settings.SUPPORT_EMAIL} or visit {settings.PUBLIC_APP_URL}. "
            "Msg frequency varies. Msg & data rates may apply. Reply STOP to opt out.")
