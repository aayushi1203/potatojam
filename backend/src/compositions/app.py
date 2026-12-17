"""Compositions API: save, list, get (replay) and delete recordings.

Routes (all require a Cognito JWT; API Gateway checks it before this runs):
  POST   /compositions        -> 201 {compositionId, createdAt}
  GET    /compositions        -> 200 [{compositionId, title, instrument, createdAt, durationMs}, ...]
  GET    /compositions/{id}   -> 200 full recording incl. events
  DELETE /compositions/{id}   -> 204
"""
import base64
import json
import os
import re
import uuid
from datetime import datetime, timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

MAX_BODY_BYTES = 350_000          # DynamoDB items max out at 400 KB
MAX_EVENTS = 5_000
MAX_DURATION_MS = 5 * 60 * 1000   # 5 minutes
NOTE_RE = re.compile(r"^[A-G](#|b)?[0-8]$")   # e.g. C4, F#3, Bb2

_table = None


def table():
    global _table
    if _table is None:
        _table = boto3.resource("dynamodb").Table(os.environ["COMPOSITIONS_TABLE"])
    return _table


class BadRequest(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


# ---------- helpers ----------
def _json_default(o):
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    raise TypeError(f"Not JSON serializable: {type(o)}")


def resp(status, body=None):
    out = {"statusCode": status, "headers": {"Content-Type": "application/json"}}
    if body is not None:
        out["body"] = json.dumps(body, default=_json_default)
    return out


def parse_body(event):
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    if len(raw.encode("utf-8")) > MAX_BODY_BYTES:
        raise BadRequest("recording too large (max ~5 minutes)", 413)
    try:
        body = json.loads(raw, parse_float=Decimal)   # DynamoDB needs Decimal, not float
    except json.JSONDecodeError:
        raise BadRequest("body must be valid JSON")
    if not isinstance(body, dict):
        raise BadRequest("body must be a JSON object")
    return body


def _is_num(x):
    return isinstance(x, (int, Decimal)) and not isinstance(x, bool)


def _text(body, field, default, max_len):
    value = body.get(field, default)
    if not isinstance(value, str) or not value.strip() or len(value) > max_len:
        raise BadRequest(f"{field} must be a non-empty string up to {max_len} characters")
    return value.strip()


def validate_composition(body):
    if body.get("v", 1) != 1:
        raise BadRequest("unsupported format version; expected v: 1")

    duration = body.get("durationMs")
    if not _is_num(duration) or not 0 <= duration <= MAX_DURATION_MS:
        raise BadRequest(f"durationMs must be a number between 0 and {MAX_DURATION_MS}")

    events = body.get("events")
    if not isinstance(events, list) or len(events) > MAX_EVENTS:
        raise BadRequest(f"events must be a list of at most {MAX_EVENTS} items")

    clean_events = []
    for i, ev in enumerate(events):
        if not isinstance(ev, dict):
            raise BadRequest(f"events[{i}] must be an object")
        t, dur, notes = ev.get("t"), ev.get("durMs"), ev.get("notes")
        if not _is_num(t) or t < 0:
            raise BadRequest(f"events[{i}].t must be a number >= 0")
        if not _is_num(dur) or dur < 0:
            raise BadRequest(f"events[{i}].durMs must be a number >= 0")
        if (not isinstance(notes, list) or not 1 <= len(notes) <= 10
                or not all(isinstance(n, str) and NOTE_RE.match(n) for n in notes)):
            raise BadRequest(f"events[{i}].notes must be 1-10 notes like 'C4', 'F#3', 'Bb2'")
        clean = {"t": t, "durMs": dur, "notes": notes}
        gesture = ev.get("gesture")
        if gesture is not None:
            if not isinstance(gesture, str) or len(gesture) > 40:
                raise BadRequest(f"events[{i}].gesture must be a string up to 40 characters")
            clean["gesture"] = gesture
        clean_events.append(clean)

    return {
        "v": 1,
        "title": _text(body, "title", "Untitled", 100),
        "instrument": _text(body, "instrument", "piano", 40),
        "durationMs": duration,
        "events": clean_events,
    }


# ---------- route handlers ----------
def create(user_id, event):
    item = validate_composition(parse_body(event))
    item["userId"] = user_id
    item["compositionId"] = str(uuid.uuid4())
    item["createdAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    table().put_item(Item=item)
    return resp(201, {"compositionId": item["compositionId"], "createdAt": item["createdAt"]})


def list_all(user_id):
    items, kwargs = [], {
        "KeyConditionExpression": Key("userId").eq(user_id),
        "ProjectionExpression": "#c, #t, #i, #ca, #d",   # skip events to keep the list light
        "ExpressionAttributeNames": {"#c": "compositionId", "#t": "title", "#i": "instrument",
                                     "#ca": "createdAt", "#d": "durationMs"},
    }
    while True:
        page = table().query(**kwargs)
        items.extend(page["Items"])
        if "LastEvaluatedKey" not in page:
            break
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]
    items.sort(key=lambda x: x["createdAt"], reverse=True)   # newest first
    return resp(200, items)


def get_one(user_id, composition_id):
    item = table().get_item(Key={"userId": user_id, "compositionId": composition_id}).get("Item")
    if not item:
        return resp(404, {"error": "composition not found"})
    item.pop("userId", None)
    return resp(200, item)


def delete_one(user_id, composition_id):
    try:
        table().delete_item(
            Key={"userId": user_id, "compositionId": composition_id},
            ConditionExpression="attribute_exists(compositionId)",
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return resp(404, {"error": "composition not found"})
        raise
    return resp(204)


def handler(event, context):
    try:
        user_id = event["requestContext"]["authorizer"]["jwt"]["claims"]["sub"]
    except (KeyError, TypeError):
        return resp(401, {"error": "unauthorized"})

    route = event.get("routeKey", "")
    comp_id = (event.get("pathParameters") or {}).get("id")
    try:
        if route == "POST /compositions":
            return create(user_id, event)
        if route == "GET /compositions":
            return list_all(user_id)
        if route == "GET /compositions/{id}":
            return get_one(user_id, comp_id)
        if route == "DELETE /compositions/{id}":
            return delete_one(user_id, comp_id)
        return resp(404, {"error": f"unknown route {route}"})
    except BadRequest as e:
        return resp(e.status, {"error": str(e)})
    # Any other exception is left to propagate on purpose: Lambda logs it,
    # API Gateway returns 500, and the CloudWatch error alarm counts it.
