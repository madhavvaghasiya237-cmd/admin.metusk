export function parseCheckoutLocation(hash: string) {
  return /^#unfinished-checkouts\/([\w-]{1,100})$/.exec(hash)?.[1] ?? null;
}
