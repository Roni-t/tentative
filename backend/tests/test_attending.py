"""Invitees see the events they're invited to and a read-only event page (DEV-175)."""
import pytest

from tests.helpers import add_invitee, create_event, login_user, register_user, submit_availability

SLOT = [{"start_time": "2026-12-05T01:00:00Z", "end_time": "2026-12-05T02:00:00Z"}]


@pytest.fixture
def host(client):
    headers = register_user(client, phone="+19725550142", name="Hana Host")
    client.cookies.clear()
    return headers


@pytest.fixture
def mia(client):
    headers = register_user(client, phone="+14695550150", name="Mia Member")
    client.cookies.clear()
    return headers


def bearer(login):
    return {"Authorization": f"Bearer {login['token']}"}


def respond_as(client, event, name, token, headers):
    client.cookies.clear()
    res = client.post(f"/api/events/{event['id']}/availability",
                      json={"participant_name": name, "slots": SLOT, "edit_token": token}, headers=headers)
    client.cookies.clear()
    assert res.status_code == 200, res.text


def attending(client, headers):
    client.cookies.clear()
    res = client.get("/api/events/attending", headers=headers)
    assert res.status_code == 200, res.text
    return [e["title"] for e in res.json()]


def test_logged_in_invitee_who_responds_by_personal_link_is_attending(client, host, mia):
    event = create_event(client, host, title="Team Dinner")
    link = add_invitee(client, host, event["id"], "Mia")
    respond_as(client, event, "Mia", link["response_token"], mia)
    assert attending(client, mia) == ["Team Dinner"]
    client.cookies.clear()
    assert client.get(f"/api/events/{event['id']}", headers=mia).json()["is_invitee"] is True


def test_invitee_who_verified_their_number_is_attending_after_logging_in(client, host):
    event = create_event(client, host, title="Team Dinner")
    add_invitee(client, host, event["id"], "Sam", phone="+14695550166", account=True)
    sam = bearer(login_user(client, phone="+14695550166"))
    assert attending(client, sam) == ["Team Dinner"]


def test_hosted_and_cohosted_events_are_not_attending(client, host, mia):
    create_event(client, host, title="Mine")
    assert attending(client, host) == []
    event = create_event(client, host, title="Shared")
    client.post(f"/api/events/{event['id']}/cohosts", json={"identifier": "+14695550150"}, headers=host)
    assert attending(client, mia) == []
    client.cookies.clear()
    assert [e["title"] for e in client.get("/api/events", headers=mia).json()] == ["Shared"]


def test_someone_with_their_own_entry_does_not_take_over_another_personal_link(client, host, mia):
    event = create_event(client, host)
    own = add_invitee(client, host, event["id"], "Mia")
    sam = add_invitee(client, host, event["id"], "Sam")
    respond_as(client, event, "Mia", own["response_token"], mia)
    respond_as(client, event, "Sam", sam["response_token"], mia)  # filling in for Sam on their link
    client.cookies.clear()
    names = {g["name"] for g in client.get(f"/api/events/{event['id']}/guests", headers=mia).json()}
    assert names == {"Mia", "Sam"}
    sam_out = next(i for i in client.get(f"/api/events/{event['id']}/invitees", headers=host).json() if i["name"] == "Sam")
    assert sam_out["can_text"] is False  # Sam's entry was not linked to Mia's account


def test_guest_list_shows_names_and_status_without_links(client, host, mia):
    event = create_event(client, host)
    link = add_invitee(client, host, event["id"], "Mia")
    add_invitee(client, host, event["id"], "Sam")
    respond_as(client, event, "Mia", link["response_token"], mia)
    client.cookies.clear()
    guests = client.get(f"/api/events/{event['id']}/guests", headers=mia).json()
    assert [(g["name"], g["responded"]) for g in guests] == [("Mia", True), ("Sam", False)]
    for g in guests:
        assert set(g) == {"id", "name", "responded", "joined_via_link", "rsvp_status"}


def test_guest_list_is_for_hosts_and_invitees_only(client, host, mia):
    event = create_event(client, host)
    client.cookies.clear()
    assert client.get(f"/api/events/{event['id']}/guests", headers=host).status_code == 200
    assert client.get(f"/api/events/{event['id']}/guests", headers=mia).status_code == 403
    client.cookies.clear()
    assert client.get(f"/api/events/{event['id']}/guests").status_code == 403


def test_strangers_are_not_invitees(client, host, mia):
    event = create_event(client, host)
    client.cookies.clear()
    assert client.get(f"/api/events/{event['id']}", headers=mia).json()["is_invitee"] is False
    assert client.get(f"/api/events/{event['id']}", headers=host).json()["is_invitee"] is False
