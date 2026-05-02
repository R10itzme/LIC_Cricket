"""Backend API tests for LIC Cricket Poll & Shuffle."""
import asyncio
import json
import uuid

import pytest
import requests
import websockets

from conftest import BASE_URL, ADMIN_PASSWORD


# ----- /api/state -----
class TestState:
    def test_state_shape(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/state")
        assert r.status_code == 200
        d = r.json()
        for k in [
            "squad",
            "standby",
            "locked",
            "banter",
            "poll_open",
            "next_match",
            "venue",
            "match_time",
            "squad_size",
        ]:
            assert k in d, f"missing key {k}"
        assert d["squad_size"] == 16
        assert d["venue"] == "Aura Leisure Centre"
        assert d["match_time"] == "9:00 AM - 10:30 AM"
        assert isinstance(d["squad"], list)
        assert isinstance(d["standby"], list)
        assert isinstance(d["locked"], bool)
        assert isinstance(d["banter"], str) and len(d["banter"]) > 0


# ----- /api/admin/login -----
class TestAdminLogin:
    def test_login_success(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/admin/login", json={"password": ADMIN_PASSWORD}
        )
        assert r.status_code == 200
        assert r.json().get("ok") is True

    def test_login_wrong_password(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/admin/login", json={"password": "wrongpw"}
        )
        assert r.status_code == 401


# ----- /api/vote -----
class TestVote:
    def test_vote_available_goes_to_squad(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_Alice", "status": "available", "device_id": f"d_{uuid.uuid4()}"},
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["status"] == "squad"
        assert "player_id" in body

        # GET to verify persistence
        s = api_client.get(f"{BASE_URL}/api/state").json()
        names = [p["name"] for p in s["squad"]]
        assert "TEST_Alice" in names
        # validate timestamp display fields
        p = next(p for p in s["squad"] if p["name"] == "TEST_Alice")
        assert "voted_at_display" in p and len(p["voted_at_display"]) >= 7  # HH:MM:SS

    def test_vote_standby_goes_to_standby(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_Bob", "status": "standby", "device_id": f"d_{uuid.uuid4()}"},
        )
        assert r.status_code == 200
        assert r.json()["status"] == "standby"

    def test_first_16_squad_17th_standby(self, api_client):
        for i in range(16):
            r = api_client.post(
                f"{BASE_URL}/api/vote",
                json={
                    "name": f"TEST_P{i}",
                    "status": "available",
                    "device_id": f"d_{uuid.uuid4()}",
                },
            )
            assert r.status_code == 200
            assert r.json()["status"] == "squad"

        r17 = api_client.post(
            f"{BASE_URL}/api/vote",
            json={
                "name": "TEST_P16",
                "status": "available",
                "device_id": f"d_{uuid.uuid4()}",
            },
        )
        assert r17.status_code == 200
        assert r17.json()["status"] == "standby"

        s = api_client.get(f"{BASE_URL}/api/state").json()
        assert len(s["squad"]) == 16
        assert len(s["standby"]) == 1

    def test_dedup_by_name_case_insensitive(self, api_client):
        r1 = api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_Carol", "status": "available", "device_id": f"d_{uuid.uuid4()}"},
        )
        assert r1.status_code == 200
        r2 = api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "test_carol", "status": "available", "device_id": f"d_{uuid.uuid4()}"},
        )
        assert r2.status_code == 400

    def test_dedup_by_device(self, api_client):
        device = f"d_{uuid.uuid4()}"
        r1 = api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_DevA", "status": "available", "device_id": device},
        )
        assert r1.status_code == 200
        r2 = api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_DevB", "status": "available", "device_id": device},
        )
        assert r2.status_code == 400

    def test_vote_blocked_when_locked(self, api_client):
        # vote one then lock
        api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_Lockee", "status": "available", "device_id": f"d_{uuid.uuid4()}"},
        )
        rl = api_client.post(
            f"{BASE_URL}/api/squad/lock", json={"password": ADMIN_PASSWORD}
        )
        assert rl.status_code == 200
        assert rl.json()["locked"] is True

        rv = api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_Late", "status": "available", "device_id": f"d_{uuid.uuid4()}"},
        )
        assert rv.status_code == 400
        # unlock for cleanliness
        api_client.post(
            f"{BASE_URL}/api/squad/lock", json={"password": ADMIN_PASSWORD}
        )


# ----- /api/squad/lock -----
class TestLock:
    def test_lock_wrong_password(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/squad/lock", json={"password": "wrong"}
        )
        assert r.status_code == 401

    def test_lock_toggle(self, api_client):
        s0 = api_client.get(f"{BASE_URL}/api/state").json()["locked"]
        r1 = api_client.post(
            f"{BASE_URL}/api/squad/lock", json={"password": ADMIN_PASSWORD}
        )
        assert r1.status_code == 200
        assert r1.json()["locked"] != s0
        r2 = api_client.post(
            f"{BASE_URL}/api/squad/lock", json={"password": ADMIN_PASSWORD}
        )
        assert r2.json()["locked"] == s0


# ----- DELETE player + auto-promotion -----
class TestRemoveAndPromote:
    def test_remove_unauthorized(self, api_client):
        r = api_client.delete(f"{BASE_URL}/api/player/anyid?password=wrong")
        assert r.status_code == 401

    def test_remove_nonexistent(self, api_client):
        r = api_client.delete(
            f"{BASE_URL}/api/player/no-such-id?password={ADMIN_PASSWORD}"
        )
        assert r.status_code == 404

    def test_remove_squad_promotes_first_standby(self, api_client):
        # Fill 16 squad + 1 standby
        squad_ids = []
        for i in range(16):
            r = api_client.post(
                f"{BASE_URL}/api/vote",
                json={
                    "name": f"TEST_S{i}",
                    "status": "available",
                    "device_id": f"d_{uuid.uuid4()}",
                },
            )
            squad_ids.append(r.json()["player_id"])

        r17 = api_client.post(
            f"{BASE_URL}/api/vote",
            json={
                "name": "TEST_FirstStandby",
                "status": "available",
                "device_id": f"d_{uuid.uuid4()}",
            },
        )
        assert r17.json()["status"] == "standby"

        # remove first squad player
        rem = api_client.delete(
            f"{BASE_URL}/api/player/{squad_ids[0]}?password={ADMIN_PASSWORD}"
        )
        assert rem.status_code == 200

        s = api_client.get(f"{BASE_URL}/api/state").json()
        assert len(s["squad"]) == 16
        promoted = [p for p in s["squad"] if p.get("promoted")]
        assert len(promoted) == 1
        assert promoted[0]["name"] == "TEST_FirstStandby"
        assert len(s["standby"]) == 0


# ----- /api/captains/set -----
class TestCaptains:
    def _seed_squad(self, api_client, n=4):
        ids = []
        for i in range(n):
            r = api_client.post(
                f"{BASE_URL}/api/vote",
                json={
                    "name": f"TEST_C{i}",
                    "status": "available",
                    "device_id": f"d_{uuid.uuid4()}",
                },
            )
            ids.append(r.json()["player_id"])
        return ids

    def test_set_captains_unauthorized(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/captains/set",
            json={"password": "x", "captain_a_id": "a", "captain_b_id": "b"},
        )
        assert r.status_code == 401

    def test_set_captains_invalid_ids(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/captains/set",
            json={
                "password": ADMIN_PASSWORD,
                "captain_a_id": "nope1",
                "captain_b_id": "nope2",
            },
        )
        assert r.status_code == 400

    def test_set_captains_persist(self, api_client):
        ids = self._seed_squad(api_client, 4)
        r = api_client.post(
            f"{BASE_URL}/api/captains/set",
            json={
                "password": ADMIN_PASSWORD,
                "captain_a_id": ids[0],
                "captain_b_id": ids[1],
                "coin_result": "heads",
                "coin_call": "tails",
            },
        )
        assert r.status_code == 200, r.text
        s = api_client.get(f"{BASE_URL}/api/state").json()
        assert s["captains"]["a"]["id"] == ids[0]
        assert s["captains"]["b"]["id"] == ids[1]
        assert s["coin_result"] == {"result": "heads", "call": "tails"}


# ----- /api/teams/generate -----
class TestTeams:
    def test_generate_unauthorized(self, api_client):
        r = api_client.post(f"{BASE_URL}/api/teams/generate", json={"password": "x"})
        assert r.status_code == 401

    def test_generate_without_captains(self, api_client):
        r = api_client.post(
            f"{BASE_URL}/api/teams/generate", json={"password": ADMIN_PASSWORD}
        )
        assert r.status_code == 400

    def test_generate_full_squad(self, api_client):
        ids = []
        for i in range(16):
            r = api_client.post(
                f"{BASE_URL}/api/vote",
                json={
                    "name": f"TEST_T{i}",
                    "status": "available",
                    "device_id": f"d_{uuid.uuid4()}",
                },
            )
            ids.append(r.json()["player_id"])

        api_client.post(
            f"{BASE_URL}/api/captains/set",
            json={
                "password": ADMIN_PASSWORD,
                "captain_a_id": ids[0],
                "captain_b_id": ids[1],
                "coin_result": "heads",
                "coin_call": "heads",
            },
        )
        r = api_client.post(
            f"{BASE_URL}/api/teams/generate", json={"password": ADMIN_PASSWORD}
        )
        assert r.status_code == 200, r.text
        teams = r.json()
        assert teams["team_a"]["captain"]["id"] == ids[0]
        assert teams["team_b"]["captain"]["id"] == ids[1]
        # 14 non-captain players → 7 each
        assert len(teams["team_a"]["players"]) == 7
        assert len(teams["team_b"]["players"]) == 7
        # No overlap with captains
        team_a_ids = {p["id"] for p in teams["team_a"]["players"]}
        team_b_ids = {p["id"] for p in teams["team_b"]["players"]}
        assert ids[0] not in team_a_ids and ids[0] not in team_b_ids
        assert ids[1] not in team_a_ids and ids[1] not in team_b_ids
        assert team_a_ids.isdisjoint(team_b_ids)


# ----- /api/poll/reset -----
class TestReset:
    def test_reset_unauthorized(self, api_client):
        r = api_client.post(f"{BASE_URL}/api/poll/reset", json={"password": "x"})
        assert r.status_code == 401

    def test_reset_wipes_players(self, api_client):
        api_client.post(
            f"{BASE_URL}/api/vote",
            json={"name": "TEST_Reset", "status": "available", "device_id": f"d_{uuid.uuid4()}"},
        )
        r = api_client.post(
            f"{BASE_URL}/api/poll/reset", json={"password": ADMIN_PASSWORD}
        )
        assert r.status_code == 200
        s = api_client.get(f"{BASE_URL}/api/state").json()
        assert s["squad"] == []
        assert s["standby"] == []


# ----- WebSocket -----
class TestWebSocket:
    def test_ws_initial_state(self):
        ws_url = BASE_URL.replace("https://", "wss://").replace("http://", "ws://") + "/api/ws"

        async def run():
            async with websockets.connect(ws_url) as ws:
                msg = await asyncio.wait_for(ws.recv(), timeout=10)
                data = json.loads(msg)
                assert data["type"] == "state"
                assert "data" in data
                assert "squad" in data["data"]
                return data

        data = asyncio.get_event_loop().run_until_complete(run())
        assert data["data"]["squad_size"] == 16

    def test_ws_broadcast_on_vote(self, api_client):
        ws_url = BASE_URL.replace("https://", "wss://").replace("http://", "ws://") + "/api/ws"

        async def run():
            async with websockets.connect(ws_url) as ws:
                # initial state
                await asyncio.wait_for(ws.recv(), timeout=10)
                # trigger a vote
                api_client.post(
                    f"{BASE_URL}/api/vote",
                    json={
                        "name": "TEST_WSVoter",
                        "status": "available",
                        "device_id": f"d_{uuid.uuid4()}",
                    },
                )
                # collect next state message (skip pings)
                for _ in range(5):
                    msg = await asyncio.wait_for(ws.recv(), timeout=10)
                    d = json.loads(msg)
                    if d.get("type") == "state":
                        names = [p["name"] for p in d["data"]["squad"]]
                        if "TEST_WSVoter" in names:
                            return True
                return False

        ok = asyncio.get_event_loop().run_until_complete(run())
        assert ok, "Did not receive broadcast for vote"
