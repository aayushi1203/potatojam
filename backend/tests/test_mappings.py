import json

from conftest import make_event


def call(mod, *args, **kwargs):
    r = mod.handler(make_event(*args, **kwargs), None)
    return r["statusCode"], json.loads(r["body"]) if r.get("body") else None


def test_empty_then_save_then_read(mappings):
    assert call(mappings, "GET /mappings") == (200, {})
    preset = {"fist": ["C4", "E4", "G4"], "open_palm": ["A3", "C4", "E4"]}
    assert call(mappings, "PUT /mappings", body=preset) == (200, preset)
    assert call(mappings, "GET /mappings") == (200, preset)
    assert call(mappings, "GET /mappings", user="someone-else") == (200, {})


def test_put_replaces(mappings):
    call(mappings, "PUT /mappings", body={"fist": ["C4"]})
    call(mappings, "PUT /mappings", body={"peace": ["D4", "F#4", "A4"]})
    assert call(mappings, "GET /mappings") == (200, {"peace": ["D4", "F#4", "A4"]})


def test_validation(mappings):
    for body in ["nope", [1], {"fist": "C4"}, {"fist": []}, {"fist": ["Z1"]},
                 {f"g{i}": ["C4"] for i in range(21)}]:
        assert call(mappings, "PUT /mappings", body=body)[0] == 400, body


def test_auth_and_unknown_route(mappings):
    assert call(mappings, "GET /mappings", user=None)[0] == 401
    assert call(mappings, "DELETE /mappings")[0] == 404
