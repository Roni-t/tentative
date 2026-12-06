"""Helpers for tests that need a logged-in host, events, and invitees."""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

# A candidate date two weeks out, so a time finalized on it is still in the future whenever the suite runs.
# RSVPs close once the event starts, so tests that RSVP must not finalize on a fixed date that has passed.
FUTURE_DATE = (datetime.now(ZoneInfo("America/Chicago")).date() + timedelta(days=14)).isoformat()


def future_slot(hour: int = 19, hours: int = 2):
    """(start, end) in UTC ISO for FUTURE_DATE at `hour` Chicago time, inside create_event's 17:00-22:00 window."""
    local = datetime.combine(date.fromisoformat(FUTURE_DATE), datetime.min.time(), ZoneInfo("America/Chicago"))
    start = (local + timedelta(hours=hour)).astimezone(timezone.utc)
    end = start + timedelta(hours=hours)
    return start.strftime("%Y-%m-%dT%H:%M:%SZ"), end.strftime("%Y-%m-%dT%H:%M:%SZ")



def register_user(client, phone: str = "+19725550142", name: str = "Test Host", sms_opt_in: bool = False) -> dict:
    """Run the full UC-1 account creation flow and return Authorization headers.
    sms_opt_in checks the signup page's SMS box (host alerts + invited-event texts)."""
    req = client.post("/api/auth/register/request-code", json={"phone": phone, "name": name})
    assert req.status_code == 200, req.text
    code = req.json()["dev_code"]
    verify = client.post("/api/auth/register/verify",
                         json={"phone": phone, "name": name, "code": code, "sms_opt_in": sms_opt_in})
    assert verify.status_code == 201, verify.text
    return {"Authorization": f"Bearer {verify.json()['token']}"}


def login_user(client, phone: str, keep_signed_in: bool = True) -> dict:
    """Run the full UC-2 login flow and return the verify response JSON."""
    req = client.post("/api/auth/login/request-code", json={"phone": phone})
    assert req.status_code == 200, req.text
    code = req.json()["dev_code"]
    verify = client.post(
        "/api/auth/login/verify",
        json={"phone": phone, "code": code, "keep_signed_in": keep_signed_in},
    )
    assert verify.status_code == 200, verify.text
    return verify.json()


def create_event(client, headers: dict, **overrides) -> dict:
    """Create an event as the host and return its JSON."""
    payload = {
        "title": "Team Dinner",
        "location": "ECSS 2.410",
        "timezone": "America/Chicago",
        "candidate_dates": ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", FUTURE_DATE],
        "daily_start_time": "17:00",
        "daily_end_time": "22:00",
        "slot_duration_minutes": 60,
    }
    payload.update(overrides)
    res = client.post("/api/events", json=payload, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def add_invitee(client, headers: dict, event_id: int, name: str, phone: str = None, timezone: str = None,
                host_updates: bool = True, account: bool = False) -> dict:
    """Add an invitee by name. If a phone is given, the invitee also verifies it through their link, checking the
    texts consent box and (unless host_updates=False) the host-updates box. account=True also saves it to an account."""
    res = client.post(f"/api/events/{event_id}/invitees", json={"name": name}, headers=headers)
    assert res.status_code == 201, res.text
    invitee = res.json()
    if phone:
        token = invitee["response_token"]
        req = client.post(f"/api/invite/{token}/phone/request-code", json={"phone": phone})
        assert req.status_code == 200, req.text
        body = {"phone": phone, "code": req.json()["dev_code"], "texts_opt_in": True,
                "host_updates_opt_in": host_updates}
        if timezone:
            body["timezone"] = timezone
        verify = client.post(f"/api/invite/{token}/phone/verify", json=body)
        assert verify.status_code == 200, verify.text
        if account:  # they said yes to "save this to an account"
            saved = client.post(f"/api/invite/{token}/account", json={"account_claim": verify.json()["account_claim"]})
            assert saved.status_code == 200, saved.text
            client.cookies.clear()
        invitee = next(i for i in client.get(f"/api/events/{event_id}/invitees", headers=headers).json()
                       if i["id"] == invitee["id"])
    return invitee


def submit_availability(client, event_id: int, name: str, slots: list, token: str = None) -> dict:
    """Submit availability as an invitee (token = their personal response token)."""
    body = {"participant_name": name, "slots": slots}
    if token:
        body["edit_token"] = token
    res = client.post(f"/api/events/{event_id}/availability", json=body)
    assert res.status_code == 200, res.text
    return res.json()
