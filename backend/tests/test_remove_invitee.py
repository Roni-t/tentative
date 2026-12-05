"""Hosts can remove invitees, before or after finalizing; the removed person's link stops working (DEV-176)."""
import pytest

from tests.helpers import add_invitee, create_event, future_slot, register_user

START, END = future_slot()
SLOT = [{"start_time": START, "end_time": END}]


@pytest.fixture
def host(client):
    headers = register_user(client, phone="+19725550142", name="Hana Host")
    client.cookies.clear()
    return headers


def respond(client, event, name, token):
    client.cookies.clear()
    return client.post(f"/api/events/{event['id']}/availability",
                       json={"participant_name": name, "slots": SLOT, "edit_token": token})


def names(client, event, host):
    return [i["name"] for i in client.get(f"/api/events/{event['id']}/invitees", headers=host).json()]


def remove(client, event, invitee, headers):
    return client.delete(f"/api/events/{event['id']}/invitees/{invitee['id']}", headers=headers)


def test_host_removes_an_invitee(client, host):
    event = create_event(client, host)
    sam = add_invitee(client, host, event["id"], "Sam")
    add_invitee(client, host, event["id"], "Nia")
    assert remove(client, event, sam, host).status_code == 204
    assert names(client, event, host) == ["Nia"]


def test_removed_invitees_response_leaves_the_heatmap(client, host):
    event = create_event(client, host)
    sam = add_invitee(client, host, event["id"], "Sam")
    assert respond(client, event, "Sam", sam["response_token"]).status_code == 200
    client.get(f"/api/events/{event['id']}/heatmap")  # fill the cache
    remove(client, event, sam, host)
    assert client.get(f"/api/events/{event['id']}/heatmap").json()["total_respondents"] == 0


def test_removed_link_can_no_longer_respond_or_rejoin(client, host):
    event = create_event(client, host)
    sam = add_invitee(client, host, event["id"], "Sam")
    remove(client, event, sam, host)
    res = respond(client, event, "Sam", sam["response_token"])
    assert res.status_code == 410 and "no longer" in res.json()["detail"].lower()
    assert names(client, event, host) == []  # did not come back as "joined via link"
    client.cookies.clear()
    me = client.get(f"/api/events/{event['id']}/availability/me", params={"edit_token": sam["response_token"]})
    assert me.status_code == 410


def test_removed_link_cannot_rsvp_or_verify_a_phone(client, host):
    event = create_event(client, host)
    sam = add_invitee(client, host, event["id"], "Sam")
    client.post(f"/api/events/{event['id']}/finalize",
                json={"start_time": START, "end_time": END, "notify_participants": False}, headers=host)
    remove(client, event, sam, host)
    client.cookies.clear()
    assert client.post(f"/api/rsvp/{sam['response_token']}", json={"status": "going"}).status_code == 404
    assert client.post(f"/api/invite/{sam['response_token']}/phone/request-code",
                       json={"phone": "+14695550166"}).status_code == 404


def test_host_can_remove_after_finalizing(client, host):
    event = create_event(client, host)
    sam = add_invitee(client, host, event["id"], "Sam")
    client.post(f"/api/events/{event['id']}/finalize",
                json={"start_time": START, "end_time": END, "notify_participants": False}, headers=host)
    assert remove(client, event, sam, host).status_code == 204


def test_other_people_cannot_remove_invitees(client, host):
    event = create_event(client, host)
    sam = add_invitee(client, host, event["id"], "Sam")
    other = register_user(client, phone="+14695550151", name="Omar Other")
    assert remove(client, event, sam, other).status_code == 403
    client.cookies.clear()
    assert remove(client, event, sam, {}).status_code == 401
    assert names(client, event, host) == ["Sam"]


def test_removing_an_invitee_from_another_event_is_404(client, host):
    first, second = create_event(client, host), create_event(client, host)
    sam = add_invitee(client, host, first["id"], "Sam")
    assert client.delete(f"/api/events/{second['id']}/invitees/{sam['id']}", headers=host).status_code == 404


def test_removal_shows_in_change_history(client, host):
    event = create_event(client, host)
    sam = add_invitee(client, host, event["id"], "Sam")
    remove(client, event, sam, host)
    history = client.get(f"/api/events/{event['id']}/changelog").json()
    assert any(h["action"] == "invitee_removed" and "Sam" in h["details"] for h in history)
