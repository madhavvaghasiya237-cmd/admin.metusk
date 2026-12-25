import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { demoSellers, restoreAdminDemo } from "../lib/admin-demo.ts";
import { demoWorkspaceResponse } from "../lib/workspace-demo.ts";
import type { DemoFinanceSnapshot, DemoCheckoutSnapshot, DemoCheckoutDetail } from "../lib/workspace-demo.ts";
import type { KycList, KycRecord } from "../lib/seller-kyc.ts";
import { isSellerDetailsSnapshot, isSellerProductsSnapshot } from "../lib/seller-products.ts";

const now = new Date("2026-12-25T06:00:00Z");

test("demo sellers, products, KYC, earnings and payouts share identities and reconcile their amounts", () => {
  const demo = restoreAdminDemo({}, now);
  const finance = demoWorkspaceResponse("/api/admin/seller-finance", {}, now) as DemoFinanceSnapshot;
  assert.equal(finance.source, "demo");
  assert.equal(finance.sellers.length, demoSellers.length);
  assert.ok(finance.ledger.length > 0);
  assert.ok(finance.payouts.length > 0);
  assert.equal(finance.operational, false);
  const kyc = demoWorkspaceResponse("/api/admin/seller-kyc?status=all&page=1", {}, now) as KycList;
  assert.equal(kyc.total, demoSellers.length);
  assert.equal(Object.values(kyc.counts).reduce((sum, count) => sum + count, 0), kyc.total);
  const pending = demoWorkspaceResponse("/api/admin/seller-kyc?status=submitted", {}, now) as KycList;
  assert.ok(pending.records.length > 0);
  assert.ok(pending.records.every(record => record.status === "submitted"));
  for (const seller of finance.sellers) {
    const details = demoWorkspaceResponse(`/api/admin/sellers/${seller.id}`, {}, now);
    assert.ok(isSellerDetailsSnapshot(details));
    const products = demoWorkspaceResponse(`/api/admin/sellers/${seller.id}/products`, {}, now);
    assert.ok(isSellerProductsSnapshot(products));
    assert.ok(products.products.length > 0);
    assert.ok(products.products.every(product => demo.products.some(row => row.id === product.id && row.sellerId === seller.id)));
    assert.equal(seller.grossPaise, details.ledger.reduce((sum, entry) => sum + entry.gross_paise, 0));
    assert.equal(seller.availablePaise, details.ledger.filter(entry => !entry.payout_id).reduce((sum, entry) => sum + entry.net_paise!, 0));
    const record = demoWorkspaceResponse(`/api/admin/seller-kyc?ownerId=${seller.id}`, {}, now) as KycRecord;
    assert.equal(record.email, seller.email);
    assert.equal((demoWorkspaceResponse(`/api/admin/seller-kyc/${record.id}`, {}, now) as KycRecord).id, record.id);
    for (const payout of details.payouts) assert.equal(payout.amount_paise, details.ledger.filter(entry => entry.payout_id === payout.id).reduce((sum, entry) => sum + entry.net_paise!, 0));
  }
});

test("demo abandoned and recovered checkouts link to existing customers, orders, products and preview events", () => {
  const demo = restoreAdminDemo({}, now);
  const snapshot = demoWorkspaceResponse("/api/admin/unfinished-checkouts", {}, now) as DemoCheckoutSnapshot;
  assert.equal(snapshot.source, "demo");
  assert.ok(snapshot.records.some(record => record.status === "Recovered"));
  assert.ok(snapshot.records.some(record => record.status === "Abandoned"));
  for (const record of snapshot.records) {
    assert.ok(demo.customers.orders.some(order => order.id === record.id && order.customerId === record.customerId));
    assert.ok(demo.products.some(product => product.id === record.productId));
    const detail = demoWorkspaceResponse(`/api/admin/unfinished-checkouts/${encodeURIComponent(record.id)}`, {}, now) as DemoCheckoutDetail;
    assert.deepEqual(detail.record, record);
    assert.ok(detail.events.every(event => event.source === "preview" && event.productId === record.productId && Date.parse(event.at) <= Date.parse(record.createdAt)));
  }
  assert.throws(() => demoWorkspaceResponse("/api/admin/sellers/missing", {}, now), /not found/);
  assert.throws(() => demoWorkspaceResponse("/api/admin/unfinished-checkouts/missing", {}, now), /not found/);
});

test("local preview avoids backend calls and rejects mutations; production retains backend requests", () => {
  for (const mode of ["development", "production"] as const) {
    const result = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", `
      import assert from 'node:assert/strict';
      const {commerceRequest}=await import('./lib/commerce-client.ts');
      const {adminDemoMode}=await import('./lib/admin-demo.ts');
      assert.equal(adminDemoMode,process.env.NODE_ENV==='development');
      let calls=0;
      globalThis.localStorage={getItem:key=>key==='metusk-admin-preview-v1'?JSON.stringify({products:[]}):null};
      globalThis.fetch=async()=>{calls++;return Response.json({source:'backend'});};
      const data=await commerceRequest('/api/admin/seller-finance');
      if(adminDemoMode){
        assert.equal(data.source,'demo');assert.equal(calls,0);
        assert.ok(data.sellers.every(seller=>seller.products.length>0));assert.ok(data.ledger.length>0);
        await assert.rejects(commerceRequest('/api/admin/sellers/DEMO-SELLER-1/hold',{reason:'test'}),/disabled/);
        assert.equal(calls,0);
      }else{assert.equal(data.source,'backend');assert.equal(calls,1);}
    `], { env: { ...process.env, NODE_ENV: mode }, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  }
});
