#!/usr/bin/env bash
# Creates (if needed) and confirms a test user, then prints a Cognito ID token.
# Usage: ./scripts/get_token.sh you@example.com 'testpass123' [stack-name]
# Password rules: at least 8 characters, a lowercase letter and a number. Avoid commas.
set -euo pipefail

EMAIL="${1:?usage: get_token.sh EMAIL PASSWORD [STACK]}"
PASS="${2:?usage: get_token.sh EMAIL PASSWORD [STACK]}"
STACK="${3:-potatojam-backend}"

output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
POOL_ID="$(output UserPoolId)"
CLIENT_ID="$(output UserPoolClientId)"

if ! signup_out="$(aws cognito-idp sign-up --client-id "$CLIENT_ID" \
      --username "$EMAIL" --password "$PASS" 2>&1)"; then
  if ! grep -q UsernameExistsException <<<"$signup_out"; then
    echo "$signup_out" >&2
    exit 1
  fi
fi

# Skip the email code for test users (needs your admin AWS credentials).
aws cognito-idp admin-confirm-sign-up --user-pool-id "$POOL_ID" --username "$EMAIL" >/dev/null 2>&1 || true

aws cognito-idp initiate-auth --client-id "$CLIENT_ID" --auth-flow USER_PASSWORD_AUTH \
  --auth-parameters "USERNAME=$EMAIL,PASSWORD=$PASS" \
  --query AuthenticationResult.IdToken --output text
