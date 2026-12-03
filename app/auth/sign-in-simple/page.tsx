import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "../../../lib/auth";
import AuthForm from "../auth-form";

export const metadata: Metadata = { title: "Sign In | Metusk Admin" };

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  const session = await getSession();
  if (session) redirect(session.user.role === "admin" ? "/" : "/auth/access-pending/");
  return <AuthForm mode="sign-in" />;
}
