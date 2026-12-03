import { CommerceError } from "./commerce.ts";
import { query } from "./commerce-db.ts";
import type { CommerceStore } from "./commerce-store.ts";

export type AnalyticsSnapshot = {source:"database";asOf:string;start:string;summary:{capturedPaise:number;refundedPaise:number;netPaise:number;paidOrders:number;pendingOrders:number;customers:number;newCustomers:number;activeCustomers:number;products:number};timeline:{date:string;capturedPaise:number;refundedPaise:number;orders:number;customers:number}[];topProducts:{id:string;name:string;orders:number;revenuePaise:number}[];categorySales?:{category:string;sales:number;revenuePaise:number}[];geography?:{country:string;revenuePaise:number}[]};
export async function commerceAnalytics(store:CommerceStore,period="month",now=new Date()):Promise<AnalyticsSnapshot>{
  if(!["week","month","quarter","year"].includes(period))throw new CommerceError("Choose week, month, quarter or year.");
  const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
  if(period==="week")start.setUTCDate(now.getUTCDate()-((now.getUTCDay()+6)%7));
  if(period==="quarter")start.setUTCMonth(Math.floor(now.getUTCMonth()/3)*3);
  if(period==="year")start.setUTCMonth(0);
  return store.db.run(async c=>{
    const captures=await query<{product_id:string;product_name:string;amount_paise:number;paid_at:string;category:string;country:string}>(c,"SELECT o.product_id,o.product_name,o.amount_paise,p.paid_at,c.category,u.country FROM metusk_order o JOIN metusk_payment p ON p.order_id=o.id JOIN metusk_catalog_product c ON c.id=o.product_id JOIN metusk_customer u ON u.id=o.customer_id WHERE p.paid_at>=$1 AND p.paid_at<=$2",[start.toISOString(),now.toISOString()]);
    const refunds=await query<{amount_paise:number;created_at:string}>(c,"SELECT amount_paise,created_at FROM metusk_refund WHERE created_at>=$1 AND created_at<=$2",[start.toISOString(),now.toISOString()]);
    const customers=await query<{created_at:string;last_seen_at:string|null}>(c,"SELECT created_at,last_seen_at FROM metusk_customer");
    const [orders]=await query<{total:number}>(c,"SELECT COUNT(*) AS total FROM metusk_order WHERE status='Pending'");const [products]=await query<{total:number}>(c,"SELECT COUNT(*) AS total FROM metusk_catalog_product");
    const timeline:AnalyticsSnapshot["timeline"]=[];
    for(const cursor=new Date(start);+cursor<=+now;cursor.setUTCDate(cursor.getUTCDate()+1)){
      const date=cursor.toISOString().slice(0,10),paid=captures.filter(p=>p.paid_at.startsWith(date));timeline.push({date,capturedPaise:paid.reduce((n,p)=>n+p.amount_paise,0),refundedPaise:refunds.filter(r=>r.created_at.startsWith(date)).reduce((n,r)=>n+r.amount_paise,0),orders:paid.length,customers:customers.filter(p=>p.created_at.startsWith(date)).length});
    }
    const top=new Map<string,AnalyticsSnapshot["topProducts"][number]>();for(const p of captures){const item=top.get(p.product_id)??{id:p.product_id,name:p.product_name,orders:0,revenuePaise:0};item.orders++;item.revenuePaise+=p.amount_paise;top.set(p.product_id,item);}
    const capturedPaise=captures.reduce((n,p)=>n+p.amount_paise,0),refundedPaise=refunds.reduce((n,r)=>n+r.amount_paise,0);
    const categorySales=new Map<string,{category:string;sales:number;revenuePaise:number}>(),geography=new Map<string,number>();
    for(const p of captures){const category=categorySales.get(p.category)??{category:p.category,sales:0,revenuePaise:0};category.sales++;category.revenuePaise+=p.amount_paise;categorySales.set(p.category,category);geography.set(p.country,(geography.get(p.country)??0)+p.amount_paise);}
    return {source:"database",asOf:now.toISOString(),start:start.toISOString(),summary:{capturedPaise,refundedPaise,netPaise:capturedPaise-refundedPaise,paidOrders:captures.length,pendingOrders:Number(orders.total),customers:customers.length,newCustomers:customers.filter(p=>Date.parse(p.created_at)>=+start&&Date.parse(p.created_at)<=+now).length,activeCustomers:customers.filter(p=>p.last_seen_at&&Date.parse(p.last_seen_at)>=+now-300000&&Date.parse(p.last_seen_at)<=+now).length,products:Number(products.total)},timeline,topProducts:[...top.values()].sort((a,b)=>b.revenuePaise-a.revenuePaise||a.id.localeCompare(b.id)).slice(0,10),categorySales:[...categorySales.values()].sort((a,b)=>b.sales-a.sales),geography:[...geography].map(([country,revenuePaise])=>({country,revenuePaise}))};
  });
}
