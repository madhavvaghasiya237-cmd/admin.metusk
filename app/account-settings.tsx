"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, ChevronRight, KeyRound, LockKeyhole, RefreshCw, ShieldCheck, UserPlus, UserRound } from "lucide-react";
import { isAdminAccountList } from "../lib/admin-accounts";
import type { AdminAccount, AdminAccountList } from "../lib/admin-accounts";

const accountDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export function AccountTable({ accounts }: { accounts: AdminAccount[] }) {
  return <div className="table-scroll"><table className="data-table">
    <thead><tr>{["Name", "Email address", "Role", "Created on (IST)"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{accounts.map(account => <tr key={account.id}>
      <td><strong>{account.name}</strong></td>
      <td>{account.email}</td>
      <td><span className={`payment-badge ${account.role === "admin" ? "paid" : "pending"}`}>{account.role === "admin" ? "Administrator" : account.role === "pending" ? "Pending access" : account.role}</span></td>
      <td><time dateTime={account.createdAt}>{accountDate.format(new Date(account.createdAt))}</time></td>
    </tr>)}</tbody>
  </table></div>;
}

export default function AccountSettings({ onBack }: { onBack: () => void }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [accounts, setAccounts] = useState<AdminAccountList | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setListError("");
    async function load() {
      try {
        const response = await fetch(`/api/auth/admin/accounts?page=${page}`, { cache: "no-store", credentials: "same-origin", signal: controller.signal });
        if (!response.ok) throw new Error([401, 403].includes(response.status) ? "Sign in with an administrator account to view accounts." : "Accounts could not be loaded. Please try again.");
        const data: unknown = await response.json();
        if (!isAdminAccountList(data)) throw new Error("The account list could not be read. Please refresh it.");
        if (!controller.signal.aborted) setAccounts(data);
      } catch (error) {
        if (!controller.signal.aborted) setListError(error instanceof Error ? error.message : "Accounts could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [page, reload]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError("");
    setMessage("");
    if (fields.get("password") !== fields.get("confirmPassword")) {
      setError("Passwords do not match.");
      return;
    }
    const email = String(fields.get("email") ?? "").trim();
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: String(fields.get("name") ?? "").trim(), email, password: String(fields.get("password") ?? "") }),
      });
      if (!response.ok) {
        setError(response.status === 403 ? "Only administrators can create accounts. Sign in again and retry."
          : response.status === 409 ? "An account with this email already exists."
          : response.status === 429 ? "Too many attempts. Please wait a minute and try again."
          : [400, 422].includes(response.status) ? "Could not create the account. Check the name, email and password."
          : "This service is temporarily unavailable. Please try again.");
        return;
      }
      form.reset();
      setMessage(`Account created for ${email}. They can sign in now.`);
      setPage(1); setReload(value => value + 1);
    } catch {
      setError("Unable to connect. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="account-settings-page">
    <div className="page-heading">
      <div>
        <div className="breadcrumb">Settings <ChevronRight size={13} />Create account</div>
        <button type="button" className="back-button" onClick={onBack} disabled={submitting}><ArrowLeft size={15} />Settings</button>
        <h1 id="account-settings-heading">Create account</h1>
        <p>Give someone access to your admin workspace.</p>
      </div>
      <div className="heading-actions">
        <button className="button" type="button" onClick={onBack} disabled={submitting}>Cancel</button>
        <button className="button primary" type="submit" form="account-settings-form" aria-busy={submitting} disabled={submitting}>
          {submitting ? <RefreshCw size={16} className="product-save-spinner" aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </div>
    </div>
    {error && <p className="bulk-error" role="alert">{error}</p>}
    {message && <p className="payment-action-note" role="status">{message}</p>}
    <form id="account-settings-form" className="product-form product-editor-form" onSubmit={submit} aria-labelledby="account-settings-heading" aria-busy={submitting}>
      <div className="product-form-main">
        <section className="card product-editor-card" aria-labelledby="account-details-heading">
          <div className="product-section-heading"><h2 id="account-details-heading"><UserRound size={18} aria-hidden="true" />Account details</h2></div>
          <div className="form-columns">
            <label>Full name<input name="name" autoComplete="off" placeholder="e.g. Aarav Shah" minLength={2} maxLength={100} required disabled={submitting} /></label>
            <label>Email address<input name="email" type="email" autoComplete="off" placeholder="name@example.com" maxLength={254} required disabled={submitting} /></label>
          </div>
        </section>
        <section className="card product-editor-card" aria-labelledby="account-login-heading">
          <div className="product-section-heading"><h2 id="account-login-heading"><LockKeyhole size={18} aria-hidden="true" />Login details</h2></div>
          <div className="form-columns">
            <label>Password<input name="password" type="password" autoComplete="new-password" placeholder="Enter a password" minLength={12} maxLength={128} required disabled={submitting} aria-describedby="account-password-guidance" /></label>
            <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" placeholder="Re-enter password" minLength={12} maxLength={128} required disabled={submitting} aria-describedby="account-password-guidance" /></label>
          </div>
          <p id="account-password-guidance" className="muted caption">Use 12–128 characters. Share the login details privately with the account holder.</p>
        </section>
      </div>
      <aside className="product-form-side">
        <section className="card product-editor-card" aria-labelledby="account-access-heading">
          <div className="product-section-heading"><h2 id="account-access-heading"><ShieldCheck size={18} aria-hidden="true" />Account access</h2></div>
          <label>Account role<input value="Administrator" readOnly aria-readonly="true" /></label>
          <p className="muted caption">New accounts receive full administrator access, including products, orders, customers and workspace settings.</p>
        </section>
        <section className="card product-delivery-note"><KeyRound size={21} aria-hidden="true" /><div><strong>Ready to sign in</strong><p className="muted caption">The account holder can sign in as soon as you create their account.</p></div></section>
      </aside>
    </form>
    <section className="card list-card" aria-labelledby="workspace-accounts-heading" aria-busy={loading}>
      <div className="list-toolbar">
        <div><h2 id="workspace-accounts-heading">Workspace accounts</h2><p className="muted caption">{accounts ? `${accounts.total} accounts · ` : ""}Roles, sign-in emails and creation dates.</p></div>
        <button className="button" type="button" disabled={loading || submitting} onClick={() => setReload(value => value + 1)}><RefreshCw size={16} className={loading ? "product-save-spinner" : undefined} aria-hidden="true" />Refresh accounts</button>
      </div>
      {listError && <p className="bulk-error" role="alert">{listError}</p>}
      <AccountTable accounts={accounts?.accounts ?? []} />
      {!accounts?.accounts.length && <div className="empty-state" role={loading ? "status" : undefined}><UserRound size={28} aria-hidden="true" /><h3>{loading ? "Loading accounts…" : listError ? "Accounts could not be loaded" : "No accounts yet"}</h3><p>{loading ? "Getting workspace login details." : listError ? "Use Refresh accounts to try again." : "Created accounts will appear here."}</p></div>}
      {accounts && accounts.pages > 1 && <div className="pagination"><span>{accounts.total} accounts</span><div>
        <button type="button" className="button" disabled={loading || accounts.page === 1} onClick={() => setPage(accounts.page - 1)}>Previous</button>
        <span>Page {accounts.page} of {accounts.pages}</span>
        <button type="button" className="button" disabled={loading || accounts.page === accounts.pages} onClick={() => setPage(accounts.page + 1)}>Next</button>
      </div></div>}
    </section>
  </div>;
}
