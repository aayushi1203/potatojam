# PotatoJam backend

HTTP API (API Gateway) + Cognito JWT auth + two Lambda functions (Python 3.12) + two DynamoDB tables + CloudWatch alarms, all in one AWS SAM template (`template.yaml`).

```
template.yaml                 all AWS resources
src/compositions/app.py       POST/GET/DELETE /compositions
src/mappings/app.py           GET/PUT /mappings
tests/                        unit tests (run locally against a fake DynamoDB)
scripts/get_token.sh          make a test user and print a login token
scripts/smoke_test.sh         call every deployed route and check the results
```

## One-time setup

1. **AWS CLI v2**, logged in: `aws configure` (region `us-east-1` is fine). Check with `aws sts get-caller-identity`.
2. **SAM CLI**: `brew install aws-sam-cli` (Mac) or see the AWS SAM install docs.
3. **Budget alert** (2 minutes, do it once): AWS console → Billing → Budgets → Create budget → "Zero spend" or a $5 monthly budget with your email.

## Deploy

```bash
cd potatojam-backend
sam deploy --guided
```

Answer the prompts:

| Prompt | Answer |
|---|---|
| Stack Name | `potatojam-backend` |
| AWS Region | `us-east-1` (or your team's region) |
| AllowedOrigin | `*` for now (later: the CloudFront URL) |
| ExistingUserPoolId / ExistingUserPoolClientId | leave empty, unless a teammate already made a Cognito pool |
| AlertEmail | your email, or empty |
| Confirm changes before deploy | `Y` |
| Allow SAM CLI IAM role creation | `Y` |
| Disable rollback | `N` |
| Save arguments to configuration file | `Y` |

No `sam build` step is needed because the functions only use `boto3`, which Lambda already includes. After the first time, redeploy with just `sam deploy`.

When it finishes it prints **Outputs**. Send these to the team: the frontend needs all four.

- `ApiUrl`: base URL for every route
- `UserPoolId`, `UserPoolClientId`, `Region`: for the Cognito login in the frontend

## Test the deployed API

```bash
chmod +x scripts/*.sh
TOKEN=$(./scripts/get_token.sh you@example.com 'testpass123')
TOKEN=$TOKEN ./scripts/smoke_test.sh
```

All 10 checks should print `PASS`. Manual call example:

```bash
curl -H "Authorization: Bearer $TOKEN" https://YOUR-API-URL/compositions
```

## Run the unit tests (no AWS needed)

```bash
pip install -r requirements-dev.txt
pytest -q
```

## API contract (for the frontend)

Every request needs the header `Authorization: Bearer <Cognito ID token>`. Without it the API returns 401.

| Route | Body | Returns |
|---|---|---|
| `POST /compositions` | recording (below) | `201 {compositionId, createdAt}` |
| `GET /compositions` | none | `200 [{compositionId, title, instrument, createdAt, durationMs}]`, newest first, no events |
| `GET /compositions/{id}` | none | `200` full recording with `events`, or `404` |
| `DELETE /compositions/{id}` | none | `204`, or `404` |
| `GET /mappings` | none | `200 {"fist": ["C4","E4","G4"], ...}` (`{}` if none saved) |
| `PUT /mappings` | same shape | `200` the saved mappings (replaces old ones) |

Recording format:

```json
{
  "v": 1,
  "title": "My jam",
  "instrument": "piano",
  "durationMs": 15230,
  "events": [
    { "t": 0, "gesture": "fist", "notes": ["C4", "E4", "G4"], "durMs": 500 },
    { "t": 620, "gesture": "open_palm", "notes": ["A3", "C4", "E4"], "durMs": 400 }
  ]
}
```

Rules (violations return `400` with `{"error": "..."}`):
- `t` = ms since recording started, `durMs` = how long the chord was held; both numbers ≥ 0
- `notes`: 1–10 notes per event, written like `C4`, `F#3`, `Bb2`
- `durationMs` ≤ 300000 (5 minutes); at most 5000 events; request body under ~350 KB (else `413`)
- `title` (default "Untitled") ≤ 100 chars, `instrument` (default "piano") ≤ 40 chars, `gesture` optional
- Unknown fields are dropped. The backend adds `compositionId` and `createdAt`.

Mappings: at most 20 gestures, each mapped to 1–10 notes.

## Monitoring

- Lambda logs: CloudWatch → Log groups → `/aws/lambda/potatojam-backend-...` (kept 14 days)
- API access logs (route, status, latency, auth errors): the `ApiAccessLogs` log group
- Alarms: CloudWatch → Alarms. One per function, fires on any Lambda error in 5 minutes. With `AlertEmail` set, confirm the subscription email AWS sends you.

## Common problems

- **Frontend gets a CORS error**: `AllowedOrigin` must be `*` or exactly the frontend's origin (no trailing slash). Redeploy with `sam deploy --parameter-overrides AllowedOrigin=https://xxxx.cloudfront.net`.
- **401 with a token**: the token expired (1 hour; get a new one), or it's from a different user pool than the API uses.
- **500**: look at the Lambda log group; the full error is there.

## Tear down (after grading)

```bash
sam delete --stack-name potatojam-backend
```
