import { kycHandlers } from "../../../../../../lib/seller-kyc-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ documentId: string }> }) {
  return kycHandlers.document(request, null, (await params).documentId);
}
