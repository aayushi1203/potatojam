"""Gesture mappings API: each user's gesture -> chord presets.

Routes (Cognito JWT required):
  GET /mappings -> 200 {"fist": ["C4","E4","G4"], ...}   ({} if nothing saved yet)
  PUT /mappings -> 200 same shape, replaces the user's mappings
"""
import base64
import json
import os
import re
from datetime import datetime, timezone

import boto3

MAX_GESTURES = 20
NOTE_RE = re.compile(r"^[A-G](#|b)?[0-8]$")

_table = None


def table():
    global _table
    if _table is None:
        _table = boto3.resource("dynamodb").Table(os.environ["MAPPINGS_TABLE"])
    return _table


def resp(status, body=None):
    out = {"statusCode": status, "headers": {"Content-Type": "application/json"}}
    if body is not None:
        out["body"] = json.dumps(body)
    return out


def validate_mappings(body):
    if not isinstance(body, dict) or len(body) > MAX_GESTURES:
        return None, f"body must be an object with at most {MAX_GESTURES} gestures"
    for gesture, notes in body.items():
        if not gesture or len(gesture) > 40:
            return None, "gesture names must be 1-40 characters"
        if (not isinstance(notes, list) or not 1 <= len(notes) <= 10
                or not all(isinstance(n, str) and NOTE_RE.match(n) for n in notes)):
            return None, f"'{gesture}' must map to 1-10 notes like 'C4', 'F#3', 'Bb2'"
    return body, None


def handler(event, context):
    try:
        user_id = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
    except (KeyError, TypeError):
        return resp(401, {"error": "unauthorized"})

    route = event.get("routeKey", "")

    if route == "GET /mappings":
        item = table().get_item(Key={"userId": user_id}).get("Item")
        return resp(200, item["mappings"] if item else {})

    if route == "PUT /mappings":
        raw = event.get("body") or ""
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw).decode("utf-8")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            return resp(400, {"error": "body must be valid JSON"})
        mappings, error = validate_mappings(body)
        if error:
            return resp(400, {"error": error})
        table().put_item(Item={
            "userId": user_id,
            "mappings": mappings,
            "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        })
        return resp(200, mappings)

    return resp(404, {"error": f"unknown route {route}"})
