"""DEV-179: filling availability from a .ics file also handles repeating events, DURATION and big exports.

Event: Wed 2026-12-02 and Thu 2026-12-03, 14:00-16:00 UTC, 60-minute slots -> 4 slots.
"""
from tests.helpers import create_event, register_user

EVENT = {"timezone": "UTC", "candidate_dates": ["2026-12-02", "2026-12-03"],
         "daily_start_time": "14:00", "daily_end_time": "16:00", "slot_duration_minutes": 60}


def ics(*events: str) -> str:
    return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" + "".join(events) + "END:VCALENDAR\r\n"


def vevent(lines: str) -> str:
    return "BEGIN:VEVENT\r\n" + lines + "END:VEVENT\r\n"


def free(client, event, text):
    res = client.post(f"/api/events/{event['id']}/availability/import-ics", json={"ics_text": text})
    assert res.status_code == 200, res.text
    return [s["start_time"] for s in res.json()["free_slots"]]


def make(client):
    return create_event(client, register_user(client, "+19725550341", "Host"), **EVENT)


def test_weekly_class_that_started_months_ago_blocks_this_week(client):
    """A Wednesday 14:00 class every week since September is busy on Wed Dec 2."""
    event = make(client)
    text = ics(vevent("DTSTART:20260902T140000Z\r\nDTEND:20260902T150000Z\r\nRRULE:FREQ=WEEKLY;BYDAY=WE\r\n"))
    assert free(client, event, text) == ["2026-12-02T15:00:00Z", "2026-12-03T14:00:00Z", "2026-12-03T15:00:00Z"]


def test_weekly_rule_on_two_days(client):
    event = make(client)
    text = ics(vevent("DTSTART:20260901T150000Z\r\nDTEND:20260901T160000Z\r\nRRULE:FREQ=WEEKLY;BYDAY=WE,TH\r\n"))
    assert free(client, event, text) == ["2026-12-02T14:00:00Z", "2026-12-03T14:00:00Z"]


def test_skipped_date_is_free(client):
    """EXDATE removes one meeting of the series (e.g. a cancelled class)."""
    event = make(client)
    text = ics(vevent("DTSTART:20260902T140000Z\r\nDTEND:20260902T150000Z\r\nRRULE:FREQ=WEEKLY;BYDAY=WE\r\n"
                      "EXDATE:20261202T140000Z\r\n"))
    assert len(free(client, event, text)) == 4


def test_series_that_ended_before_the_event_is_ignored(client):
    event = make(client)
    until = ics(vevent("DTSTART:20260902T140000Z\r\nDTEND:20260902T150000Z\r\nRRULE:FREQ=WEEKLY;UNTIL=20261101T000000Z\r\n"))
    count = ics(vevent("DTSTART:20260902T140000Z\r\nDTEND:20260902T150000Z\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\n"))
    assert len(free(client, event, until)) == 4 and len(free(client, event, count)) == 4


def test_daily_repeat_in_the_events_time_zone(client):
    """A daily 9 AM Chicago standup (15:00 UTC in December) blocks 15:00 both days."""
    event = make(client)
    text = ics(vevent("DTSTART;TZID=America/Chicago:20261101T090000\r\nDTEND;TZID=America/Chicago:20261101T100000\r\n"
                      "RRULE:FREQ=DAILY\r\n"))
    assert free(client, event, text) == ["2026-12-02T14:00:00Z", "2026-12-03T14:00:00Z"]


def test_duration_instead_of_end_time(client):
    event = make(client)
    text = ics(vevent("DTSTART:20261202T140000Z\r\nDURATION:PT2H\r\n"))
    assert free(client, event, text) == ["2026-12-03T14:00:00Z", "2026-12-03T15:00:00Z"]


def test_large_calendar_export_is_accepted(client):
    """A few years of events can pass 1 MB; up to 5 MB is read."""
    event = make(client)
    filler = vevent("DTSTART:20200101T000000Z\r\nDTEND:20200101T010000Z\r\nDESCRIPTION:" + "x" * 200 + "\r\n") * 8000
    assert 1_000_000 < len(filler) < 5_000_000
    assert len(free(client, event, ics(filler))) == 4


def test_import_is_refused_once_the_time_is_finalized(client):
    host = register_user(client, "+19725550341", "Host")
    event = create_event(client, host, **EVENT)
    client.post(f"/api/events/{event['id']}/finalize",
                json={"start_time": "2026-12-02T14:00:00Z", "end_time": "2026-12-02T15:00:00Z",
                      "notify_participants": False}, headers=host)
    res = client.post(f"/api/events/{event['id']}/availability/import-ics", json={"ics_text": ics()})
    assert res.status_code == 400 and "finalized" in res.json()["detail"].lower()
