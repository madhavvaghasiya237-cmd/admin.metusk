import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,existsSync } from "node:fs";
import { resolve,dirname,extname } from "node:path";
import { createRequire } from "node:module";
import { averageOrderTrend,percentageChange,sparklineValues,productCreationTrend,customerTrend,returningCustomerTrend } from "../lib/dashboard-ui.ts";
import { getCrmLiveData } from "../lib/crm-live.ts";
import type { CustomerData } from "../lib/customers.ts";
import type { AnalyticsSnapshot } from "../lib/commerce-analytics.ts";
import { getRangedDemoAnalytics, resolveDashboardRange } from "../lib/dashboard-range.ts";
import { formatINR } from "../lib/format-inr.ts";
import { categoryDetails, restoreCategorySeo } from "../lib/catalog.ts";
import { createDemoCustomerData, getCustomerRows } from "../lib/customers.ts";

const now="2026-11-30T12:00:00.000Z";
const custom=resolveDashboardRange("month",new Date(now)), dashboardData=getRangedDemoAnalytics(custom,new Date(now));
const emptyDashboard=getRangedDemoAnalytics({from:"2024-01-01",to:"2024-01-31"},new Date(now));
const customers:CustomerData={source:"live",asOf:now,customers:[
  {id:"CUS-old",name:"Old",email:"old@example.test",country:"India",createdAt:"2026-10-01T00:00:00Z",lastLoginAt:now,lastSeenAt:now,referrerId:null},
  {id:"CUS-new",name:"New",email:"new@example.test",country:"India",createdAt:"2026-11-30T00:00:00Z",lastLoginAt:null,lastSeenAt:null,referrerId:"CUS-old"},
],orders:[],logins:[{id:"login1",customerId:"CUS-old",at:now},{id:"login2",customerId:"CUS-old",at:now}]};
const analytics:AnalyticsSnapshot={source:"database",asOf:now,start:"2026-11-01T00:00:00.000Z",summary:{capturedPaise:13000,refundedPaise:1000,netPaise:12000,paidOrders:1,pendingOrders:0,customers:2,newCustomers:1,activeCustomers:1,products:1},timeline:[{date:"2026-11-30",capturedPaise:13000,refundedPaise:1000,orders:1,customers:1}],topProducts:[{id:"p1",name:"Design",orders:1,revenuePaise:13000}],categorySales:[{category:"Hotfix",sales:1,revenuePaise:13000}],geography:[{country:"India",revenuePaise:13000}]};

test("restored sparklines stay finite for empty, zero, single and invalid series",()=>{
  for(const values of[[],[0],[0,0,0],[NaN,Infinity,0],[1,3,2]]){const result=sparklineValues(values);assert.ok(result.length>=2);assert.ok(result.every(Number.isFinite));}
  assert.equal(percentageChange(0,0),0);assert.equal(percentageChange(10,0),null);assert.equal(percentageChange(150,100),50);
});

test("summary mini charts use saved creation/login records without invented activity",()=>{
  const dates=["2026-11-29","2026-11-30"];
  assert.deepEqual(customerTrend(customers,dates,"total"),[1,2]);assert.deepEqual(customerTrend(customers,dates,"new"),[0,1]);assert.deepEqual(customerTrend(customers,dates,"referrals"),[0,1]);
  assert.deepEqual(returningCustomerTrend(customers,analytics),[1]);
  const products=[{id:"p",name:"Design",category:"Hotfix",price:10,status:"Published" as const,sales:0,color:"blue",createdAt:now}];
  assert.equal(productCreationTrend(products,new Date(now)).at(-1),1);assert.equal(productCreationTrend(products,new Date(now),"Draft").reduce((sum,n)=>sum+n,0),0);
});

test("CRM retains its original model/layout with actual INR revenue and unavailable deal/lead data",()=>{
  const crm=getCrmLiveData(analytics);assert.equal(crm.revenue[0].actual,130);assert.equal(crm.geographic.find(row=>row.region==="Asia Pacific")?.revenue,130);
  assert.equal(crm.pipeline.reduce((sum,row)=>sum+row.count,0),0);assert.equal(crm.actions.length,0);assert.equal(crm.leadVelocity.trend.length,0);assert.equal(crm.winRate.totalDeals,0);
  assert.equal(getCrmLiveData({...analytics,geography:[{country:"Unknown",revenuePaise:2000}]}).geographic.find(row=>row.region==="Other")?.revenue,20);
});

test("quarter/year order charts use weighted averages and bounded groups instead of hundreds of overflowing bars",()=>{
  const data={...analytics,timeline:[{date:"2026-11-29",capturedPaise:10000,refundedPaise:0,orders:1,customers:0},{date:"2026-11-30",capturedPaise:90000,refundedPaise:0,orders:3,customers:0}]};
  assert.deepEqual(averageOrderTrend(data,"month").map(point=>point.value),[100,300]);assert.equal(averageOrderTrend(data,"quarter")[0].value,250);assert.deepEqual(averageOrderTrend(data,"year"),[{date:"2026-11-01",value:250}]);assert.deepEqual(averageOrderTrend(null,"year"),[]);
});

const require=createRequire(import.meta.url),swc=require("next/dist/build/swc") as {transformSync:(source:string,options:unknown)=>{code:string}};
const cache=new Map<string,{exports:Record<string,unknown>}>();
function componentModule(path:string):Record<string,unknown>{
  const file=[path,`${path}.tsx`,`${path}.ts`,`${path}.json`].find(candidate=>existsSync(candidate));if(!file)throw new Error(`Missing component module ${path}`);
  if(extname(file)===".json")return JSON.parse(readFileSync(file,"utf8"));
  if(cache.has(file))return cache.get(file)!.exports;
  const module={exports:{} as Record<string,unknown>};cache.set(file,module);
  const {code}=swc.transformSync(readFileSync(file,"utf8"),{filename:file,jsc:{parser:{syntax:"typescript",tsx:file.endsWith(".tsx")},target:"es2022",transform:{react:{runtime:"automatic"}}},module:{type:"commonjs"}});
  const localRequire=(name:string):unknown=>{if(name==="server-only")throw new Error("Client layout must not import server-only code.");return name.startsWith(".")?componentModule(resolve(dirname(file),name)):require(name);};
  new Function("require","module","exports",code)(localRequire,module,module.exports);return module.exports;
}
const React=require("react") as typeof import("react"),{renderToStaticMarkup}=require("react-dom/server") as typeof import("react-dom/server");

test("login has no public registration and settings expose the administrator account form",()=>{
  const login=componentModule(resolve("app/auth/auth-form.tsx")).default;
  const loginHtml=renderToStaticMarkup(React.createElement(login as import("react").ComponentType));
  assert.ok(loginHtml.includes("Sign In"));
  assert.ok(!/Create account|Sign Up|sign-up-simple/.test(loginHtml));
  const settings=componentModule(resolve("app/account-settings.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(settings as import("react").ComponentType<{onBack:()=>void}>,{onBack:()=>{}}));
  for(const label of["Account details","Login details","Account access","Create account","Full name","Email address","Password","Confirm password","full administrator access","Cancel","Workspace accounts","Created on (IST)","Role","Refresh accounts"])assert.ok(html.includes(label),label);
  assert.ok(html.includes('class="product-form product-editor-form"'));assert.ok(html.includes('class="product-form-main"'));assert.ok(html.includes('class="product-form-side"'));
  assert.ok(html.includes('form="account-settings-form"'));assert.equal((html.match(/class="form-columns"/g)??[]).length,2);
  assert.match(html,/minlength="12"/i);assert.match(html,/maxlength="128"/i);
});

test("workspace account rows show stored roles, emails and India creation times",()=>{
  const {AccountTable}=componentModule(resolve("app/account-settings.tsx"));
  const accounts=[{id:"account-one",name:"Owner <Team>",email:"owner@example.test",role:"admin",createdAt:"2026-12-25T05:30:00.000Z"},{id:"account-two",name:"New member",email:"member@example.test",role:"pending",createdAt:"2026-12-24T04:00:00.000Z"}];
  const html=renderToStaticMarkup(React.createElement(AccountTable as import("react").ComponentType<{accounts:typeof accounts}>,{accounts}));
  for(const label of["Owner &lt;Team&gt;","owner@example.test","member@example.test","Administrator","Pending access","25 Dec 2026","11:00 am"])assert.ok(html.includes(label),label);
  assert.ok(html.includes('dateTime="2026-12-25T05:30:00.000Z"')||html.includes('datetime="2026-12-25T05:30:00.000Z"'));
  assert.ok(!html.includes("<Team>"));
});

test("sales dashboard markup retains all original widgets, grid classes and controls",()=>{
  const {SalesDashboardContent}=componentModule(resolve("app/live-analytics.tsx"));
  const props={name:"Admin",data:{...dashboardData,source:"database"},customers,categories:["Hotfix","Embroidery"],period:"month",custom,comparison:true,onPeriod:()=>{},onCustom:()=>{},onComparison:()=>{},onExport:()=>{},onReload:()=>{}};
  const html=renderToStaticMarkup(React.createElement(SalesDashboardContent as import("react").ComponentType<typeof props>,props));
  for(const label of["Hey, Admin","Conversion Rate","Acquisition Cost","Average Revenue","Expense Total","Revenue &amp; Orders","Top Selling Categories","Average Order Value","Customer Segmentation","Traffic Analysis","Top Performing Campaigns"])assert.ok(html.includes(label),label);
  for(const name of["metrics-grid","dashboard-grid","revenue-card","categories-card","average-card","segmentation-card","traffic-card","campaign-card"])assert.ok(html.includes(`class="${name}"`)||html.includes(` ${name}"`),name);
  assert.ok(html.includes('role="switch"'));assert.ok(html.includes('aria-label="Time range"'));assert.ok(!/NaN|Infinity/.test(html));assert.ok(!html.includes("Captured revenue</span>"));
});

test("empty live customer overview preserves all four original summaries and mini charts",()=>{
  const component=componentModule(resolve("app/customer-overview.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{data:{source:"live",asOf:now,customers:[],orders:[],logins:[]},period:"month",onExport:()=>{},onAddCustomer:()=>{}}));
  for(const label of["Total Customer","New Customer","Order Revenue","Referral"])assert.ok(html.includes(label));
  assert.equal((html.match(/class="customer-summary-sparkline"/g)??[]).length,4);assert.ok(!/NaN|Infinity/.test(html));
});

test("live customer details never borrow a demo customer's picture or profile",()=>{
  const component=componentModule(resolve("app/customer-details.tsx")).default;
  const data={...createDemoCustomerData(new Date(now)),source:"live" as const},customer=getCustomerRows(data)[0];
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{customer,data,tab:"overview",onTabChange:()=>{},onOrder:()=>{}}));
  assert.ok(html.includes(customer.name));assert.ok(html.includes('class="avatar"'));
  assert.ok(!html.includes('/team/'));assert.ok(!html.includes('customer-sample.pdf'));
});

test("an empty catalogue asks for a real category before allowing product creation",()=>{
  const component=componentModule(resolve("app/product-form.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{product:null,categories:[],ready:true,saving:false,error:"",onBack:()=>{},onSave:async()=>{}}));
  assert.ok(html.includes("Create a category in Products → All Categories before adding a design."));
  assert.match(html,/<button[^>]+type="submit"[^>]+disabled=""/);
});

test("demo sales cards show reconciled values/campaigns and a replayable smooth donut reveal",()=>{
  const {SalesDashboardContent}=componentModule(resolve("app/live-analytics.tsx"));
  const props={name:"Admin",data:dashboardData,customers:createDemoCustomerData(new Date(now)),categories:["Hotfix","Embroidery","Jacquard","Beads"],period:"month",custom,comparison:true,onPeriod:()=>{},onCustom:()=>{},onComparison:()=>{},onExport:()=>{},onReload:()=>{}};
  const html=renderToStaticMarkup(React.createElement(SalesDashboardContent as import("react").ComponentType<typeof props>,props));
  for(const label of[`${dashboardData.metrics.conversion!.toFixed(2)}%`,formatINR(dashboardData.summary.capturedPaise/100),"Festive Collection Search","Studio Pass Retargeting","% share","Total</text>"])assert.ok(html.includes(label),label);
  assert.ok(html.includes('class="category-reveal"'));assert.ok(html.includes('pathLength="1"'));assert.ok(html.includes('<mask'));assert.equal((html.match(/class="donut-slice"/g)??[]).length,4);
  assert.ok(!/NaN|Infinity/.test(html));assert.ok(!html.includes("No campaign data yet"));
  assert.ok(html.includes('aria-label="Pause Festive Collection Search"'));assert.ok(html.includes('aria-label="Start Discover Metusk"'));
  assert.ok(html.includes('<span>Pause</span>'));assert.ok(html.includes('<span>Start</span>'));
  const css=readFileSync(resolve("app/globals.css"),"utf8");
  assert.match(css,/\.category-reveal\s*\{\s*animation: category-reveal 1500ms ease both/);
  assert.match(css,/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.category-reveal \{ animation: none/);
});

test("sales charts retain controls across periods and comparison states without inventing live traffic",()=>{
  const {SalesDashboardContent}=componentModule(resolve("app/live-analytics.tsx"));
  for(const period of ["today","last-7","last-30","month","last-month","year","custom"] as const)for(const comparison of [false,true]){
    const props={name:"Admin",data:getRangedDemoAnalytics(resolveDashboardRange(period,new Date(now),custom),new Date(now)),customers:createDemoCustomerData(new Date(now)),categories:[],period,custom,comparison,onPeriod:()=>{},onCustom:()=>{},onComparison:()=>{},onExport:()=>{},onReload:()=>{}};
    const html=renderToStaticMarkup(React.createElement(SalesDashboardContent as import("react").ComponentType<typeof props>,props));
    for(const label of ["Revenue across the selected period","Daily average paid order value","New and returning customer activity","Daily demo website sessions"])assert.ok(html.includes(`aria-label="${label}"`));
    assert.ok(html.includes(`aria-checked="${comparison}"`));assert.ok(html.includes('aria-label="Time range"'));assert.ok(!/NaN|Infinity|undefined/.test(html));
    const empty=renderToStaticMarkup(React.createElement(SalesDashboardContent as import("react").ComponentType<Record<string,unknown>>,{...props,data:{...emptyDashboard,source:"database"},customers:null}));
    assert.ok(empty.includes("Website traffic not connected"));assert.ok(!empty.includes("Daily demo website sessions"));assert.ok(!/NaN|Infinity/.test(empty));
  }
});

test("category rings handle zero, tiny and single-category slices and retain category links",()=>{
  const {SalesDashboardContent}=componentModule(resolve("app/live-analytics.tsx"));
  for(const counts of [[0,0],[1,1000000],[3]]){
    const categorySales=counts.map((sales,index)=>({category:`Category ${index}`,sales,revenuePaise:sales*100}));
    const props={name:"Admin",data:{...dashboardData,categorySales},customers:null,categories:[],period:"month",custom,comparison:false,onPeriod:()=>{},onCustom:()=>{},onComparison:()=>{},onExport:()=>{},onCategory:()=>{},onReload:()=>{}};
    const html=renderToStaticMarkup(React.createElement(SalesDashboardContent as import("react").ComponentType<typeof props>,props));
    assert.equal((html.match(/class="donut-slice"/g)??[]).length,counts.filter(Boolean).length);
    assert.ok(!/NaN|Infinity/.test(html));
    if(counts.every(count=>!count))assert.ok(html.includes("No sales yet. Categories will appear after the first order."));
    else assert.ok(html.includes("Category 0</button>"));
  }
});

test("KPI cost direction changes color without changing the accessible arrow direction",()=>{
  const {Change}=componentModule(resolve("app/live-analytics.tsx"));
  for(const trendDirection of ["higher-is-better","lower-is-better"])for(const value of [-8.5,8.5]){
    const html=renderToStaticMarkup(React.createElement(Change as import("react").ComponentType<Record<string,unknown>>,{value,trendDirection}));
    assert.equal(html.includes("negative"),trendDirection==="lower-is-better"?value>0:value<0);
    assert.ok(html.includes(`aria-label="${value<0?"Decreased":"Increased"} by 8.5% compared to the previous period"`));
    assert.ok(html.includes(value<0?"lucide-arrow-down":"lucide-arrow-up"));
  }
});

test("empty dashboard hides KPI trends and loading renders skeletons in every card",()=>{
  const {SalesDashboardContent}=componentModule(resolve("app/live-analytics.tsx"));
  const props={name:"Admin",data:emptyDashboard,categories:[],period:"custom",custom:emptyDashboard.range,comparison:true,onPeriod:()=>{},onCustom:()=>{},onComparison:()=>{},onExport:()=>{},onReload:()=>{}};
  const html=renderToStaticMarkup(React.createElement(SalesDashboardContent as import("react").ComponentType<typeof props>,props));
  assert.ok(html.includes("No orders in this period yet"));assert.ok(html.includes("No sales yet. Categories will appear after the first order."));
  const metrics=html.slice(html.indexOf('class="metrics-grid"'),html.indexOf('class="dashboard-grid"'));
  assert.equal((metrics.match(/<h2>—<\/h2>/g)??[]).length,4);assert.ok(!metrics.includes('class="change'));
  const loading=renderToStaticMarkup(React.createElement(SalesDashboardContent as import("react").ComponentType<Record<string,unknown>>,{...props,data:null,loading:true}));
  assert.equal((loading.match(/dashboard-value-skeleton/g)??[]).length,4);
  assert.equal((loading.match(/aria-label="Loading dashboard card"/g)??[]).length,6);
  assert.ok(!loading.includes("No orders in this period yet"));
});

test("header language selector keeps only English after Hindi and Gujarati are removed",()=>{
  const LanguageSelector=componentModule(resolve("app/language-selector.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(LanguageSelector as import("react").ComponentType));
  assert.ok(html.includes('aria-label="Language"'));assert.ok(html.includes("EN"));assert.ok(html.includes("English"));
  assert.equal((html.match(/<option/g)??[]).length,1);assert.ok(!/GU|हिन्दी|ગુજરાતી/.test(html));
});

test("admin shell keeps its navigation and original sales dashboard instead of a payment-card replacement",()=>{
  const component=componentModule(resolve("app/admin-workspace.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{user:{name:"Owner",email:"owner@example.test"}}));
  for(const link of["#categories","#products","#orders","#customers","#customer-dashboard","#seller-kyc","#all-sellers","#licenses","#payment-transactions","#analytics","#settings","#settings/create-account"])assert.ok(html.includes(`href="${link}"`),link);
  assert.ok(html.indexOf('href="#categories"')<html.indexOf('href="#products"'));
  for(const label of["Hey, Owner","Revenue &amp; Orders","Top Selling Categories","Average Order Value","Customer Segmentation","Traffic Analysis","Top Performing Campaigns"])assert.ok(html.includes(label),label);
  assert.ok(html.includes("Seller Settings"));assert.ok(!html.includes("Edit Order"));assert.ok(!html.includes("New Order"));assert.ok(html.includes('aria-label="Language"'));assert.ok(!html.includes("flag-stripes"));assert.ok(!html.includes("NaN"));
});

test("bulk products downloads CSV with product fields, automatic codes and ZIP instructions",()=>{
  const component=componentModule(resolve("app/bulk-products.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{products:[],categories:["Hotfix"],onBack:()=>{},onImport:async()=>0}));
  assert.ok(html.includes("Download CSV template"));assert.ok(html.includes("Download Excel template"));assert.ok(html.includes("Choose Excel or CSV file"));assert.ok(html.includes("Upload file"));
  assert.ok(html.includes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));assert.ok(html.includes(".csv,text/csv"));
  for(const field of ["design_name", "sell_price", "margin_price", "short_description", "description", "keywords", "style_code", "lead_time", "parent_sku", "design_number", "sku", "zip_file", "thumbnail"]) assert.ok(html.includes(field), field);
  assert.ok(html.includes("only one" ) || html.includes("one image filename"));
});

test("category workspace keeps product counts and exposes the tree, settings and editor actions",()=>{
  const component=componentModule(resolve("app/categories.tsx")).default;
  const products=[{id:"one",name:"One",category:"Hotfix",status:"Published"},{id:"two",name:"Two",category:"Hotfix",status:"Draft"},{id:"three",name:"Three",category:"Beads",status:"Draft"}];
  const seo=restoreCategorySeo(undefined,["Hotfix","Beads","Embroidery"]);
  seo.Hotfix.details=categoryDetails({featured:true,description:"<h2>Design details</h2>",keywords:"floral"});
  seo.Beads.details=categoryDetails({parent:"Hotfix"});seo.Embroidery.details=categoryDetails({rank:10});
  const props={categories:["Hotfix","Beads","Embroidery"],products,seo,saving:false,onAdd:()=>{},onCancel:()=>{},onSave:async()=>{},onDelete:async()=>{},onRefresh:()=>{},onProducts:()=>{}};
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<typeof props>,props));
  assert.ok(html.includes("All Categories"));assert.ok(html.includes('aria-label="Search categories"'));assert.ok(html.includes("Add category"));
  assert.equal((html.match(/class="category-tree-item /g)??[]).length,3);
  assert.ok(html.includes("2 products"));assert.ok(html.includes("0 products"));assert.ok(html.includes("Level 2"));
  for(const text of["Category tree","Visibility","Active","Featured","Megamenu","Parent category","Rank","Category image","Meta keywords","URL slug","Save changes","View products","Delete category","Description formatting","Insert table","HTML"])assert.ok(html.includes(text),text);
  assert.equal((html.match(/role="switch"/g)??[]).length,3);
  assert.ok(html.includes('name="parent"'));assert.ok(html.includes('name="rank"'));assert.ok(html.includes('name="description"'));
  const parents=html.match(/<select name="parent"[\s\S]*?<\/select>/)?.[0]??"";
  assert.ok(!parents.includes('value="Hotfix"'));assert.ok(!parents.includes('value="Beads"'));
  assert.ok(html.includes("Move this category&#x27;s products"));
});

test("Add category opens a focused page with the reference fields and Save/Cancel controls",()=>{
  const component=componentModule(resolve("app/categories.tsx")).default;
  const props={creating:true,categories:["Hotfix"],products:[],seo:restoreCategorySeo(undefined,["Hotfix"]),saving:false,onAdd:()=>{},onCancel:()=>{},onSave:async()=>{},onDelete:async()=>{},onRefresh:()=>{},onProducts:()=>{}};
  const render=(saving:boolean)=>renderToStaticMarkup(React.createElement(component as import("react").ComponentType<typeof props>,{...props,saving}));
  const html=render(false);
  for(const text of["Add category","Category name","Category image","Slug","Link","Rank","Cancel","Save category"])assert.ok(html.includes(text),text);
  for(const field of["categoryName","seoSlug","link","rank"])assert.ok(html.includes(`name="${field}"`),field);
  assert.ok(html.includes('aria-label="Choose category image"'));
  assert.ok(!html.includes("Category tree"));assert.ok(!html.includes("Visibility"));assert.ok(!html.includes("Meta keywords"));
  const formId=html.match(/<form id="([^"]+)"/)?.[1];assert.ok(formId);assert.ok(html.includes(`type="submit" form="${formId}"`));
  const busy=render(true);assert.ok(busy.includes('aria-busy="true"'));assert.ok(busy.includes("Saving…"));
});

test("seller product pages show previews, current prices and sales without a dialog",()=>{
  const {SellerProductsContent}=componentModule(resolve("app/seller-products.tsx"));
  const data={source:"database",seller:{id:"seller-one",name:"Aarav Shah",storeName:"Aarav <Studio>",email:"aarav@example.test",kycStatus:"approved",demo:true},products:[{id:"product-one",name:"Floral design",category:"Hotfix",price:249.5,status:"Published",sales:3,description:"Gold floral motif",createdAt:now,imageUrl:null}]};
  const html=renderToStaticMarkup(React.createElement(SellerProductsContent as import("react").ComponentType<Record<string,unknown>>,{data,onBack:()=>{},onRefresh:()=>{}}));
  for(const label of["Seller products","Aarav &lt;Studio&gt;","aarav@example.test","KYC completed","Uploaded designs","Total sales","Designs with sales","Gold floral motif","Current price","₹249.5","Sold","Demo preview"])assert.ok(html.includes(label),label);
  assert.ok(html.includes('role="img"'));assert.ok(html.includes('#sellers/seller-one/overview'));assert.ok(!html.includes('<dialog'));assert.ok(!/NaN|undefined/.test(html));
  const empty=renderToStaticMarkup(React.createElement(SellerProductsContent as import("react").ComponentType<Record<string,unknown>>,{data:{...data,products:[]},onBack:()=>{},onRefresh:()=>{}}));
  assert.ok(empty.includes("No uploaded designs yet"));
});

test("notifications distinguish successful and failed actions with matching icons and announcements",()=>{
  const component=componentModule(resolve("app/toast.tsx")).default;
  for(const tone of ["success","error"] as const){
    const props={message:tone === "error" ? "Could not save the product." : "Product updated.",tone,onDismiss:()=>{}};
    const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<typeof props>,props));
    assert.ok(html.includes(`class="toast ${tone}"`));assert.ok(html.includes(`role="${tone === "error" ? "alert" : "status"}"`));
    assert.ok(html.includes(tone === "error" ? "lucide-circle-alert" : "lucide-check"));assert.ok(html.includes(props.message));
    assert.ok(html.includes('aria-atomic="true"'));assert.ok(html.includes('aria-label="Dismiss notification"'));
    assert.equal(html.includes("lucide-circle-alert"),tone === "error");
  }
});

test("product details use the filled editable product form with fixed commission and an automatic SKU",()=>{
  const component=componentModule(resolve("app/product-form.tsx")).default;
  const product={id:"MT-1001",name:"Floral <Design>",category:"Hotfix",price:799,status:"Published",sales:225,color:"blue",version:1,createdAt:now,updatedAt:now,details:{description:"Editable design description",sku:"MT-1001",fileFormats:"DST, EMB",software:"Wilcom",dimensions:"200 × 280 mm"}};
  const props={product,categories:["Hotfix","Embroidery"],ready:true,onBack:()=>{},onSave:async()=>{},saving:false,error:""};
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<typeof props>,props));
  for(const text of["Product Details","Floral &lt;Design&gt;","MT-1001","Editable design description","DST, EMB","Wilcom","200 × 280 mm","Save changes"])assert.ok(html.includes(text),text);
  assert.ok(html.includes('name="price"'));assert.ok(html.includes('value="799"'));assert.ok(html.includes('value="20%"'));assert.ok(html.includes('aria-label="Fixed commission"'));
  assert.ok(html.includes('name="sku"'));assert.ok(html.includes('aria-readonly="true"'));assert.ok(html.includes('<h2>SEO</h2>'));assert.ok(!html.includes("Search engine optimization"));
  assert.ok(html.includes('role="switch"'));assert.ok(html.includes('aria-checked="true"'));assert.ok(!html.includes("<dialog"));
  const draft=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{...props,product:{...product,status:"Draft"},saving:true}));
  assert.ok(draft.includes('aria-checked="false"'));assert.ok(draft.includes('disabled=""'));assert.ok(draft.includes(">Draft</span>"));
  const saveButton=draft.match(/<button[^>]*form="product-editor-form"[\s\S]*?<\/button>/)![0];
  assert.ok(saveButton.includes('aria-busy="true"'));assert.ok(saveButton.includes('disabled=""'));assert.match(saveButton, /<svg[^>]*class="[^"]*product-save-spinner/);assert.ok(saveButton.includes("Updating product…"));
});

test("product editor uses the admin theme with digital design fields, files and INR-only pricing",()=>{
  const component=componentModule(resolve("app/product-form.tsx")).default;
  const props={product:null,categories:["Hotfix","Embroidery"],ready:true,saving:false,error:"",onBack:()=>{},onSave:async()=>{}};
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<typeof props>,props));
  for(const label of["Add Product","Media","Design information","Design specifications","Import Design File","SEO","Selling price","Indian rupees (INR)","Publishing","Design category"])assert.ok(html.includes(label),label);
  for(const field of["name","description","sku","fileFormats","software","dimensions","price","category","status"])assert.ok(html.includes(`name="${field}"`),field);
  assert.ok(html.includes('form="product-editor-form"'));assert.ok(html.includes('aria-label="Choose product ZIP file"'));assert.ok(html.includes('aria-label="Choose product preview images"'));
  assert.ok(!html.includes("first TIFF page"));assert.ok(html.includes(".webp,.bmp,.svg,.tif,.tiff"));assert.ok(!html.includes(".gif"));assert.ok(!html.includes(".ico"));assert.ok(!html.includes("accept=\"image/*\""));
  assert.ok(html.includes('role="switch"'));assert.ok(html.includes('aria-checked="false"'));assert.ok(!html.includes("<dialog"));assert.ok(!/USD|Selling Price \(USD\)/.test(html));
});

test("seller profile has identity, masked bank details, financial records and seller-only sections",()=>{
  const {SellerDetailsContent}=componentModule(resolve("app/seller-details.tsx"));
  const seller={id:"seller-one",name:"Aarav Shah",store_name:"Aarav Studio",email:"aarav@example.test",products:[],kyc_status:"approved",provider_status:"not_connected",ready:false,grossPaise:0,availablePaise:0,unconfiguredSales:1,hold_reason:"",financial_hold:0,updated_at:now,account_id:null,gateway_key:"PRIVATE_GATEWAY"};
  const data={source:"database",seller,policy:null,nextCycle:null,operational:false,gatewayMode:"unconfigured",ledger:[],payouts:[],orders:[],activity:[]};
  const products={source:"database",seller:{id:seller.id,name:seller.name,email:seller.email,storeName:seller.store_name,kycStatus:"approved",demo:true},products:[]};
  const kyc={id:"kyc-one",version:2,status:"approved",submittedAt:now,reviewedAt:now,folderStatus:"synced",reviewNote:"Demo review",documents:[],history:[],details:{legalName:seller.name,phone:"+910000000001",businessType:"individual",address:"Demo address",city:"Surat",state:"Gujarat",postalCode:"395001",maskedPan:"••••••1234X",bankName:"Demo Bank",accountHolder:seller.name,maskedAccountNumber:"••••0001",ifsc:"DEMO0000001",consentAt:now,consentVersion:"seller-kyc-v1",pan:"PRIVATE_PAN",accountNumber:"PRIVATE_BANK"}};
  const render=(tab:string)=>renderToStaticMarkup(React.createElement(SellerDetailsContent as import("react").ComponentType<Record<string,unknown>>,{data,products,kyc,tab,onBack:()=>{},onRefresh:()=>{},onTabChange:()=>{}}));
  const html=render("overview");
  for(const label of["Seller details","Contact information","Business information","Identity &amp; KYC","Bank &amp; settlements","Demo review","••••0001","Commission review required"])assert.ok(html.includes(label),label);
  assert.equal((html.match(/role="tab"/g)??[]).length,7);assert.ok(!html.includes("PRIVATE_"));assert.ok(!html.includes("<dialog"));
  for(const [tab,label] of[["orders","No orders for this seller"],["earnings","No confirmed seller earnings"],["payouts","No payout allocations"],["documents","No identity or bank proofs"],["activity","No seller activity recorded"]])assert.ok(render(tab).includes(label),tab);
});

test("customer overview contains only that customer's purchases and removes CRM panels and tabs",()=>{
  const component=componentModule(resolve("app/customer-details.tsx")).default;
  const data=createDemoCustomerData(new Date(now)),customer=getCustomerRows(data)[0];
  assert.ok(customer.orders.length>0);
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{customer,data,tab:"overview",onTabChange:()=>{},onOrder:()=>{}}));
  assert.ok(html.includes("Purchase History"));assert.ok(html.includes("Customer information"));
  for(const order of customer.orders)assert.ok(html.includes(order.id),order.id);
  for(const order of data.orders.filter(order=>order.customerId!==customer.id))assert.ok(!html.includes(order.id),order.id);
  for(const label of[">Activity</button>",">Deals</button>","Engagement Score","Total Spending","Add Note","Business Information","Sales owner"])assert.ok(!html.includes(label),label);
  assert.equal((html.match(/role="tab"/g)??[]).length,2);
});

test("SEO fields render stored values, accessible hints and a text-only search preview",()=>{
  const component=componentModule(resolve("app/seo-fields.tsx")).default;
  const seo={title:'Wedding <script>alert(1)</script>',description:"Floral wedding invitations",slug:"wedding-design",imageAlt:"Blue floral invitation"};
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{name:"Wedding",seo,kind:"products"}));
  for(const field of["seoTitle","seoDescription","seoSlug","seoImageAlt"])assert.ok(html.includes(`name="${field}"`));
  assert.ok(html.includes('aria-label="Google search result preview"'));assert.ok(html.includes("your-store.com"));assert.ok(html.includes("products › wedding-design"));
  assert.ok(html.includes("Wedding &lt;script&gt;alert(1)&lt;/script&gt;"));assert.ok(!html.includes("<script>"));assert.ok(html.includes('aria-describedby='));
});

test("CRM keeps its Configure drawer and original two-column loading geometry",()=>{
  const component=componentModule(resolve("app/customer-dashboard.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(component as import("react").ComponentType<Record<string,unknown>>,{data:customers,filters:{timeHorizon:"month",teamSelection:"all",pipelineStages:{prospecting:true,qualified:true,negotiation:true,closedWon:true},applyProbabilityWeighting:false,highlightStalledDeals:false,currency:"INR"},onConfigure:()=>{},onReport:()=>{}}));
  assert.ok(html.includes("CRM Dashboard"));assert.ok(html.includes("Configure"));assert.ok(html.includes('class="ncrm-layout"'));assert.ok(html.includes('class="ncrm-main"'));assert.ok(html.includes('class="ncrm-side"'));
});

test("payment, licence and KYC pages keep their existing headings, actions and summary patterns",()=>{
  const payment=componentModule(resolve("app/payments.tsx")).default;
  for(const [view,heading] of[["payments","Payments"],["payment-transactions","Transactions"],["payment-refunds","Refunds"],["payment-invoices","Invoices"]]){
    const html=renderToStaticMarkup(React.createElement(payment as import("react").ComponentType<Record<string,unknown>>,{view,service:null,merchant:"Metusk",onNavigate:()=>{},onViewOrder:()=>{},onViewCustomer:()=>{},onExport:()=>{},onToast:()=>{}}));
    assert.ok(html.includes(`<h1>${heading}</h1>`));assert.ok(html.includes("Refresh"));assert.ok(html.includes("Export data"));
  }
  const licence=componentModule(resolve("app/licenses.tsx")).default;
  const props={data:{source:"live",asOf:now,customers:[],orders:[],logins:[]},store:{source:"live",defaultPackageId:"standard",packages:[{id:"standard",name:"Standard",validityDays:30,active:true}],keys:[]},onChange:()=>{},onNavigate:()=>{},onCustomer:()=>{},onOrder:()=>{},onExport:()=>{},onToast:()=>{}};
  for(const [view,heading] of[["licenses","Licence Keys"],["license-packages","Licence Packages"]]){
    const html=renderToStaticMarkup(React.createElement(licence as import("react").ComponentType<Record<string,unknown>>,{...props,view}));assert.ok(html.includes(`<h1>${heading}</h1>`));assert.ok(!/NaN|Infinity/.test(html));
  }
  const kyc=componentModule(resolve("app/seller-kyc-admin.tsx")).default;
  const html=renderToStaticMarkup(React.createElement(kyc as import("react").ComponentType<Record<string,unknown>>,{onToast:()=>{}}));assert.ok(html.includes("Seller KYC"));assert.ok(html.includes("kyc-review-summary"));assert.ok(html.includes("payment-stat-icon amber"));assert.ok(html.includes("payment-stat-icon green"));
});
