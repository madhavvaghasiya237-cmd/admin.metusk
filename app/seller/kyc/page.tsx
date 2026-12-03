import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "../../../lib/auth";
import SellerKycForm from "./kyc-form";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Seller KYC | Metusk" };
export default async function SellerKycPage() {
  const session = await getSession();
  if (!session) redirect("https://metusk.com");
  if (session.user.role === "admin") redirect("/#seller-kyc");
  return <SellerKycForm name={session.user.name} email={session.user.email} />;
}
