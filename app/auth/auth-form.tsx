"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, LoaderCircle, ShieldCheck } from "lucide-react";

export default function AuthForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(fields.get("email") ?? "").trim(),
          password: String(fields.get("password") ?? ""),
          rememberMe: fields.get("rememberMe") === "on",
        }),
      });
      if (!response.ok) {
        setError(response.status === 429
          ? "Too many attempts. Please wait a minute and try again."
          : response.status === 401
            ? "Email or password is incorrect."
            : "This service is temporarily unavailable. Please try again.");
        return;
      }
      window.location.replace("/");
    } catch {
      setError("Unable to connect. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-heading">
        <a className="auth-brand" href="https://metusk.com" aria-label="Metusk Design House website">
          <img src="/metusk-logo.png" alt="Metusk" width="50" height="50" />
        </a>
        <h1 id="auth-heading">Welcome back!</h1>
        <p className="auth-description">Please enter your credentials to sign in!</p>
        <form onSubmit={submit} aria-busy={submitting}>
          <div className="auth-field">
            <label htmlFor="sign-in-email">Email</label>
            <input id="sign-in-email" name="email" type="email" autoComplete="username" placeholder="Email" maxLength={254} required disabled={submitting} aria-describedby={error ? "sign-in-error" : undefined} />
          </div>
          <div className="auth-field">
            <label htmlFor="sign-in-password">Password</label>
            <div className="auth-password">
              <input id="sign-in-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Password" maxLength={128} required disabled={submitting} aria-describedby={error ? "sign-in-error" : undefined} />
              <button type="button" className="auth-password-toggle" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <label className="auth-remember">
            <input type="checkbox" name="rememberMe" disabled={submitting} />
            <span>Remember me for 7 days</span>
          </label>
          {error && <p id="sign-in-error" className="auth-error" role="alert"><AlertCircle size={17} aria-hidden="true" /><span>{error}</span></p>}
          <button className="button primary auth-submit" type="submit" disabled={submitting}>
            {submitting && <LoaderCircle size={17} className="auth-spinner" aria-hidden="true" />}
            {submitting ? "Signing in…" : "Sign In"}
          </button>
        </form>
        <div className="auth-divider"><span>Metusk Admin</span></div>
        <p className="auth-access-note"><ShieldCheck size={16} aria-hidden="true" />Authorized administrators only</p>
      </section>
    </main>
  );
}
