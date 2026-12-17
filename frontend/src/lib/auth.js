// This file handles sign up, sign in and sign out with the Cognito user pool the backend set up.
// It also gives the API code the ID token it has to send with every request.

import { CognitoAuth } from "amazon-cognito-identity-js";

// The pool and app client IDs come from the .env file
const auth = new CognitoAuth({
  userPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID,
  clientId: import.meta.env.VITE_COGNITO_CLIENT_ID,
});

// Creates an account. We use the email as the username, and Cognito emails a code to confirm it.
// It returns true if the account still needs that code
export async function signUp(email, password) {
  const result = await auth.signUp({
    username: email,
    password,
    options: { userAttributes: { email } },
  });
  return result.nextStep.signUpStep === "CONFIRM_SIGN_UP";
}

// Confirms the account with the code from the email
export async function confirmSignUp(email, code) {
  await auth.confirmSignUp({ username: email, confirmationCode: code });
}

// Sends a new confirmation code if the first one expired or got lost
export async function resendCode(email) {
  await auth.resendSignUpCode({ username: email });
}

// Signs in. It returns "done" when signed in, or "confirm" if the account was never confirmed
export async function signIn(email, password) {
  const { isSignedIn, nextStep } = await auth.signIn({ username: email, password });
  if (isSignedIn) return "done";
  if (nextStep.signInStep === "CONFIRM_SIGN_UP") return "confirm";
  throw new Error("Cognito asked for an extra sign-in step we don't support: " + nextStep.signInStep);
}

export async function signOut() {
  await auth.signOut();
}

// Returns the signed-in user's email, or null if nobody is signed in.
// The session is saved in the browser, so this still works after a page refresh
export async function getSignedInEmail() {
  try {
    const { tokens } = await auth.fetchAuthSession();
    return tokens?.idToken?.payload?.email || null;
  } catch {
    return null;
  }
}

// The ID token for the Authorization header. The backend wants the ID token, not the access token.
// fetchAuthSession refreshes it by itself when it's about to expire
export async function getIdToken() {
  const { tokens } = await auth.fetchAuthSession();
  if (!tokens?.idToken) throw new Error("Not signed in");
  return tokens.idToken.toString();
}
