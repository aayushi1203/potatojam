import importlib.util
import json
import os
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

ROOT = Path(__file__).resolve().parent.parent
os.environ.update({
    "AWS_DEFAULT_REGION": "us-east-1",
    "AWS_ACCESS_KEY_ID": "test",
    "AWS_SECRET_ACCESS_KEY": "test",
    "COMPOSITIONS_TABLE": "Compositions",
    "MAPPINGS_TABLE": "Mappings",
})


def _load(name):
    spec = importlib.util.spec_from_file_location(f"{name}_app", ROOT / "src" / name / "app.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture
def aws():
    with mock_aws():
        db = boto3.client("dynamodb")
        db.create_table(
            TableName="Compositions", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "userId", "AttributeType": "S"},
                                  {"AttributeName": "compositionId", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "userId", "KeyType": "HASH"},
                       {"AttributeName": "compositionId", "KeyType": "RANGE"}])
        db.create_table(
            TableName="Mappings", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": "userId", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "userId", "KeyType": "HASH"}])
        yield


@pytest.fixture
def compositions(aws):
    return _load("compositions")


@pytest.fixture
def mappings(aws):
    return _load("mappings")


def make_event(route, user="user-1", body=None, comp_id=None):
    """Build an API Gateway HTTP API (payload v2) event, as if the JWT was already checked."""
    event = {"routeKey": route, "requestContext": {}}
    if user:
        event["requestContext"]["authorizer"] = {"jwt": {"claims": {"sub": user}}}
    if body is not None:
        event["body"] = body if isinstance(body, str) else json.dumps(body)
    if comp_id:
        event["pathParameters"] = {"id": comp_id}
    return event
