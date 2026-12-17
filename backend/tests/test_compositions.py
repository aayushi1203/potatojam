import json

from conftest import make_event

SAMPLE = {
    "v": 1,
    "title": "My jam",
    "instrument": "piano",
    "durationMs": 15230,
    "events": [
        {"t": 0, "gesture": "fist", "notes": ["C4", "E4", "G4"], "durMs": 500},
        {"t": 620.5, "gesture": "open_palm", "notes": ["A3", "C4", "E4"], "durMs": 400},
    ],
}


def call(mod, *args, **kwargs):
    r = mod.handler(make_event(*args, **kwargs), None)
    return r["statusCode"], json.loads(r["body"]) if r.get("body") else None


def test_full_lifecycle(compositions):
    status, created = call(compositions, "POST /compositions", body=SAMPLE)
    assert status == 201 and created["compositionId"] and created["createdAt"]
    cid = created["compositionId"]

    status, items = call(compositions, "GET /compositions")
    assert status == 200 and len(items) == 1
    assert items[0]["title"] == "My jam" and "events" not in items[0]

    status, full = call(compositions, "GET /compositions/{id}", comp_id=cid)
    assert status == 200
    assert full["events"][1]["t"] == 620.5 and full["events"][0]["notes"] == ["C4", "E4", "G4"]
    assert "userId" not in full

    status, _ = call(compositions, "DELETE /compositions/{id}", comp_id=cid)
    assert status == 204
    status, _ = call(compositions, "GET /compositions/{id}", comp_id=cid)
    assert status == 404


def test_users_cannot_see_each_other(compositions):
    _, created = call(compositions, "POST /compositions", user="alice", body=SAMPLE)
    cid = created["compositionId"]
    assert call(compositions, "GET /compositions", user="bob") == (200, [])
    assert call(compositions, "GET /compositions/{id}", user="bob", comp_id=cid)[0] == 404
    assert call(compositions, "DELETE /compositions/{id}", user="bob", comp_id=cid)[0] == 404
    assert call(compositions, "GET /compositions/{id}", user="alice", comp_id=cid)[0] == 200


def test_list_is_newest_first(compositions, monkeypatch):
    for title in ["first", "second"]:
        call(compositions, "POST /compositions", body={**SAMPLE, "title": title})
    items = compositions.table().scan()["Items"]
    for item, ts in zip(sorted(items, key=lambda i: i["title"]), ["2026-12-01", "2026-12-05"]):
        compositions.table().update_item(Key={"userId": item["userId"], "compositionId": item["compositionId"]},
                                         UpdateExpression="SET createdAt = :c", ExpressionAttributeValues={":c": ts})
    _, items = call(compositions, "GET /compositions")
    assert [i["title"] for i in items] == ["second", "first"]


def test_defaults_and_unknown_fields_dropped(compositions):
    body = {"durationMs": 100, "events": [{"t": 0, "notes": ["C4"], "durMs": 50, "junk": 1}], "extra": "x"}
    _, created = call(compositions, "POST /compositions", body=body)
    _, full = call(compositions, "GET /compositions/{id}", comp_id=created["compositionId"])
    assert full["title"] == "Untitled" and full["instrument"] == "piano"
    assert "junk" not in full["events"][0] and "extra" not in full


def test_validation_errors(compositions):
    bad_bodies = [
        "not json",
        [1, 2],
        {**SAMPLE, "v": 2},
        {**SAMPLE, "durationMs": -1},
        {**SAMPLE, "durationMs": 10 * 60 * 1000},
        {**SAMPLE, "events": "nope"},
        {**SAMPLE, "events": [{"t": -5, "notes": ["C4"], "durMs": 1}]},
        {**SAMPLE, "events": [{"t": 0, "notes": ["H9"], "durMs": 1}]},
        {**SAMPLE, "events": [{"t": 0, "notes": [], "durMs": 1}]},
        {**SAMPLE, "title": ""},
        {**SAMPLE, "title": "x" * 101},
    ]
    for body in bad_bodies:
        status, err = call(compositions, "POST /compositions", body=body)
        assert status == 400, body
        assert "error" in err


def test_too_large_returns_413(compositions):
    body = {**SAMPLE, "title": "big", "events": [{"t": i, "notes": ["C4"] * 10, "durMs": 1} for i in range(4000)]}
    status, _ = call(compositions, "POST /compositions", body=body)
    assert status == 413


def test_missing_auth_claims_returns_401(compositions):
    assert call(compositions, "GET /compositions", user=None)[0] == 401


def test_unknown_route(compositions):
    assert call(compositions, "PATCH /compositions")[0] == 404
