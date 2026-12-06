"""Invitees without an account, from a personal link or the group link, get the invitee view of the event page."""
import pytest

from tests.helpers import add_invitee, create_event, register_user, submit_availability

SLOT = [{"start_time": "2026-12-05T01:00:00Z", "end_time": "2026-12-05T02:00:00Z"}]


@pytest.fixture
def host(client):
    headers = register_user(client, phone="+19725550142", name="Hana Host")
    client.cookies.clear()
    return headers


def view(client, event, token=None):
    client.cookies.clear()
    return client.get(f"/api/events/{event['id']}", params={"token": token} if token else None)


def guests(client, event, token=None):
    client.cookies.clear()
    return client.get(f"/api/events/{event['id']}/guests", params={"token": token} if token else None)


def test_personal_link_invitee_without_account_sees_guest_list(client, host):
    event = create_event(client, host)
    pat = add_invitee(client, host, event["id"], "Pat")
    add_invitee(client, host, event["id"], "Sam")

    assert view(client, event, pat["response_token"]).json()["is_invitee"] is True
    res = guests(client, event, pat["response_token"])
    assert res.status_code == 200, res.text
    assert [g["name"] for g in res.json()] == ["Pat", "Sam"]


def test_group_link_responder_without_account_sees_guest_list(client, host):
    event = create_event(client, host)
    add_invitee(client, host, event["id"], "Sam")
    client.cookies.clear()
    token = submit_availability(client, event["id"], "Gus", SLOT)["edit_token"]

    assert view(client, event, token).json()["is_invitee"] is True
    res = guests(client, event, token)
    assert res.status_code == 200, res.text
    names = {g["name"]: g["joined_via_link"] for g in res.json()}
    assert names == {"Sam": False, "Gus": True}


def test_unknown_or_other_event_token_is_not_an_invitee(client, host):
    event = create_event(client, host)
    other = create_event(client, host, title="Other")
    pat = add_invitee(client, host, other["id"], "Pat")

    for token in (None, "not-a-real-token", pat["response_token"]):
        assert view(client, event, token).json()["is_invitee"] is False
        assert guests(client, event, token).status_code == 403


def test_removed_invitee_loses_the_invitee_view(client, host):
    event = create_event(client, host)
    pat = add_invitee(client, host, event["id"], "Pat")
    client.cookies.clear()
    assert client.delete(f"/api/events/{event['id']}/invitees/{pat['id']}", headers=host).status_code == 204

    assert view(client, event, pat["response_token"]).json()["is_invitee"] is False
    assert guests(client, event, pat["response_token"]).status_code == 403
