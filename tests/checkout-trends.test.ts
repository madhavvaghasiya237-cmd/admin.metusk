import test from "node:test";
import assert from "node:assert/strict";
import { checkoutTrends } from "../lib/checkout-trends.ts";
import type { UnfinishedCheckout } from "../lib/unfinished-checkouts.ts";

test("checkout mini charts aggregate exact values on India dates and keep empty days at zero", () => {
  const base: UnfinishedCheckout = { id:"one", customerId:"customer", customer:"Sample", email:"sample@example.invalid", productId:"product", product:"Design", amountPaise:49900, createdAt:"2026-12-20T00:00:00Z", abandonedAt:"2026-12-22T20:00:00Z", status:"Abandoned", recoveredAt:null, suppressed:false, timeline:[] };
  const points = checkoutTrends([base, {...base,id:"two",amountPaise:249900,status:"Recovered",recoveredAt:"2026-12-23T01:00:00Z"}, {...base,id:"old",abandonedAt:"2026-11-01T00:00:00Z"}], "2026-12-23T10:00:00Z");
  assert.equal(points.length,14);
  assert.deepEqual(points.at(-1),{day:"2026-12-23",abandoned:1,potential:499,recovered:1,revenue:2499});
  assert(points.slice(0,-1).every(p=>p.abandoned===0 && p.potential===0 && p.recovered===0 && p.revenue===0));
  assert(checkoutTrends([],"2026-12-23T10:00:00Z").every(p=>p.recovered===0 && p.revenue===0));
});

test("checkout detail bookmarks accept only a single bounded checkout ID", async()=>{
  const {parseCheckoutLocation}=await import("../lib/checkout-location.ts");
  assert.equal(parseCheckoutLocation("#unfinished-checkouts/ORD-123"),"ORD-123");
  for(const hash of ["#unfinished-checkouts","#unfinished-checkouts/","#unfinished-checkouts/../orders","#unfinished-checkouts/%2F","#unfinished-checkouts/a/b",`#unfinished-checkouts/${"x".repeat(101)}`])assert.equal(parseCheckoutLocation(hash),null);
});
