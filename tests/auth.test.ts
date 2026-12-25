import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { isAdminAccountList } from "../lib/admin-accounts.ts";

const directory = mkdtempSync(join(tmpdir(), "metusk-auth-test-"));
process.env.BETTER_AUTH_URL = "http://127.0.0.1:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(48).toString("base64url");
process.env.AUTH_DATABASE_PATH = join(directory, "auth.sqlite");
delete process.env.DATABASE_URL;
const { authOptions, authDatabase } = await import("../lib/auth-config.ts");
const auth = betterAuth(authOptions);
const email = "test-admin@example.com";
const password = "test-only-correct-password-7824";
let ownerCookie = "";

function request(path: string, body?: unknown, cookie = "", ip = "192.0.2.1", origin = "http://127.0.0.1:3000", requestOrigin = "http://127.0.0.1:3000") {
  return auth.handler(new Request(`${requestOrigin}/api/auth${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Origin: origin, "X-Forwarded-For": ip, ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

function cookies(response: Response) {
  return response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
}

before(async () => {
  await (await getMigrations(authOptions)).runMigrations();
  const setupAuth = betterAuth({
    ...authOptions,
    hooks: undefined,
    user: { ...authOptions.user, additionalFields: { role: { ...authOptions.user.additionalFields.role, defaultValue: "admin" } } },
    emailAndPassword: { ...authOptions.emailAndPassword, autoSignIn: false },
  });
  await setupAuth.api.signUpEmail({ body: { email, password, name: "Test Admin" } });
  const pending = await setupAuth.api.signUpEmail({ body: { email: "pending@example.com", password, name: "Pending Member" } });
  const { adapter } = await auth.$context;
  await adapter.update({ model: "user", where: [{ field: "id", value: pending.user.id }], update: { role: "pending" } });
  ownerCookie = cookies(await request("/sign-in/email", { email, password }, "", "192.0.2.99"));
});

after(async () => {
  if (authDatabase instanceof DatabaseSync) authDatabase.close();
  else await authDatabase.end();
  rmSync(directory, { recursive: true, force: true });
});

test("public signup rejects anonymous and forged admin registrations without creating users or sessions", async () => {
  for (const [index, path] of ["/sign-up/email", "/sign-up/email/"].entries()) {
    const email = `public-${index}@example.com`;
    const response = await request(path, { email, password, name: "Public Member", role: "admin" }, "", `192.0.2.${40 + index}`);
    assert.ok([403, 404].includes(response.status), `${path}: ${response.status}`);
    assert.equal(response.headers.get("set-cookie"), null);
    const { adapter } = await auth.$context;
    assert.equal(await adapter.findOne({ model: "user", where: [{ field: "email", value: email }] }), null);
  }
});

test("workspace account details require an active admin and expose only names, emails, roles and creation dates", async () => {
  assert.equal((await request("/admin/accounts")).status, 401);
  assert.equal((await request("/admin/accounts", undefined, `${ownerCookie}forged`)).status, 401);
  const pending = await request("/sign-in/email", { email: "pending@example.com", password }, "", "192.0.2.62");
  assert.equal((await request("/admin/accounts", undefined, cookies(pending))).status, 403);
  const response = await request("/admin/accounts", undefined, ownerCookie);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control")!, /private.*no-store/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const data = await response.json();
  assert.ok(isAdminAccountList(data));
  assert.equal(data.accounts.find(account => account.email === email)?.role, "admin");
  assert.equal(data.accounts.find(account => account.email === "pending@example.com")?.role, "pending");
  for (const account of data.accounts) {
    assert.deepEqual(Object.keys(account).sort(), ["createdAt", "email", "id", "name", "role"]);
    assert.equal(new Date(account.createdAt).toISOString(), account.createdAt);
  }
  assert.equal(isAdminAccountList({ ...data, accounts: [{ ...data.accounts[0], createdAt: "invalid-date" }] }), false);
  assert.equal(isAdminAccountList({ ...data, accounts: [{ ...data.accounts[0], role: undefined }] }), false);
  assert.equal(isAdminAccountList({ ...data, accounts: [data.accounts[0], data.accounts[0]] }), false);
  const internalList = await auth.api.listAdminAccounts({ headers: new Headers({ Cookie: ownerCookie }) });
  assert.ok(isAdminAccountList(internalList));
  const owner = data.accounts.find(account => account.email === email)!;
  const { adapter } = await auth.$context;
  try {
    await adapter.update({ model: "user", where: [{ field: "id", value: owner.id }], update: { role: "pending" } });
    assert.equal((await request("/admin/accounts", undefined, ownerCookie)).status, 403);
  } finally {
    await adapter.update({ model: "user", where: [{ field: "id", value: owner.id }], update: { role: "admin" } });
  }
});

test("pending accounts cannot create accounts or promote themselves; owner approval updates an existing session", async () => {
  const anonymous = await request("/get-session");
  assert.equal(await anonymous.json(), null);
  const signIn = await request("/sign-in/email", { email: "pending@example.com", password }, "", "192.0.2.31");
  assert.equal(signIn.status, 200);
  const cookie = cookies(signIn);
  const create = await request("/sign-up/email", { email: "forged-admin@example.com", password, name: "Forged Admin", role: "admin" }, cookie, "192.0.2.31");
  assert.equal(create.status, 403);
  const promote = await request("/update-user", { role: "admin" }, cookie);
  assert.equal(promote.status, 400);
  const session = await (await request("/get-session", undefined, cookie)).json();
  assert.equal(session.user.role, "pending");
  const { adapter } = await auth.$context;
  await adapter.update({ model: "user", where: [{ field: "id", value: session.user.id }], update: { role: "admin" } });
  assert.equal((await (await request("/get-session", undefined, cookie)).json()).user.role, "admin");
});

test("administrators create working admin logins without changing their session, accepting roles or overwriting duplicate accounts", async () => {
  const email = "new-admin@example.com";
  const response = await request("/sign-up/email", { email, password, name: "New Admin", role: "pending" }, ownerCookie, "192.0.2.10");
  assert.equal(response.status, 200);
  const created = await response.json();
  assert.equal(created.user.role, "admin");
  assert.equal(created.token, null);
  assert.equal(response.headers.get("set-cookie"), null);
  const accountList = await (await request("/admin/accounts", undefined, ownerCookie)).json();
  assert.ok(isAdminAccountList(accountList));
  assert.deepEqual(accountList.accounts[0], { id: created.user.id, name: "New Admin", email, role: "admin", createdAt: created.user.createdAt });
  assert.equal((await (await request("/get-session", undefined, ownerCookie)).json()).user.email, "test-admin@example.com");
  const login = await request("/sign-in/email", { email, password }, "", "192.0.2.32");
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user.role, "admin");
  const duplicate = await request("/sign-up/email", { email: email.toUpperCase(), password: "different-password-12345", name: "Replacement" }, ownerCookie, "192.0.2.10");
  assert.equal(duplicate.status, 409);
  const { adapter } = await auth.$context;
  const user = await adapter.findOne<{ id: string; name: string }>({ model: "user", where: [{ field: "email", value: email }] });
  assert.equal(user?.id, created.user.id);
  assert.equal(user?.name, "New Admin");
  assert.equal((await request("/sign-in/email", { email, password }, "", "192.0.2.32")).status, 200);
});

test("workspace account pagination is bounded, newest first, and rejects invalid pages", async () => {
  const { adapter } = await auth.$context;
  const initialTotal = await adapter.count({ model: "user" });
  for (let index = 0; index < 22; index++) {
    const at = new Date(Date.UTC(2020, 0, 1, 0, 0, index));
    await adapter.create({ model: "user", data: { id: `account-list-${index}`, name: `List Member ${index}`, email: `list-${index}@example.test`, role: "pending", emailVerified: false, createdAt: at, updatedAt: at } });
  }
  const first = await (await request("/admin/accounts?page=1", undefined, ownerCookie)).json();
  const second = await (await request("/admin/accounts?page=2", undefined, ownerCookie)).json();
  assert.ok(isAdminAccountList(first)); assert.ok(isAdminAccountList(second));
  assert.equal(first.total, initialTotal + 22);
  assert.equal(first.accounts.length, 20);
  assert.equal(second.accounts.length, first.total - 20);
  const accounts = [...first.accounts, ...second.accounts];
  assert.equal(new Set(accounts.map(account => account.id)).size, first.total);
  assert.ok(accounts.every((account, index) => index === 0 || accounts[index - 1].createdAt >= account.createdAt));
  for (const page of ["0", "-1", "1.5", "abc", "1000000", "3"]) assert.equal((await request(`/admin/accounts?page=${page}`, undefined, ownerCookie)).status, 400);
});

test("bad credentials return a generic error without disclosing whether an admin exists", async () => {
  const wrongPassword = await request("/sign-in/email", { email, password: "incorrect-password" }, "", "192.0.2.2");
  const unknownEmail = await request("/sign-in/email", { email: "unknown@example.com", password }, "", "192.0.2.3");
  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownEmail.status, 401);
  assert.deepEqual(await wrongPassword.json(), await unknownEmail.json());
  assert.equal(wrongPassword.headers.get("set-cookie"), null);
});

test("registration enforces name limits on the server even when browser validation is bypassed", async () => {
  for (const name of [" ", "a", "a".repeat(101)]) {
    const response = await request("/sign-up/email", { email: "invalid-name@example.com", password, name }, ownerCookie, "192.0.2.11");
    assert.equal(response.status, 400);
  }
  const { adapter } = await auth.$context;
  assert.equal(await adapter.findOne({ model: "user", where: [{ field: "email", value: "invalid-name@example.com" }] }), null);
});

test("account creation validates credentials and rejects cross-origin, expired and revoked administrator sessions", async () => {
  const body = { email: "invalid-account@example.com", password, name: "New Admin" };
  for (const [index, override] of [{ password: "short" }, { password: "a".repeat(129) }, { email: "invalid-email" }, { email: `${"a".repeat(243)}@example.com` }].entries()) {
    const response = await request("/sign-up/email", { ...body, ...override }, ownerCookie, `192.0.2.${50 + index}`);
    assert.equal(response.status, 400);
  }
  assert.equal((await request("/sign-up/email", body, ownerCookie, "192.0.2.54", "https://attacker.example")).status, 403);
  const login = await request("/sign-in/email", { email, password }, "", "192.0.2.55");
  const expiredCookie = cookies(login);
  const { token } = await login.json();
  assert.ok(authDatabase instanceof DatabaseSync);
  authDatabase.prepare('UPDATE "metusk_admin_session" SET "expiresAt" = ? WHERE token = ?').run(Date.now() - 1000, token);
  assert.equal((await request("/sign-up/email", body, expiredCookie, "192.0.2.55")).status, 403);
  const revokedCookie = cookies(await request("/sign-in/email", { email, password }, "", "192.0.2.56"));
  assert.equal((await request("/sign-out", {}, revokedCookie, "192.0.2.56")).status, 200);
  assert.equal((await request("/sign-up/email", body, revokedCookie, "192.0.2.56")).status, 403);
  const { adapter } = await auth.$context;
  assert.equal(await adapter.findOne({ model: "user", where: [{ field: "email", value: body.email }] }), null);
});

test("valid login uses a hashed password and HttpOnly session, survives a new auth instance, and logout revokes it", async () => {
  const response = await request("/sign-in/email", { email, password, rememberMe: false }, "", "192.0.2.4");
  assert.equal(response.status, 200);
  const cookie = cookies(response);
  assert.match(response.headers.get("set-cookie")!, /HttpOnly/i);
  assert.match(response.headers.get("set-cookie")!, /SameSite=Lax/i);
  const sessionCookie = response.headers.getSetCookie().find((value) => value.startsWith("metusk-admin.session_token="))!;
  assert.ok(sessionCookie);
  assert.doesNotMatch(sessionCookie, /Max-Age=|Expires=/i);
  const session = await (await request("/get-session", undefined, cookie)).json();
  assert.equal(session.user.email, email);
  assert.equal(session.user.role, "admin");
  assert.ok(Date.parse(session.session.expiresAt) > Date.now());
  assert.ok(Date.parse(session.session.expiresAt) <= Date.now() + 8 * 60 * 60 * 1000);
  const freshInstance = betterAuth(authOptions);
  assert.equal((await freshInstance.api.getSession({ headers: new Headers({ Cookie: cookie }) }))?.user.email, email);
  assert.ok(authDatabase instanceof DatabaseSync);
  const account = authDatabase.prepare('SELECT password FROM "metusk_admin_account"').get()!;
  assert.equal(typeof account.password, "string");
  assert.notEqual(account.password, password);
  const logout = await request("/sign-out", {}, cookie);
  assert.equal(logout.status, 200);
  assert.equal(await (await request("/get-session", undefined, cookie)).json(), null);
  assert.equal((await request("/admin/accounts", undefined, cookie)).status, 401);
});

test("Remember me creates a seven-day persistent session and a later unchecked login uses a browser-session cookie", async () => {
  const response = await request("/sign-in/email", { email, password, rememberMe: true }, "", "192.0.2.12");
  assert.equal(response.status, 200);
  const cookie = cookies(response);
  const sessionCookie = response.headers.getSetCookie().find((value) => value.startsWith("metusk-admin.session_token="))!;
  assert.match(sessionCookie, /Max-Age=604800/i);
  assert.match(sessionCookie, /HttpOnly/i);
  const session = await (await request("/get-session", undefined, cookie)).json();
  assert.equal(session.user.email, email);
  assert.ok(Math.abs(Date.parse(session.session.expiresAt) - Date.parse(session.session.createdAt) - 7 * 24 * 60 * 60 * 1000) < 1000);
  const freshInstance = betterAuth(authOptions);
  assert.equal((await freshInstance.api.getSession({ headers: new Headers({ Cookie: cookie }) }))?.user.email, email);
  const unchecked = await request("/sign-in/email", { email, password, rememberMe: false }, cookie, "192.0.2.13");
  assert.equal(unchecked.status, 200);
  const uncheckedCookie = unchecked.headers.getSetCookie().find((value) => value.startsWith("metusk-admin.session_token="))!;
  assert.doesNotMatch(uncheckedCookie, /Max-Age=|Expires=/i);
  const uncheckedSession = await (await request("/get-session", undefined, cookies(unchecked))).json();
  assert.ok(Math.abs(Date.parse(uncheckedSession.session.expiresAt) - Date.parse(uncheckedSession.session.createdAt) - 8 * 60 * 60 * 1000) < 1000);
  assert.equal((await request("/sign-out", {}, cookie)).status, 200);
  assert.equal(await (await request("/get-session", undefined, cookie)).json(), null);
});

test("local host aliases allow login, Remember me and logout on the configured port", async () => {
  for (const [index, origin] of ["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"].entries()) {
    const ip = `192.0.2.${20 + index}`;
    for (const rememberMe of [false, true]) {
      const response = await request("/sign-in/email", { email, password, rememberMe }, "", ip, origin, origin);
      assert.equal(response.status, 200, `${origin}, rememberMe=${rememberMe}`);
      const cookie = cookies(response);
      const sessionCookie = response.headers.getSetCookie().find((value) => value.startsWith("metusk-admin.session_token="))!;
      assert.ok(sessionCookie);
      if (rememberMe) assert.match(sessionCookie, /Max-Age=604800/i);
      else assert.doesNotMatch(sessionCookie, /Max-Age=|Expires=/i);
      const freshInstance = betterAuth(authOptions);
      const session = await freshInstance.api.getSession({ headers: new Headers({ Cookie: cookie }) });
      assert.equal(session?.user.email, email);
      const duration = (rememberMe ? 7 * 24 : 8) * 60 * 60 * 1000;
      assert.ok(Math.abs(session!.session.expiresAt.getTime() - session!.session.createdAt.getTime() - duration) < 1000);
      assert.equal((await request("/sign-out", {}, cookie, ip, origin, origin)).status, 200);
      assert.equal(await freshInstance.api.getSession({ headers: new Headers({ Cookie: cookie }) }), null);
    }
  }
});

test("forged and expired sessions never authorize access", async () => {
  const response = await request("/sign-in/email", { email, password }, "", "192.0.2.5");
  const cookie = cookies(response);
  assert.equal(await (await request("/get-session", undefined, `${cookie}forged`)).json(), null);
  const { token } = await response.json();
  assert.ok(authDatabase instanceof DatabaseSync);
  authDatabase.prepare('UPDATE "metusk_admin_session" SET "expiresAt" = ? WHERE token = ?').run(Date.now() - 1000, token);
  assert.equal(await (await request("/get-session", undefined, cookie)).json(), null);
  assert.equal((await request("/admin/accounts", undefined, cookie)).status, 401);
});

test("cross-origin login and logout are blocked", async () => {
  const login = await request("/sign-in/email", { email, password }, "", "192.0.2.6", "https://attacker.example");
  assert.equal(login.status, 403);
  const validLogin = await request("/sign-in/email", { email, password }, "", "192.0.2.8");
  const cookie = cookies(validLogin);
  const logout = await request("/sign-out", {}, cookie, "192.0.2.6", "https://attacker.example");
  assert.equal(logout.status, 403);
  assert.equal((await (await request("/get-session", undefined, cookie)).json()).user.email, email);
  for (const origin of ["http://localhost:3001", "http://localhost.attacker.example:3000"]) {
    assert.equal((await request("/sign-in/email", { email, password }, "", "192.0.2.15", origin)).status, 403);
  }
});

test("login throttling is persisted and applies across auth instances", async () => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await request("/sign-in/email", { email, password: "wrong-password" }, "", "192.0.2.7");
    assert.equal(response.status, 401);
  }
  const restarted = betterAuth(authOptions);
  const blocked = await restarted.handler(new Request("http://127.0.0.1:3000/api/auth/sign-in/email", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:3000", "X-Forwarded-For": "192.0.2.7" }, body: JSON.stringify({ email, password }),
  }));
  assert.equal(blocked.status, 429);
});

test("configuration fails closed for missing secrets, insecure origins and ephemeral production storage", () => {
  const invalid = [
    { BETTER_AUTH_SECRET: "", expected: /BETTER_AUTH_SECRET/ },
    { BETTER_AUTH_URL: "http://admin.example.com", expected: /Use HTTPS/ },
    { NODE_ENV: "production", AUTH_DATABASE_PATH: "", expected: /Production requires/ },
  ] as const;
  for (const { expected, ...overrides } of invalid) {
    const result = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", "await import('./lib/auth-config.ts')"], {
      env: { ...process.env, ...overrides }, encoding: "utf8",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, expected);
  }
  for (const baseURL of ["https://admin.example.com", "http://127.0.0.1:3000"]) {
    const production = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", "const {authOptions,authDatabase}=await import('./lib/auth-config.ts'); console.log(JSON.stringify({secure:authOptions.advanced.useSecureCookies,origins:authOptions.trustedOrigins})); authDatabase.close()"], {
      env: { ...process.env, NODE_ENV: "production", BETTER_AUTH_URL: baseURL }, encoding: "utf8",
    });
    assert.equal(production.status, 0, production.stderr);
    assert.deepEqual(JSON.parse(production.stdout), { secure: baseURL.startsWith("https:"), origins: [baseURL] });
  }
});
