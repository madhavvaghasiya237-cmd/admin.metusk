export type AdminAccount = { id: string; name: string; email: string; role: string; createdAt: string };
export type AdminAccountList = { accounts: AdminAccount[]; total: number; page: number; pages: number };

export function isAdminAccountList(value: unknown): value is AdminAccountList {
  if (!value || typeof value !== "object") return false;
  const data = value as AdminAccountList;
  return Number.isSafeInteger(data.total) && data.total >= 0 && Number.isSafeInteger(data.page) && data.page >= 1 &&
    Number.isSafeInteger(data.pages) && data.pages >= data.page && Array.isArray(data.accounts) &&
    data.accounts.every(account => account && typeof account.id === "string" && typeof account.name === "string" &&
      typeof account.email === "string" && typeof account.role === "string" && typeof account.createdAt === "string" && Number.isFinite(Date.parse(account.createdAt))) &&
    new Set(data.accounts.map(account => account.id)).size === data.accounts.length;
}
