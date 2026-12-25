import test from "node:test";
import assert from "node:assert/strict";
import { defaultNotificationPreferences, restoreNotificationPreferences, orderNotificationEnabled } from "../lib/notification-settings.ts";

test("notification preferences preserve disabled switches and safely restore partial or invalid saved settings",()=>{
  const preferences=restoreNotificationPreferences(JSON.parse(JSON.stringify({orders:false,payments:true,refunds:false,badge:false})));
  assert.deepEqual(preferences,{orders:false,payments:true,refunds:false,badge:false});
  assert.deepEqual(restoreNotificationPreferences({orders:false,payments:"false",badge:0}),{...defaultNotificationPreferences,orders:false});
  for(const input of [null,[],false,"invalid"])assert.deepEqual(restoreNotificationPreferences(input),defaultNotificationPreferences);
  assert.equal(defaultNotificationPreferences.orders,true,"restoring preferences must not mutate defaults");
});
test("order notifications follow each status switch independently of the unread badge",()=>{
  const preferences={orders:false,payments:true,refunds:false,badge:false};
  assert.equal(orderNotificationEnabled("Pending",preferences),false);
  assert.equal(orderNotificationEnabled("Paid",preferences),true);
  assert.equal(orderNotificationEnabled("Refunded",preferences),false);
  assert.equal(orderNotificationEnabled("Refunded",{...preferences,refunds:true}),true);
});
