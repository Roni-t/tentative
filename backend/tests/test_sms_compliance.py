"""A2P 10DLC SMS rules (DEV-113, DEV-115, DEV-185, DEV-186): consent, registered wording, keyword replies, log."""
import pytest
from sqlalchemy import create_engine, inspect, text

from app.core.encryption import hash_phone
from app.database import add_missing_columns
from app.models.invitee import SmsConsent
from app.models.notification import Notification
from app.services import sms_templates
from tests.helpers import add_invitee, create_event, future_slot, register_user, submit_availability

HOST_PHONE = "+19725550142"
SAM = "+14695550166"
SLOT = [{"start_time": "2026-12-05T01:00:00Z", "end_time": "2026-12-05T02:00:00Z"}]
CONFIRM = ("Tentative: You're signed up for event texts. Msg frequency varies. Msg & data rates may apply. "
           "Reply HELP for help, STOP to opt out.")


def texts_to(outbox, phone):
    return [m["message"] for m in outbox if m["kind"] == "notification" and m["phone"] == phone]


def reply(client, body, phone=SAM):
    res = client.post("/api/sms/inbound", data={"From": phone, "Body": body})
    assert res.status_code == 200, res.text
    assert res.headers["content-type"].startswith("application/xml")
    return res.text


def verify_sam(client, host, event, texts_opt_in=True, host_updates=False):
    invitee = add_invitee(client, host, event["id"], "Sam")
    token = invitee["response_token"]
    code = client.post(f"/api/invite/{token}/phone/request-code", json={"phone": SAM}).json()["dev_code"]
    return client.post(f"/api/invite/{token}/phone/verify", json={
        "phone": SAM, "code": code, "texts_opt_in": texts_opt_in, "host_updates_opt_in": host_updates})


@pytest.fixture
def host(client):
    headers = register_user(client, phone=HOST_PHONE, name="Hana Host")
    client.cookies.clear()
    return headers


# ------------------------------------------------------------------ DEV-185: response page opt-in

def test_verifying_needs_the_consent_box(client, host, sms_outbox):
    event = create_event(client, host)
    res = verify_sam(client, host, event, texts_opt_in=False)
    assert res.status_code == 400
    assert texts_to(sms_outbox, SAM) == []


def test_verifying_with_consent_sends_the_confirmation_text(client, db_session, host, sms_outbox):
    event = create_event(client, host)
    assert verify_sam(client, host, event).status_code == 200
    assert texts_to(sms_outbox, SAM) == [CONFIRM]
    assert db_session.query(SmsConsent).filter(SmsConsent.phone_hash == hash_phone(SAM)).one().source == "response"


def test_host_updates_only_go_to_invitees_who_checked_that_box(client, host, sms_outbox):
    event = create_event(client, host)
    add_invitee(client, host, event["id"], "Ann", "+14695550101", host_updates=True)
    add_invitee(client, host, event["id"], "Ben", "+14695550102", host_updates=False)
    sms_outbox.clear()
    res = client.post(f"/api/events/{event['id']}/updates", json={"message": "Bring snacks"}, headers=host).json()
    assert res["sent_count"] == 1
    assert texts_to(sms_outbox, "+14695550101") == [
        "Tentative: Update from Hana Host about Team Dinner: Bring snacks Reply STOP to opt out."]
    assert texts_to(sms_outbox, "+14695550102") == []


def test_consent_covers_later_events_too(client, host, sms_outbox):
    """Checking the box once covers events they're invited to later (so reminders reach them)."""
    first = create_event(client, host, title="First")
    assert verify_sam(client, host, first).status_code == 200
    second = create_event(client, host, title="Second")
    later = add_invitee(client, host, second["id"], "Sam")
    token = later["response_token"]
    code = client.post(f"/api/invite/{token}/phone/request-code", json={"phone": SAM}).json()["dev_code"]
    client.post(f"/api/invite/{token}/phone/verify", json={"phone": SAM, "code": code, "texts_opt_in": True})
    listed = client.get(f"/api/events/{second['id']}/invitees", headers=host).json()
    assert listed[0]["can_text"] is True


# ------------------------------------------------------------------ DEV-186: signup opt-in

def test_signup_without_the_box_gets_no_host_alerts(client, sms_outbox):
    headers = register_user(client, phone="+12145550100", name="Quiet Host")
    client.cookies.clear()
    assert texts_to(sms_outbox, "+12145550100") == []  # no confirmation either
    event = create_event(client, headers)
    invitee = add_invitee(client, headers, event["id"], "Ann")
    submit_availability(client, event["id"], "Ann", SLOT, token=invitee["response_token"])
    assert texts_to(sms_outbox, "+12145550100") == []


def test_signup_with_the_box_gets_confirmation_and_host_alerts(client, sms_outbox):
    headers = register_user(client, phone="+12145550100", name="Loud Host", sms_opt_in=True)
    client.cookies.clear()
    assert texts_to(sms_outbox, "+12145550100") == [CONFIRM]
    event = create_event(client, headers)
    invitee = add_invitee(client, headers, event["id"], "Ann")
    submit_availability(client, event["id"], "Ann", SLOT, token=invitee["response_token"])
    assert texts_to(sms_outbox, "+12145550100")[1:] == [
        f"Tentative: All 1 invitees have responded to Team Dinner. Pick the final time here: "
        f"https://tentative-frontend.onrender.com/events/{event['id']}/finalize Reply STOP to opt out."]


def test_rsvp_changes_are_logged_not_texted(client, db_session, sms_outbox):
    headers = register_user(client, phone="+12145550100", name="Loud Host", sms_opt_in=True)
    client.cookies.clear()
    event = create_event(client, headers)
    invitee = add_invitee(client, headers, event["id"], "Ann")
    start, end = future_slot()
    client.post(f"/api/events/{event['id']}/finalize", json={"start_time": start, "end_time": end}, headers=headers)
    sms_outbox.clear()
    client.cookies.clear()
    assert client.post(f"/api/rsvp/{invitee['response_token']}", json={"status": "going"}).status_code == 200
    assert texts_to(sms_outbox, "+12145550100") == []
    note = db_session.query(Notification).filter(Notification.notification_type == "rsvp_update").one()
    assert note.status == "logged"


# ------------------------------------------------------------------ DEV-115: keyword replies

@pytest.mark.parametrize("word", ["STOP", "stop", " Stop ", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"])
def test_opt_out_keywords(client, host, word, sms_outbox):
    event = create_event(client, host)
    verify_sam(client, host, event)
    xml = reply(client, word)
    assert sms_templates.opted_out() in xml.replace("&apos;", "'")
    assert client.get(f"/api/events/{event['id']}/invitees", headers=host).json()[0]["can_text"] is False


@pytest.mark.parametrize("word", ["START", "unstop"])
def test_opt_in_keywords_undo_stop(client, host, word):
    event = create_event(client, host)
    verify_sam(client, host, event)
    reply(client, "STOP")
    xml = reply(client, word)
    assert CONFIRM in xml.replace("&apos;", "'").replace("&amp;", "&")
    assert client.get(f"/api/events/{event['id']}/invitees", headers=host).json()[0]["can_text"] is True


@pytest.mark.parametrize("word", ["HELP", "info"])
def test_help_keywords(client, word):
    xml = reply(client, word).replace("&amp;", "&")
    assert ("Tentative: Need help? Email kxn210043@utdallas.edu or visit https://tentative-frontend.onrender.com. "
            "Msg frequency varies. Msg & data rates may apply. Reply STOP to opt out.") in xml


def test_other_replies_get_no_answer(client):
    assert "<Message>" not in reply(client, "sounds good!")


def test_stopped_numbers_get_no_event_texts(client, host, sms_outbox):
    event = create_event(client, host)
    verify_sam(client, host, event)
    reply(client, "STOP")
    sms_outbox.clear()
    start, end = future_slot()
    client.post(f"/api/events/{event['id']}/finalize", json={"start_time": start, "end_time": end}, headers=host)
    assert texts_to(sms_outbox, SAM) == []


def test_inbound_checks_the_twilio_signature(client, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "SMS_PROVIDER", "twilio")
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "test-auth-token")
    forged = client.post("/api/sms/inbound", data={"From": SAM, "Body": "STOP"},
                         headers={"X-Twilio-Signature": "forged"})
    assert forged.status_code == 403

    from twilio.request_validator import RequestValidator
    params = {"From": SAM, "Body": "HELP"}
    signature = RequestValidator("test-auth-token").compute_signature("http://testserver/api/sms/inbound", params)
    signed = client.post("/api/sms/inbound", data=params, headers={"X-Twilio-Signature": signature})
    assert signed.status_code == 200


# ------------------------------------------------------------------ DEV-113: templates + log

def test_every_text_matches_a_registered_template_and_is_logged(client, db_session, host, sms_outbox):
    event = create_event(client, host)
    verify_sam(client, host, event)
    start, end = future_slot()
    client.post(f"/api/events/{event['id']}/finalize", json={"start_time": start, "end_time": end}, headers=host)
    client.post(f"/api/events/{event['id']}/cancel", headers=host)
    sent = texts_to(sms_outbox, SAM)
    assert sent[0] == CONFIRM
    assert sent[1].startswith("Tentative: Team Dinner is set for ") and " at " in sent[1]
    assert sent[1].endswith(" Reply STOP to opt out.") and "Add it to your calendar: https://" in sent[1]
    assert sent[2].startswith("Tentative: Hana Host canceled Team Dinner on ")
    assert sent[2].endswith(". Reply STOP to opt out.")
    for body in sent:
        assert body.startswith("Tentative: ") and "+1" not in body  # brand first, never a phone number
    logged = db_session.query(Notification).filter(Notification.notification_type.in_(
        ["opt_in_confirmation", "finalized", "canceled"])).all()
    assert [(n.notification_type, n.status) for n in logged] == [
        ("opt_in_confirmation", "sent"), ("finalized", "sent"), ("canceled", "sent")]


def test_add_missing_columns_upgrades_an_old_database(tmp_path):
    old = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with old.begin() as conn:
        conn.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, name VARCHAR(128))"))
        conn.execute(text("INSERT INTO users (id, name) VALUES (1, 'Old')"))
        conn.execute(text("CREATE TABLE invitees (id INTEGER PRIMARY KEY)"))
        conn.execute(text("CREATE TABLE notifications (id INTEGER PRIMARY KEY)"))
    assert add_missing_columns(old) == ["users.host_alerts_opt_in", "invitees.host_updates_opt_in",
                                        "notifications.status"]
    assert "host_alerts_opt_in" in {c["name"] for c in inspect(old).get_columns("users")}
    with old.connect() as conn:
        assert conn.execute(text("SELECT host_alerts_opt_in FROM users")).scalar() == 0
    assert add_missing_columns(old) == []  # running again changes nothing
