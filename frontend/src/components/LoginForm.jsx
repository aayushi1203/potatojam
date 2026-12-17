// This component handles signing in, creating an account and confirming it with the emailed code.
// The login teammate can restyle or replace it, as long as auth.js keeps giving the API an ID token.

import { useState } from "react";
import { confirmSignUp, resendCode, signIn, signUp } from "../lib/auth";

export default function LoginForm({ onSignedIn, onClose }) {
  // "signIn", "signUp" or "confirm", which decides what the form shows
  const [mode, setMode] = useState("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Runs one of the auth steps, showing any error Cognito sends back
  const run = async (step) => {
    setBusy(true);
    setMessage("");
    try {
      await step();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = () =>
    run(async () => {
      const result = await signIn(email, password);
      if (result === "confirm") {
        await resendCode(email);
        setMode("confirm");
        setMessage("Your account isn't confirmed yet. We sent a new code to your email.");
      } else {
        onSignedIn(email);
      }
    });

  const handleSignUp = () =>
    run(async () => {
      const needsCode = await signUp(email, password);
      if (needsCode) {
        setMode("confirm");
        setMessage(`We sent a code to ${email}. Enter it below.`);
      } else {
        await signIn(email, password);
        onSignedIn(email);
      }
    });

  // After confirming we sign in right away so the user doesn't have to type everything again
  const handleConfirm = () =>
    run(async () => {
      await confirmSignUp(email, code);
      await signIn(email, password);
      onSignedIn(email);
    });

  // Pressing Enter in the form does the main action for the current step
  const handleSubmit = (e) => {
    e.preventDefault();
    if (mode === "signIn") handleSignIn();
    else if (mode === "signUp") handleSignUp();
    else handleConfirm();
  };

  const titles = { signIn: "Sign in", signUp: "Create an account", confirm: "Confirm your email" };

  return (
    <section className="panel login" role="dialog" aria-modal="true" aria-label={titles[mode]}>
      <div className="login-head">
        <h2>{titles[mode]}</h2>
        <button type="button" className="text-btn" onClick={onClose}>Close</button>
      </div>
      <p className="hint">Sign in to save your recordings and your gesture sounds.</p>

      <form onSubmit={handleSubmit}>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={mode === "signUp" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {mode === "confirm" && (
          <label>
            Code from the email
            <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          </label>
        )}

        {message && <p className="message">{message}</p>}

        <div className="login-actions">
          <button type="submit" className="primary" disabled={busy}>
            {mode === "signIn" ? "Sign in" : mode === "signUp" ? "Create account" : "Confirm"}
          </button>
          {mode === "signIn" && (
            <button type="button" className="text-btn" onClick={() => setMode("signUp")} disabled={busy}>
              New here? Create an account
            </button>
          )}
          {mode === "signUp" && (
            <button type="button" className="text-btn" onClick={() => setMode("signIn")} disabled={busy}>
              I already have an account
            </button>
          )}
          {mode === "confirm" && (
            <button type="button" className="text-btn" onClick={() => run(() => resendCode(email))} disabled={busy}>
              Send a new code
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
