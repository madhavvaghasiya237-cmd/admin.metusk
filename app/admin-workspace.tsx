"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  ContactRound,
  WalletCards,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ExternalLink,
  Eye,
  Globe,
  Info,
  LayoutDashboard,
  Monitor,
  Moon,
  Package,
  Pencil,
  Plus,
  Search,
  Settings2,
  ShoppingBag,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  UserRound,
  UsersRound,
  Upload,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { filterProducts, money, productPageSize, toCsv, updateProductSelection } from "../lib/data";
import type { Order, Period, Product } from "../lib/data";
import Modal from "./modal";
import Toast from "./toast";
import { defaultNotificationPreferences, notificationOptions, restoreNotificationPreferences, orderNotificationEnabled } from "../lib/notification-settings";
import type { NotificationPreferences } from "../lib/notification-settings";
import CustomerDetails from "./customer-details";
import PaymentWorkspace from "./payments";
import type { PaymentView } from "./payments";
import { createApiPaymentService, createDemoPaymentService } from "../lib/payment-service";
import { adminDemoMode, adminPreviewKey, restoreAdminDemo, saveDemoCatalog } from "../lib/admin-demo";
import { applyDemoPaymentEvent } from "../lib/payments";
import type { PaymentEvent } from "../lib/payments";
import { ensureDemoOrderLicenses } from "../lib/licenses";
import { commerceRequest, isCommerceSnapshot, isLiveCustomerData } from "../lib/commerce-client";
import LiveAnalytics from "./live-analytics";
import LanguageSelector from "./language-selector";
import CommerceOrder from "./commerce-order";
import ProductAssets from "./product-assets";
import ProductImage from "./product-image";
import ProductStatus from "./product-status";
import ProductForm from "./product-form";
import { saveProductFiles, validateProductFiles } from "../lib/product-files";
import type { ProductFiles } from "../lib/product-files";
import { seoFromForm } from "./seo-fields";
import LicenseWorkspace from "./licenses";
import type { LicenseView } from "./licenses";
import type { LicenseStore } from "../lib/licenses";
import CustomerOverview, { SummarySparkline } from "./customer-overview";
import CustomerDashboard, { CustomerConfiguration } from "./customer-dashboard";
import { defaultCrmFilters } from "../lib/crm";
import type { CrmFilters } from "../lib/crm";
import { productCreationTrend } from "../lib/dashboard-ui";
import { createDemoCustomer, filterCustomers, getCustomerRows, isCreatedCustomer, isCustomerOnline } from "../lib/customers";
import type { CustomerData } from "../lib/customers";
import { parseCustomerLocation } from "../lib/customer-profile";
import type { CustomerTab } from "../lib/customer-profile";
import { authClient } from "../lib/auth-client";
import AccountSettings from "./account-settings";
import SellerKycAdmin from "./seller-kyc-admin";
import SellerSettings from "./seller-settings";
import SellerProducts from "./seller-products";
import SellerDetails from "./seller-details";
import { parseSellerProductsLocation, parseSellerDetailsLocation } from "../lib/seller-products";
import type { SellerTab } from "../lib/seller-products";
import BulkProducts from "./bulk-products";
import UnfinishedCheckouts from "./unfinished-checkouts";
import { parseCheckoutLocation } from "../lib/checkout-location";
import Categories from "./categories";
import type { ProductImportRow } from "../lib/product-import";
import { catalogInput, isCatalogSnapshot, parseProductDetailsLocation } from "../lib/catalog";
import type { CatalogProduct, CategorySeo } from "../lib/catalog";

type View =
  | "dashboard"
  | "products"
  | "categories"
  | "categories/new"
  | "product-details"
  | "new-product"
  | "bulk-products"
  | "orders"
  | "unfinished-checkouts"
  | "wishlist"
  | "customer-dashboard"
  | "customers"
  | "customer-details"
  | "seller-kyc"
  | "all-sellers"
  | "seller-products"
  | "seller-details"
  | "seller-settings"
  | "seller-earnings"
  | "seller-payouts"
  | PaymentView
  | LicenseView
  | "analytics"
  | "settings"
  | "settings/create-account";
const viewNames: Record<View, string> = {
  dashboard: "Dashboard",
  products: "Product List",
  categories: "All Categories",
  "categories/new": "Add category",
  "product-details": "Product Details",
  "new-product": "New Product",
  "bulk-products": "Bulk Products",
  orders: "Order List",
  "unfinished-checkouts": "Unfinished Checkouts",
  wishlist: "Wishlist",
  "customer-dashboard": "CRM Dashboard",
  customers: "Customers List",
  "customer-details": "Customer Details",
  "seller-kyc": "Seller KYC",
  "all-sellers": "All Sellers",
  "seller-products": "Seller Products",
  "seller-details": "Seller Details",
  "seller-settings": "Seller Settings",
  "seller-earnings": "Seller Earnings",
  "seller-payouts": "Seller Payouts",
  payments: "Payment Dashboard",
  "payment-transactions": "Transactions",
  "payment-refunds": "Refunds",
  "payment-invoices": "Invoices",
  licenses: "Licence Keys",
  "license-packages": "Licence Packages",
  analytics: "Analytics",
  settings: "Settings",
  "settings/create-account": "Create account",
};
const validViews = Object.keys(viewNames);
const customerFilters = ["All", "Online", "Signed in today", "Never signed in", "Paying customers"];

function IconButton({
  icon: Icon,
  label,
  onClick,
  children,
  className = "",
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon size={20} strokeWidth={1.65} />
      {children}
    </button>
  );
}
function Pattern({
  color = "blue",
  small = false,
}: {
  color?: string;
  small?: boolean;
}) {
  return (
    <span
      className={`pattern ${color} ${small ? "small-pattern" : ""}`}
      aria-hidden="true"
    >
      <span>✥</span>
    </span>
  );
}
export default function MetuskAdmin({ user }: { user: { name: string; email: string } }) {
  const { data: session, isPending: sessionPending, error: sessionError } = authClient.useSession();
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    if (!sessionPending && !sessionError) {
      if (!session) window.location.replace("/auth/sign-in-simple/");
      else if (session.user.role !== "admin") window.location.replace("/auth/access-pending/");
      else if (session.user.email !== user.email) window.location.reload();
    }
  }, [session, sessionPending, sessionError, user.email]);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { error } = await authClient.signOut();
      if (error) throw error;
      window.location.replace("/auth/sign-in-simple/");
    } catch {
      setToast("Could not sign out. Check your connection and try again.", "error");
      setSigningOut(false);
    }
  }

  const [view, setView] = useState<View>("dashboard");
  const inSettings = view === "settings" || view === "settings/create-account";
  const activeNavView = view === "categories/new" ? "categories" : view === "customer-details" ? "customers" : view === "bulk-products" || view === "product-details" ? "products" : view === "seller-products" || view === "seller-details" ? "all-sellers" : view;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [groups, setGroups] = useState(["Products", "Orders"]);
  const [period, setPeriod] = useState<Period>("month");
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [catalogSellers, setCatalogSellers] = useState<import("../lib/catalog").CatalogSeller[]>([]);
  const [sellerLoadError, setSellerLoadError] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [categorySeo, setCategorySeo] = useState<CategorySeo>({});
  const catalogState = useRef({ products, categories, categorySeo });
  catalogState.current = { products, categories, categorySeo };
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [catalogReload, setCatalogReload] = useState(0);
  const [catalogRefreshAnimation, setCatalogRefreshAnimation] = useState(0);
  const previousView = useRef<View>(view);
  const previewUnsaved = useRef(false);
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [productFormError, setProductFormError] = useState("");
  const [productSaving, setProductSaving] = useState(false);
  const [productFormVersion, setProductFormVersion] = useState(0);
  const [productStatusError, setProductStatusError] = useState("");
  const [productId, setProductId] = useState("");
  const [checkoutId, setCheckoutId] = useState<string | null>(null);
  const catalogReady = !catalogLoading && !catalogError;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState("All");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("newest");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  useEffect(() => { setSelectedProductIds([]); }, [view, query, category, status, sort, page, catalogRefreshAnimation]);
  const [ready, setReady] = useState(false);
  const [toast, setNotification] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  function setToast(message: string, tone: "success" | "error" = "success") {
    setNotification(message ? { message, tone } : null);
  }
  const [popup, setPopup] = useState<
    "notifications" | "theme" | "profile" | null
  >(null);
  const [readNotifications, setReadNotifications] = useState(false);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>({ ...defaultNotificationPreferences });
  const notificationStorageKey = `metusk-admin-notifications-v1:${user.email}`;
  useEffect(() => {
    try { setNotificationPreferences(restoreNotificationPreferences(JSON.parse(localStorage.getItem(notificationStorageKey) ?? "null"))); }
    catch { setToast("Notification preferences could not be loaded. Default preferences are active.", "error"); }
  }, [notificationStorageKey]);
  function toggleNotification(key: keyof NotificationPreferences) {
    const next = { ...notificationPreferences, [key]: !notificationPreferences[key] };
    try {
      localStorage.setItem(notificationStorageKey, JSON.stringify(next));
      setNotificationPreferences(next);
      setToast("Notification preferences saved in this browser.");
    } catch { setToast("Notification preferences could not be saved. Your settings have not changed.", "error"); }
  }
  const [theme, setTheme] = useState("light");
  const [profile, setProfile] = useState({
    name: user.name,
    email: user.email,
    workspace: "Metusk Admin",
  });
  const [modal, setModal] = useState<"help" | "customer-config" | "new-customer" | "new-order" | null>(null);
  const [customerData, setCustomerData] = useState<CustomerData | null>(null);
  const [commerceError, setCommerceError] = useState("");
  const [commerceReload, setCommerceReload] = useState(0);
  const [csrfToken, setCsrfToken] = useState("");
  const [gatewayMode, setGatewayMode] = useState("unconfigured");
  const [customerSaving, setCustomerSaving] = useState(false);
  const [licenseStore, setLicenseStore] = useState<LicenseStore | null>(null);
  const [paymentEvents, setPaymentEvents] = useState<PaymentEvent[]>([]);
  const [demoAsOf, setDemoAsOf] = useState("");
  const [customerFormError, setCustomerFormError] = useState("");
  const [crmFilters, setCrmFilters] = useState<CrmFilters>({ ...defaultCrmFilters, currency: adminDemoMode ? defaultCrmFilters.currency : "INR" });
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [customerId, setCustomerId] = useState("CUS-1001");
  const [customerTab, setCustomerTab] = useState<CustomerTab>("overview");
  const [sellerId, setSellerId] = useState("");
  const [sellerTab, setSellerTab] = useState<SellerTab>("overview");
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!["new-product", "product-details", "bulk-products"].includes(view)) return;
    let active = true;
    commerceRequest<{ sellers: { id: string; name: string; store_name: string }[] }>("/api/admin/seller-finance").then(data => {
      if (!Array.isArray(data.sellers) || !data.sellers.every(seller => typeof seller.id === "string" && /^[\w-]{1,100}$/.test(seller.id) && typeof seller.name === "string" && typeof seller.store_name === "string")) throw new Error("Invalid seller account response.");
      if (active) { setCatalogSellers(data.sellers.map(seller => ({ id: seller.id, name: seller.name, storeName: seller.store_name }))); setSellerLoadError(""); }
    }).catch(cause => { if (active) setSellerLoadError(cause instanceof Error ? cause.message : "Seller accounts could not be loaded."); });
    return () => { active = false; };
  }, [view]);

  useEffect(() => {
    if (adminDemoMode) return;
    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogError("");
    fetch("/api/admin/products", { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const data: unknown = await response.json();
      if (!response.ok) throw new Error(data && typeof data === "object" && "error" in data ? String(data.error) : "Could not load the catalogue.");
      if (!isCatalogSnapshot(data)) throw new Error("The server returned invalid catalogue data.");
      setProducts(data.products);
      setCategories(data.categories);
      setCategorySeo(data.categorySeo);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setCatalogError(error instanceof Error ? error.message : "Could not load the catalogue.");
    }).finally(() => { if (!controller.signal.aborted) setCatalogLoading(false); });
    return () => controller.abort();
  }, [catalogReload]);

  function refreshCatalog() {
    if (catalogSaving || catalogLoading) return;
    setCatalogRefreshAnimation(value => value + 1);
    if (!adminDemoMode) { setCatalogReload(value => value + 1); return; }
    if (previewUnsaved.current) { setToast("Preview changes have not been saved. Keep this tab open and free some browser storage before refreshing.", "error"); return; }
    try {
      const saved = localStorage.getItem(adminPreviewKey);
      const data = restoreAdminDemo(saved ? JSON.parse(saved) : {});
      setProducts(data.products); setCategories(data.categories); setCategorySeo(data.categorySeo); setCatalogError("");
    } catch { setCatalogError("Saved preview could not be refreshed. Browser data has been preserved."); }
  }
  useEffect(() => {
    if (previousView.current === "product-details" && view === "products") refreshCatalog();
    previousView.current = view;
  }, [view]);

  async function saveCatalog(path: string, method: string, body: unknown) {
    if (catalogSaving || !catalogReady) throw new Error("Wait for the catalogue to load before saving.");
    setCatalogSaving(true);
    try {
      if (adminDemoMode) {
        const current = catalogState.current;
        const data = saveDemoCatalog(current.products, current.categories, path, body, new Date(), current.categorySeo, catalogSellers);
        catalogState.current = data;
        setProducts(data.products); setCategories(data.categories); setCategorySeo(data.categorySeo); return data;
      }
      const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data: unknown = await response.json();
      if (!response.ok) throw new Error(data && typeof data === "object" && "error" in data ? String(data.error) : "Could not save the catalogue.");
      if (!isCatalogSnapshot(data)) throw new Error("The server returned invalid catalogue data. Refresh before trying again.");
      catalogState.current = data;
      setProducts(data.products);
      setCategories(data.categories);
      setCategorySeo(data.categorySeo);
      return data;
    } finally { setCatalogSaving(false); }
  }

  function openSearch() {
    setSearchOpen(true);
    setPopup(null);
    searchInputRef.current?.focus();
  }

  function closeSearch() {
    setSearchOpen(false);
    setSearch("");
  }

  function navigate(next: View, hash = `#${next}`) {
    setCheckoutId(next === "unfinished-checkouts" ? parseCheckoutLocation(hash) : null);
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
    window.scrollTo({ top: 0, behavior: "instant" });
    setView(next);
    setQuery("");
    setCategory("All");
    setStatus("All");
    setSort("newest");
    setPage(1);
    setMobileNav(false);
    setPopup(null);
    setModal(null);
    if (searchRef.current?.contains(document.activeElement)) searchTriggerRef.current?.focus();
    closeSearch();
    setProductFormError("");
    setProductStatusError("");
  }
  useEffect(() => {
    const sync = () => {
      const location = parseCustomerLocation(window.location.hash);
      const productSeller = parseSellerProductsLocation(window.location.hash);
      const sellerLocation = parseSellerDetailsLocation(window.location.hash);
      const productLocation = parseProductDetailsLocation(window.location.hash);
      const checkoutLocation = parseCheckoutLocation(window.location.hash);
      setCheckoutId(checkoutLocation);
      const v = checkoutLocation ? "unfinished-checkouts" : productLocation ? "product-details" : productSeller ? "seller-products" : sellerLocation ? "seller-details" : location ? "customer-details" : window.location.hash.slice(1);
      if (productLocation) setProductId(productLocation);
      if (location) { setCustomerId(location.id); setCustomerTab(location.tab); }
      if (productSeller) { setSellerId(productSeller); window.scrollTo({ top: 0, behavior: "instant" }); }
      if (sellerLocation) { setSellerId(sellerLocation.id); setSellerTab(sellerLocation.tab); window.scrollTo({ top: 0, behavior: "instant" }); }
      if (validViews.includes(v)) {
        setView(v as View);
        if (v === "products" || v === "product-details" || v === "categories" || v === "categories/new") setGroups((current) => current.includes("Products") ? current : [...current, "Products"]);
        if (v === "customer-dashboard" || v === "customers" || v === "customer-details") setGroups((current) => current.includes("Customers") ? current : [...current, "Customers"]);
        if (v === "all-sellers" || v.startsWith("seller-")) setGroups((current) => current.includes("Sellers") ? current : [...current, "Sellers"]);
        if (v === "payments" || v.startsWith("payment-")) setGroups((current) => current.includes("Payments") ? current : [...current, "Payments"]);
        if (v === "licenses" || v === "license-packages") setGroups((current) => current.includes("Licence Keys") ? current : [...current, "Licence Keys"]);
        setQuery("");
        setCategory("All");
        setStatus("All");
        setPage(1);
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    try {
      const stored = localStorage.getItem(adminPreviewKey);
      const preferences = stored ?? localStorage.getItem("metusk-admin-preview-v1");
      if (adminDemoMode) {
        const demo = restoreAdminDemo(stored ? JSON.parse(stored) : {});
        setProducts(demo.products); setCategories(demo.categories); setCategorySeo(demo.categorySeo); setCustomerData(demo.customers);
        setPaymentEvents(demo.events); setLicenseStore(demo.licenses); setDemoAsOf(demo.seededAt);
        setGatewayMode("demo"); setCatalogLoading(false);
      }
      if (preferences) {
        const data = JSON.parse(preferences);
        if (["light", "dark", "system"].includes(data.theme))
          setTheme(data.theme);
        if (
          data.profile &&
          ["name", "email", "workspace"].every(
            (k) =>
              typeof data.profile[k] === "string" &&
              data.profile[k].trim().length > 0,
          )
        )
          setProfile(data.profile);
      }
    } catch {
      setCatalogLoading(false); setCatalogError("Saved preview could not be loaded. Browser data has been preserved.");
      setToast("Saved preview could not be loaded. Browser data has been preserved.", "error");
    }
    setReady(true);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      const legacy = JSON.parse(localStorage.getItem(adminPreviewKey) || "{}");
      const demo = adminDemoMode && demoAsOf && customerData?.source === "demo" && licenseStore?.source === "demo" ? { products, categories, categorySeo, demoAsOf, createdCustomers: customerData.customers.filter(isCreatedCustomer), paymentEvents, licenseStore } : {};
      localStorage.setItem(adminPreviewKey, JSON.stringify({ ...legacy, ...demo, profile, theme }));
      previewUnsaved.current = false;
    } catch { previewUnsaved.current = true; setToast("Preview changes could not be saved on this device. Keep this tab open to avoid losing unsaved changes.", "error"); }
  }, [profile, theme, ready, demoAsOf, products, categories, categorySeo, customerData, paymentEvents, licenseStore]);
  useEffect(() => {
    if (adminDemoMode) return;
    let active = true;
    async function load() {
      try {
        const result = await commerceRequest<unknown>("/api/admin/workspace");
        if (!isCommerceSnapshot(result)) throw new Error("The server returned invalid workspace data.");
        if (active) { setCustomerData(result.customers); setLicenseStore(result.licenses); setCsrfToken(result.csrfToken); setGatewayMode(result.gateway.mode); setCommerceError(""); }
      } catch (error) { if (active) setCommerceError(error instanceof Error ? error.message : "Could not load backend records."); }
    }
    void load(); const timer = setInterval(load, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [commerceReload]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        openSearch();
      }
      if (e.key === "Escape") {
        if (searchRef.current?.contains(document.activeElement)) searchTriggerRef.current?.focus();
        closeSearch();
        setPopup(null);
        setMobileNav(false);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node))
        setPopup(null);
      if (searchRef.current && !searchRef.current.contains(e.target as Node))
        closeSearch();
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);
  useEffect(() => {
    document.title = `Metusk Admin | ${viewNames[view]}`;
  }, [view]);
  useEffect(() => {
    if (!mobileNav) return;
    const opener = document.activeElement as HTMLElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebarRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const trapFocus = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled])",
        ) ?? [],
      ).filter((el) => el.getClientRects().length > 0);
      const first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setMobileNav(false);
    };
    document.addEventListener("keydown", trapFocus);
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener("keydown", trapFocus);
      desktop.removeEventListener("change", closeOnDesktop);
      opener?.focus();
    };
  }, [mobileNav]);

  const availableOrders = customerData?.orders ?? [];
  const notificationOrders = availableOrders.filter(order => orderNotificationEnabled(order.status, notificationPreferences));
  const viewedProduct = products.find(product => product.id === productId);
  const paymentService = useMemo(() => {
    if (adminDemoMode) return customerData?.source === "demo" ? createDemoPaymentService(customerData, paymentEvents, event => {
      const next = applyDemoPaymentEvent(customerData, event);
      setCustomerData(next); setPaymentEvents(events => [...events, event]);
      setLicenseStore(store => store ? ensureDemoOrderLicenses(next, store) : store);
    }) : null;
    return csrfToken ? createApiPaymentService(csrfToken, () => { setCommerceReload(n => n + 1); setCatalogReload(n => n + 1); }) : null;
  }, [csrfToken, customerData, paymentEvents]);
  const filtered = filterProducts(products, query, category, status).sort(
    (a, b) =>
      sort === "price"
        ? a.price - b.price
        : sort === "sales"
          ? b.sales - a.sales
          : b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  );
  const filteredOrders = availableOrders.filter(
    (o) =>
      `${o.id} ${o.customer} ${o.product}`
        .toLowerCase()
        .includes(query.toLowerCase().trim()) &&
      (status === "All" || o.status === status),
  );
  const customerList = useMemo(() => customerData ? getCustomerRows(customerData) : [], [customerData]);
  const activeCustomer = customerList.find((customer) => customer.id === customerId);
  const customerNow = customerData ? Date.parse(customerData.asOf) : 0;
  const customerRows = filterCustomers(customerList, query, status, sort, customerNow, period, customerData?.logins);

  function openCustomer(id: string, tab: CustomerTab = "overview") {
    setCustomerId(id);
    setCustomerTab(tab);
    navigate("customer-details", `#customers/${id}/${tab}`);
    setGroups((current) => current.includes("Customers") ? current : [...current, "Customers"]);
  }

  function openCustomers(filter = "All", search = "") {
    navigate("customers");
    setStatus(filter);
    setQuery(search);
  }

  function exportCustomers(rows = customerRows) {
    download("metusk-customers", [
      ["Customer ID", "Name", "Email", "Country", "Orders", "Total earn (INR)", "Joined (UTC)", "Last sign-in (UTC)", "Data source"],
      ...rows.map((customer) => [customer.id, customer.name, customer.email, customer.country, customer.orders.length, customer.totalSpent, customer.createdAt, customer.lastLoginAt ?? "Never signed in", customerData?.source ?? "live"]),
    ]);
  }

  function openNewCustomer() {
    setCustomerFormError("");
    setModal("new-customer");
  }

  async function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (customerSaving) return;
    const fields = new FormData(event.currentTarget); setCustomerSaving(true); setCustomerFormError("");
    try {
      if (adminDemoMode) {
        if (!customerData || customerData.source !== "demo") throw new Error("Wait for demo customers to load.");
        const customer = createDemoCustomer({ name: String(fields.get("name") ?? ""), email: String(fields.get("email") ?? ""), country: String(fields.get("country") ?? "") }, customerData.customers);
        setCustomerData({ ...customerData, asOf: new Date().toISOString(), customers: [...customerData.customers, customer] });
        openCustomers(); setToast("Customer saved in your preview."); return;
      }
      const result = await commerceRequest<{ data: unknown }>("/api/admin/customers", { name: fields.get("name"), email: fields.get("email"), country: fields.get("country") });
      if (!isLiveCustomerData(result.data)) throw new Error("Invalid customer response. Refresh before trying again.");
      setCustomerData(result.data); openCustomers(); setToast("Customer saved to the database.");
    } catch (error) { setCustomerFormError(error instanceof Error ? error.message : "Customer could not be added."); }
    finally { setCustomerSaving(false); }
  }
  const toggleGroup = (group: string) => {
    setCollapsed(false);
    setGroups((current) =>
      current.includes(group)
        ? current.filter((g) => g !== group)
        : [...current, group],
    );
  };
  const pageSize = view === "products" ? productPageSize : 6;
  const pageProducts = filtered.slice((page - 1) * pageSize, page * pageSize);
  const selectedOnPage = pageProducts.filter(product => selectedProductIds.includes(product.id)).length;
  const allPageProductsSelected = pageProducts.length > 0 && selectedOnPage === pageProducts.length;
  const somePageProductsSelected = selectedOnPage > 0 && !allPageProductsSelected;
  const totalPages = Math.max(
    1,
    Math.ceil(
      (view === "products"
        ? filtered.length
        : view === "orders"
          ? filteredOrders.length
          : customerRows.length) / pageSize,
    ),
  );

  function download(name: string, rows: (string | number)[][]) {
    const url = URL.createObjectURL(
      new Blob(["\ufeff", toCsv(rows)], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast(`${name.replaceAll("-", " ")} exported.`);
  }
  function viewProduct(product: Product) {
    setProductId(product.id);
    navigate("product-details", `#products/${product.id}`);
  }
  async function toggleProductStatus(product: CatalogProduct) {
    if (catalogSaving) return;
    setProductStatusError("");
    try {
      await saveCatalog(`/api/admin/products/${encodeURIComponent(product.id)}`, "PATCH", {
        name: product.name, category: product.category, price: product.price,
        status: product.status === "Published" ? "Draft" : "Published", version: product.version,
      });
      setToast(product.status === "Published" ? "Product moved to Draft." : "Product published in the catalogue.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not change the product status. Please try again.";
      setProductStatusError(message); setToast(message, "error");
    }
  }
  async function saveProduct(element: HTMLFormElement, files: ProductFiles, product: CatalogProduct | null) {
    if (catalogSaving || productSaving) return;
    setProductSaving(true);
    setToast("");
    // Keep progress visible when a local save finishes before the first paint.
    const feedback = new Promise<void>(resolve => window.setTimeout(resolve, 600));
    const form = new FormData(element);
    const input = {
      name: form.get("name"), category: form.get("category"), price: form.get("price"), status: form.get("status"), version: product?.version, seo: seoFromForm(form),
      sellerId: product?.sellerId ?? String(form.get("sellerId") ?? ""),
      details: Object.fromEntries(["description", "fileFormats", "software", "dimensions", "marginPrice", "shortDescription", "keywords", "styleCode", "leadTime", "parentSku"].map(key => [key, String(form.get(key) ?? "")])),
    };
    let saved: CatalogProduct | undefined;
    setProductFormError("");
    try {
      const normalized = catalogInput(input, categories);
      await validateProductFiles(files);
      const result = await saveCatalog(product ? `/api/admin/products/${encodeURIComponent(product.id)}` : "/api/admin/products", product ? "PATCH" : "POST", input);
      saved = result.products.find(row => product ? row.id === product.id : row.name === normalized.name && row.category === normalized.category);
      if (!saved) throw new Error("Reload the catalogue to find the saved product before uploading files.");
      if (files.images?.length || files.design || files.removedImageNames?.length) await saveProductFiles(saved.id, files);
      await feedback;
      const action = product ? "updated" : "created";
      if (!adminDemoMode || !previewUnsaved.current) setToast(adminDemoMode ? `Product ${action} on this device.` : `Product ${action} successfully.${files.images?.length || files.design ? " Uploaded files await malware scanning before customer delivery." : ""}`);
      viewProduct(saved);
      setProductFormVersion(value => value + 1);
    } catch (error) {
      await feedback;
      const message = error instanceof Error ? error.message : "Could not save the product. Check your connection and try again.";
      const notification = saved ? `Product details were saved. ${message} ${files.images?.length || files.design ? "Select the files again to retry; this will update the saved product." : "Reload the product and try removing the images again."}` : message;
      if (saved) {
        viewProduct(saved);
        setProductFormVersion(value => value + 1);
      }
      setProductFormError(notification); setToast(notification, "error");
    } finally { setProductSaving(false); }
  }
  async function importProducts(rows: ProductImportRow[]) {
    if (!rows.length || rows.some((row) => row.errors.length || !row.product)) throw new Error("Fix every row before importing products.");
    const body = { products: rows.map(row => row.product) };
    if (new TextEncoder().encode(JSON.stringify(body)).length > 1024 * 1024) throw new Error("These product details exceed 1 MB after validation. Import fewer rows in this batch.");
    const result = await saveCatalog("/api/admin/products/import", "POST", body);
    return rows.map(row => {
      const saved = result.products.find(product => product.name === row.product!.name && product.category === row.product!.category);
      if (!saved) throw new Error("Reload the catalogue to find the saved products before uploading files.");
      return saved;
    });
  }
  async function publishImportedProduct(product: CatalogProduct) {
    await saveCatalog(`/api/admin/products/${encodeURIComponent(product.id)}`, "PATCH", { name: product.name, category: product.category, price: product.price, status: "Published", version: product.version });
  }
  const navGroups: {
    name: string;
    icon: LucideIcon;
    links: (View | { label: string })[];
  }[] = [
    {
      name: "Products",
      icon: Package,
      links: [
        "categories",
        "products",
        "new-product",
      ],
    },
    {
      name: "Orders",
      icon: ShoppingBag,
      links: [
        "orders",
        "payment-invoices",
        "seller-payouts",
        "unfinished-checkouts",
        "wishlist",
      ],
    },
    {
      name: "Customers",
      icon: ContactRound,
      links: [
        "customer-dashboard",
        "customers",
      ],
    },
    {
      name: "Payments",
      icon: WalletCards,
      links: [
        "payments",
        "payment-transactions",
        "payment-refunds",
        "payment-invoices",
        "seller-earnings",
        "seller-payouts",
      ],
    },
    {
      name: "Sellers",
      icon: ShieldCheck,
      links: ["all-sellers", "seller-kyc", "seller-settings"],
    },
    {
      name: "Licence Keys",
      icon: KeyRound,
      links: ["licenses", "license-packages"],
    },
    {
      name: "Analytics",
      icon: ChartNoAxesCombined,
      links: [
        "analytics",
        ...["Forecast", "Revenue", "Subscriptions", "Reports"].map((label) => ({
          label,
        })),
      ],
    },
    {
      name: "Accounts",
      icon: UserRound,
      links: [
        ...["Activity", "Referrals", "Pricing", "Invoice", "Users"].map(
          (label) => ({ label }),
        ),
      ],
    },
  ];

  function pagination(count: number) {
    return (
      <div className="pagination">
        <span>
          {count
            ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, count)} of ${count}`
            : "0 results"}
        </span>
        <div>
          <button
            className="icon-button"
            aria-label="Previous page"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          {Array.from({ length: totalPages }, (_, i) => (
            <button
              className={`page-number ${page === i + 1 ? "selected" : ""}`}
              key={i}
              aria-label={`Page ${i + 1}`}
              aria-current={page === i + 1 ? "page" : undefined}
              onClick={() => setPage(i + 1)}
            >
              {i + 1}
            </button>
          ))}
          <button
            className="icon-button"
            aria-label="Next page"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`app-shell ${collapsed ? "nav-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {mobileNav && (
        <button
          className="sidebar-backdrop"
          tabIndex={-1}
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside
        ref={sidebarRef}
        role={mobileNav ? "dialog" : undefined}
        aria-modal={mobileNav || undefined}
        className={`sidebar ${mobileNav ? "mobile-open" : ""}`}
        aria-label="Main navigation"
      >
        <button
          className="mobile-nav-close icon-button"
          aria-label="Close sidebar"
          onClick={() => setMobileNav(false)}
        >
          <X size={18} />
        </button>
        <a
          className="brand"
          href="#dashboard"
          onClick={(e) => {
            e.preventDefault();
            navigate("dashboard");
          }}
          title="Metusk Admin dashboard"
        >
          <img
            src="/metusk-logo.png"
            alt="Metusk logo"
            width="28"
            height="28"
          />
          <span>
            Metusk <b>Admin</b>
          </span>
        </a>
        <nav>
          <div className="nav-label">APPS</div>
          <a
            className={`nav-parent ${view === "dashboard" ? "group-active" : ""}`}
            href="#dashboard"
            aria-current={view === "dashboard" ? "page" : undefined}
            title="Dashboard"
            onClick={(e) => {
              e.preventDefault();
              navigate("dashboard");
            }}
          >
            <LayoutDashboard size={20} strokeWidth={1.65} />
            <span>Dashboard</span>
          </a>
          {navGroups.map(({ name, icon: Icon, links }) => (
            <div
              className={`nav-group ${groups.includes(name) ? "expanded" : ""}`}
              key={name}
            >
              <button
                className={`nav-parent ${links.includes(activeNavView) ? "group-active" : ""}`}
                onClick={() => toggleGroup(name)}
                aria-expanded={groups.includes(name)}
                aria-controls={`nav-${name.toLowerCase()}`}
                title={name}
              >
                <Icon size={20} strokeWidth={1.65} />
                <span>{name}</span>
                <ChevronDown size={15} className="nav-chevron" />
              </button>
              <div
                className="nav-collapse"
                id={`nav-${name.toLowerCase()}`}
                aria-hidden={!groups.includes(name) || collapsed}
                inert={!groups.includes(name) || collapsed}
              >
                <div className="nav-collapse-content">
                  <div className="nav-children">
                    {links.map((link) =>
                      typeof link === "string" ? (
                        <a
                          key={link}
                          href={`#${link}`}
                          aria-current={activeNavView === link ? "page" : undefined}
                          className={activeNavView === link ? "active" : ""}
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(link);
                          }}
                        >
                          {link === "analytics" || link === "customer-dashboard" || link === "payments" ? "Dashboard" : link === "licenses" ? "All Keys" : link === "license-packages" ? "Packages" : viewNames[link]}
                        </a>
                      ) : (
                        <button
                          key={link.label}
                          title="This screen is not implemented"
                          onClick={() =>
                            setToast(`${link.label} is not implemented yet.`, "error")
                          }
                        >
                          {link.label}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
          <div className="nav-label nav-section">OTHERS</div>
          <div className={`nav-group ${inSettings ? "expanded" : ""}`}>
            <a
              className={`nav-parent ${inSettings ? "group-active" : ""}`}
              href="#settings"
              aria-expanded={inSettings && !collapsed}
              aria-controls="nav-settings"
              title="Settings"
              onClick={(e) => {
                e.preventDefault();
                setCollapsed(false);
                navigate("settings");
              }}
            >
              <Settings size={20} strokeWidth={1.65} />
              <span>Settings</span>
              <ChevronDown size={15} className="nav-chevron" />
            </a>
            <div className="nav-collapse" id="nav-settings" aria-hidden={!inSettings || collapsed} inert={!inSettings || collapsed}>
              <div className="nav-collapse-content">
                <div className="nav-children">
                  {(["settings", "settings/create-account"] as const).map(section => <a key={section} href={`#${section}`} className={view === section ? "active" : ""} aria-current={view === section ? "page" : undefined} onClick={event => { event.preventDefault(); navigate(section); }}>{section === "settings" ? "General" : "Create account"}</a>)}
                </div>
              </div>
            </div>
          </div>
          <a
            className="nav-parent"
            href="https://metusk.com"
            target="_blank"
            rel="noreferrer"
          >
            <Globe size={20} strokeWidth={1.65} />
            <span>View website</span>
            <ExternalLink size={14} className="nav-chevron" />
          </a>
          <button className="nav-parent" onClick={() => setModal("help")}>
            <CircleHelp size={20} strokeWidth={1.65} />
            <span>Help &amp; support</span>
          </button>
          <button className="nav-parent" onClick={signOut} disabled={signingOut} title="Sign out">
            <LogOut size={20} strokeWidth={1.65} />
            <span>{signingOut ? "Signing out…" : "Sign out"}</span>
          </button>
        </nav>
        <button
          className="sidebar-profile"
          onClick={() => {
            navigate("settings");
          }}
          title="Workspace settings"
        >
          <span className="avatar">
            {user.name.slice(0, 1).toUpperCase()}
            <i />
          </span>
          <span>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </span>
          <Settings2 size={16} />
        </button>
      </aside>
      <div className="main-frame" inert={mobileNav}>
        <header className={`topbar ${searchOpen ? "search-open" : ""}`}>
          <div className="header-left">
            <IconButton
              icon={collapsed ? PanelLeftOpen : PanelLeftClose}
              label={collapsed ? "Expand sidebar" : "Toggle sidebar"}
              onClick={() => {
                if (window.innerWidth <= 1023) setMobileNav((v) => !v);
                else setCollapsed((v) => !v);
              }}
            />
            <div
              className={`workspace-search ${searchOpen ? "is-open" : ""}`}
              ref={searchRef}
              role="search"
              aria-label="Workspace"
              onBlur={(event) => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) closeSearch();
              }}
            >
              <button
                type="button"
                ref={searchTriggerRef}
                className="icon-button search-trigger"
                aria-label="Search workspace"
                aria-expanded={searchOpen}
                aria-controls="workspace-search-results"
                aria-keyshortcuts="Control+k Meta+k"
                onClick={openSearch}
              >
                <Search size={20} strokeWidth={1.6} />
              </button>
              <div className="workspace-search-entry" inert={!searchOpen} aria-hidden={!searchOpen}>
                <input
                  ref={searchInputRef}
                  placeholder="Search pages, designs, customers…"
                  aria-label="Search workspace items"
                  aria-controls="workspace-search-results"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Close search"
                  onClick={() => {
                    closeSearch();
                    searchTriggerRef.current?.focus();
                  }}
                >
                  <X size={16} />
                </button>
              </div>
              <div
                id="workspace-search-results"
                className="workspace-search-panel"
                role="region"
                aria-label="Workspace search results"
                aria-hidden={!searchOpen}
                inert={!searchOpen}
              >
                <div className="command-results">
                  <p className="nav-label">PAGES</p>
                  {validViews
                    .filter((v) =>
                      v !== "seller-products" && v !== "seller-details" && viewNames[v as View]
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                    )
                    .map((v) => (
                      <button
                        key={v}
                        onClick={() => navigate(v as View)}
                      >
                        <LayoutDashboard size={17} />
                        <span>{viewNames[v as View]}</span>
                        <ArrowUpRight size={16} />
                      </button>
                    ))}
                  {search.trim() && (
                    <>
                      <p className="nav-label">PRODUCTS</p>
                      {products
                        .filter((p) =>
                          p.name.toLowerCase().includes(search.trim().toLowerCase()),
                        )
                        .map((p) => (
                          <button
                            key={p.id}
                            onClick={() => viewProduct(p)}
                          >
                            <Package size={17} />
                            <span>
                              {p.name}
                              <small>{p.category}</small>
                            </span>
                            <span>{money(p.price)}</span>
                          </button>
                        ))}
                      <p className="nav-label">CUSTOMERS</p>
                      {customerList
                        .filter((o) =>
                          `${o.name} ${o.email}`
                            .toLowerCase()
                            .includes(search.trim().toLowerCase()),
                        )
                        .map((o) => (
                          <button
                            key={o.id}
                            onClick={() => openCustomer(o.id)}
                          >
                            <UserRound size={17} />
                            <span>
                              {o.name}
                              <small>{o.email}</small>
                            </span>
                            <ArrowUpRight size={16} />
                          </button>
                        ))}
                      {!validViews.some((v) =>
                        v !== "seller-products" && v !== "seller-details" && viewNames[v as View]
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      ) &&
                        !products.some((p) =>
                          p.name.toLowerCase().includes(search.trim().toLowerCase()),
                        ) &&
                        !customerList.some((o) =>
                          `${o.name} ${o.email}`
                            .toLowerCase()
                            .includes(search.trim().toLowerCase()),
                        ) && (
                          <div className="empty-state" role="status">
                            <Search size={25} />
                            <h3>No results for “{search}”</h3>
                            <p>Try a page, product or customer name.</p>
                          </div>
                        )}
                    </>
                  )}
                </div>
                <div className="command-footer">
                  <kbd>esc</kbd> to close <span>Search your Metusk workspace</span>
                </div>
              </div>
            </div>
          </div>
          <div className="header-right" ref={popoverRef}>
            <span className="sr-only">
              {adminDemoMode ? "Local demo workspace." : "Database-backed admin workspace."}
            </span>
            <div className="popover-anchor">
              <IconButton
                icon={Bell}
                label="Notifications"
                onClick={() =>
                  setPopup(popup === "notifications" ? null : "notifications")
                }
              >
                {notificationPreferences.badge && !readNotifications && notificationOrders.length > 0 && <i className="notification-dot" />}
              </IconButton>
              {popup === "notifications" && (
                <div className="popover notification-popover">
                  <div className="popover-heading">
                    <strong>Notifications</strong>
                    <button disabled={!notificationOrders.length} onClick={() => setReadNotifications(true)}>
                      {readNotifications ? "All read" : "Mark all read"}
                    </button>
                  </div>
                  <p className="popover-caption">Recent orders</p>
                  {notificationOrders.slice(0, 5).map(order => <button className="notification-item" key={order.id} onClick={() => { setReadNotifications(true); setPopup(null); setSelectedOrder(order); }}><span><ShoppingBag size={18} /></span><div><strong>{order.customer}</strong><p>{order.product} · {order.status}</p><small>{new Date(order.date).toLocaleString()}</small></div></button>)}
                  {!notificationOrders.length && <p className="popover-caption">{availableOrders.length ? "No notifications match your preferences." : "No order notifications yet."}</p>}
                  <button className="notification-settings-link text-button" onClick={() => navigate("settings")}><Settings2 size={14} />Notification settings</button>
                </div>
              )}
            </div>
            <LanguageSelector />
            <div className="popover-anchor">
              <IconButton
                icon={Settings}
                label="Appearance"
                onClick={() => setPopup(popup === "theme" ? null : "theme")}
              />
              {popup === "theme" && (
                <div className="popover theme-popover">
                  <strong>Appearance</strong>
                  {[
                    { value: "light", label: "Light", icon: Sun },
                    { value: "dark", label: "Dark", icon: Moon },
                    { value: "system", label: "System", icon: Monitor },
                  ].map((t) => (
                    <button
                      key={t.value}
                      onClick={() => {
                        setTheme(t.value);
                        setPopup(null);
                      }}
                    >
                      <t.icon size={17} />
                      {t.label}
                      {theme === t.value && <Check size={16} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>
        <main key={view} id="main-content" className={view === "customer-dashboard" ? "ncrm-page" : view === "customer-details" || view === "seller-details" ? "ncustomer-page" : undefined}>
          {adminDemoMode && !inSettings && <p className="crm-demo-notice" role="status">Local demo preview · Sample data. Seller finance, KYC reviews and checkout recovery are read-only.</p>}
          {["products", "categories", "categories/new", "product-details", "new-product", "bulk-products"].includes(view) && catalogLoading && <p role="status" className="crm-demo-notice">{adminDemoMode ? "Loading demo catalogue…" : "Loading catalogue from the database…"}</p>}
          {["products", "categories", "categories/new", "product-details", "new-product", "bulk-products"].includes(view) && catalogError && <div className="payment-error" role="alert"><span>{catalogError}</span><button className="button" onClick={() => adminDemoMode ? window.location.reload() : setCatalogReload((value) => value + 1)}>Reload catalogue</button></div>}
          {["products", "product-details"].includes(view) && productStatusError && <p className="bulk-error" role="alert">{productStatusError}</p>}
          {(["orders", "unfinished-checkouts"].includes(view)) && availableOrders.some(order => order.email.endsWith("@sample.metusk.invalid")) && <p className="payment-action-note" role="status">Preview orders for UI testing · No payment or payout has been processed.</p>}
          {commerceError && <div className="payment-error" role="alert"><span>{commerceError}</span><button className="button" onClick={() => setCommerceReload(n => n + 1)}>Reload backend</button></div>}
          {(view === "dashboard" || view === "analytics") && <LiveAnalytics title={view === "analytics" ? "Analytics overview" : undefined} name={profile.name} customers={customerData} categories={categories} products={products} onCategory={category => { navigate("products"); setCategory(category); }} />}
          {view === "seller-kyc" && <SellerKycAdmin onToast={setToast} />}
          {view === "all-sellers" && <SellerSettings section="directory" onReviewKyc={() => navigate("seller-kyc")} />}
          {view === "seller-products" && <SellerProducts key={sellerId} sellerId={sellerId} onBack={() => navigate("all-sellers")} />}
          {view === "seller-details" && <SellerDetails key={sellerId} sellerId={sellerId} tab={sellerTab} onTabChange={tab => { setSellerTab(tab); navigate("seller-details", `#sellers/${sellerId}/${tab}`); }} onBack={() => navigate("all-sellers")} />}
          {view === "seller-settings" && <SellerSettings onReviewKyc={() => navigate("seller-kyc")} />}
          {view === "seller-earnings" && <SellerSettings section="earnings" onReviewKyc={() => navigate("seller-kyc")} />}
          {view === "seller-payouts" && <SellerSettings section="payouts" onReviewKyc={() => navigate("seller-kyc")} />}
          {view === "bulk-products" && catalogReady && <BulkProducts products={products} categories={categories} sellers={catalogSellers} sellerError={sellerLoadError} onPublish={publishImportedProduct} onBack={() => navigate("products")} onImport={importProducts} />}
          {(view === "categories" || view === "categories/new") && catalogReady && <Categories creating={view === "categories/new"} onAdd={() => navigate("categories/new")} onCancel={() => navigate("categories")} categories={categories} products={products} seo={categorySeo} saving={catalogSaving}
            onSave={async (input, editing) => { const saved = await saveCatalog("/api/admin/categories", editing ? "PATCH" : "POST", input); setToast(adminDemoMode ? "Category saved in your preview." : "Category saved to the database."); return saved; }}
            onDelete={async (name, version) => { const saved = await saveCatalog("/api/admin/categories", "DELETE", { name, version, action: "delete" }); setToast(adminDemoMode ? "Category deleted from your preview." : "Category deleted."); return saved; }}
            onRefresh={refreshCatalog} onProducts={name => { navigate("products"); setCategory(name); }} />}
          {view === "product-details" && catalogReady && (viewedProduct
            ? <>
              <ProductForm key={`${viewedProduct.id}:${productFormVersion}`} product={viewedProduct} categories={categories} sellers={catalogSellers} sellerError={sellerLoadError} ready={catalogReady} saving={catalogSaving || productSaving} error={productFormError} onBack={() => navigate("products")} onSave={(form, files) => saveProduct(form, files, viewedProduct)} />
              {!adminDemoMode && <ProductAssets key={viewedProduct.id} productId={viewedProduct.id} />}
            </>
            : <div className="card empty-state"><Package size={32} /><h1>Product not found</h1><p>This product is no longer in your catalogue.</p><button type="button" className="button" onClick={() => navigate("products")}>Product List</button></div>)}
          {view === "products" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="breadcrumb">
                    Products <ChevronRight size={13} />
                    Product List
                  </div>
                  <h1>Product List</h1>
                  <p>Manage the designs behind your marketplace.</p>
                </div>
                <div className="heading-actions product-heading-actions">
                  <button
                    className="button"
                    disabled={!catalogReady}
                    onClick={() =>
                      download("metusk-products", [
                        [
                          "ID",
                          "Product",
                          "Category",
                          "Price (INR)",
                          "Status",
                          "Sales",
                        ],
                        ...filtered.map((p) => [
                          p.id,
                          p.name,
                          p.category,
                          p.price,
                          p.status,
                          p.sales,
                        ]),
                      ])
                    }
                  >
                    <ArrowDownToLine size={16} />
                    Export
                  </button>
                  <button
                    className="button primary"
                    disabled={!catalogReady || catalogSaving}
                    onClick={() => navigate("new-product")}
                  >
                    <Plus size={17} />
                    Add product
                  </button>
                  <button className="button" onClick={() => navigate("bulk-products")} disabled={!catalogReady || catalogSaving}>
                    <Upload size={17} />
                    Bulk products
                  </button>
                </div>
              </div>
              <section className="product-summary-row" aria-label="Product overview">
                
                {[
                  { label: "Total products", value: products.length, icon: Package, description: "All products in your catalogue" },
                  { label: "Published", value: products.filter((p) => p.status === "Published").length, icon: BadgeCheck, description: "Products with Published status" },
                  { label: "Drafts", value: products.filter((p) => p.status === "Draft").length, icon: Pencil, description: "Products with Draft status" },
                ].map(({ label, value, icon: Icon, description }) => (
                  <div className="customer-summary-item" key={label}>
                    <div className="customer-summary-label">
                      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                      <span>{label}</span>
                      <span className="customer-summary-info" tabIndex={0} aria-label={description}>
                        <Info size={12} strokeWidth={1.7} aria-hidden="true" />
                        <span role="tooltip">{description}</span>
                      </span>
                    </div>
                    <div className="customer-summary-bottom">
                      <div className="customer-summary-value">
                        <strong>{catalogReady ? value.toLocaleString("en-IN") : "—"}</strong>
                      </div>
                      <SummarySparkline values={productCreationTrend(products, new Date(customerData?.asOf ?? new Date().toISOString()), label === "Published" ? "Published" : label === "Drafts" ? "Draft" : undefined)} />
                    </div>
                  </div>
                ))}
              </section>
              <section className="card list-card">
                <div className="list-toolbar">
                  <div className="product-search-controls">
                    <button className="icon-button" aria-label="Refresh catalogue" title="Refresh catalogue" disabled={catalogLoading || catalogSaving} onClick={refreshCatalog}><RefreshCw key={catalogRefreshAnimation} className={catalogRefreshAnimation ? "catalog-refresh-animate" : undefined} size={17} /></button>
                    <label className="search-field">
                      <Search size={18} />
                      <input
                        placeholder="Search products…"
                        aria-label="Search products"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setPage(1);
                        }}
                      />
                    </label>
                  </div>
                  <div className="product-selection-summary">
                    <span className="caption" role="status">{selectedOnPage} selected</span>
                    {selectedOnPage > 0 && <button type="button" className="subtle-button" aria-label="Clear product selection" onClick={() => setSelectedProductIds([])}><X size={15} aria-hidden="true" /></button>}
                  </div>
                  <div className="filter-controls">
                    <select
                      aria-label="Filter category"
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="All">All categories</option>
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter product status"
                      value={status}
                      onChange={(e) => {
                        setStatus(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="All">All statuses</option>
                      <option>Published</option>
                      <option>Draft</option>
                    </select>
                    <select
                      aria-label="Sort products"
                      value={sort}
                      onChange={(e) => {
                        setSort(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="newest">Newest first</option>
                      <option value="price">Price: low to high</option>
                      <option value="sales">Best selling</option>
                    </select>
                  </div>
                </div>
                <div className="table-scroll">
                  <table className="data-table product-table">
                    <thead>
                      <tr>
                        <th className="selection-cell" scope="col"><input type="checkbox" className="product-selection-checkbox" aria-label="Select all products on this page" aria-checked={somePageProductsSelected ? "mixed" : allPageProductsSelected} checked={allPageProductsSelected} ref={node => { if (node) node.indeterminate = somePageProductsSelected; }} disabled={!catalogReady || catalogSaving || !pageProducts.length} onChange={event => { const checked = event.currentTarget.checked; setSelectedProductIds(current => updateProductSelection(current, pageProducts.map(product => product.id), checked)); }} /></th>
                        <th>Product</th>
                        <th>Category</th>
                        <th>Price</th>
                        <th>Sales</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageProducts.map((p) => (
                          <tr key={p.id} className={selectedProductIds.includes(p.id) ? "is-selected" : undefined}>
                            <td className="selection-cell"><input type="checkbox" className="product-selection-checkbox" aria-label={`Select ${p.name} (${p.id})`} checked={selectedProductIds.includes(p.id)} disabled={!catalogReady || catalogSaving} onChange={event => { const checked = event.currentTarget.checked; setSelectedProductIds(current => updateProductSelection(current, [p.id], checked)); }} /></td>
                            <td>
                              <div className="product-cell">
                                <ProductImage key={`${p.id}:${catalogRefreshAnimation}`} product={p} />
                                <div>
                                  <button
                                    className="text-button semibold"
                                    onClick={() => {
                                      viewProduct(p);
                                    }}
                                  >
                                    {p.name}
                                  </button>
                                  <small>{p.details?.sku || p.id}</small>
                                </div>
                              </div>
                            </td>
                            <td>{p.category}</td>
                            <td className="semibold">{money(p.price)}</td>
                            <td>{p.sales}</td>
                            <td>
                              <ProductStatus product={p} disabled={!catalogReady || catalogSaving} onToggle={() => void toggleProductStatus(p)} />
                            </td>
                            <td>
                              <div className="product-row-actions">
                                <button type="button" className="subtle-button" aria-label={`View details for ${p.name}`} onClick={() => viewProduct(p)}><Eye size={16} aria-hidden="true" />View details</button>
                                <button type="button" className="subtle-button" aria-label={`Edit ${p.name}`} disabled={catalogSaving} onClick={() => viewProduct(p)}><Pencil size={16} aria-hidden="true" />Edit</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {catalogReady && filtered.length === 0 && (
                  <div className="empty-state">
                    <Search size={28} />
                    <h3>{products.length ? "No products found" : "Your catalogue is ready"}</h3>
                    <p>{products.length ? "Try another search or clear your filters." : "Add your first product or import a CSV file. Products are saved to your workspace database."}</p>
                    <button
                      className="button"
                      onClick={() => {
                        if (products.length) { setQuery(""); setCategory("All"); setStatus("All"); }
                        else navigate("new-product");
                      }}
                    >
                      {products.length ? "Clear filters" : "Add product"}
                    </button>
                  </div>
                )}
                {pagination(filtered.length)}
              </section>
            </>
          )}
          {view === "new-product" && <ProductForm product={null} categories={categories} sellers={catalogSellers} sellerError={sellerLoadError} ready={catalogReady} saving={catalogSaving || productSaving} error={productFormError} onBack={() => navigate("products")} onSave={(form, files) => saveProduct(form, files, null)} />}
          {view === "unfinished-checkouts" && <UnfinishedCheckouts checkoutId={checkoutId} onOpen={id => { setCheckoutId(id); navigate("unfinished-checkouts", id ? `#unfinished-checkouts/${id}` : "#unfinished-checkouts"); }} onProduct={id => { setProductId(id); navigate("product-details", `#products/${id}`); }} csrfToken={csrfToken} onCustomer={openCustomer} onOrder={id => { const order = availableOrders.find(order => order.id === id); if (order) setSelectedOrder(order); else setToast("Order not found. Refresh the workspace and try again.", "error"); }} onExport={download} />}
          {view === "wishlist" && (
            <>
              <div className="page-heading"><div>
                <div className="breadcrumb">Orders <ChevronRight size={13} />{viewNames[view]}</div>
                <h1>{viewNames[view]}</h1>
                <p>Products customers have saved for later.</p>
              </div></div>
              <section className="card"><div className="empty-state">
                <ShoppingBag size={32} aria-hidden="true" />
                <h2>{viewNames[view]} setup pending</h2>
                <p>This page is ready for design. Data integration and actions will be added next.</p>
              </div></section>
            </>
          )}
          {view === "orders" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="breadcrumb">
                    Orders <ChevronRight size={13} />
                    Order List
                  </div>
                  <h1>Order List</h1>
                  <p>Every order, with the details that matter.</p>
                </div>
                <div className="heading-actions"><button className="button primary" disabled={adminDemoMode || !customerData} title={adminDemoMode ? "Demo orders are shown in preview" : undefined} onClick={() => setModal("new-order")}><Plus size={16} />Create order</button>{!adminDemoMode && <button className="button" disabled={!csrfToken} onClick={async () => {
                  try { const response = await fetch("/api/admin/payments/reconcile", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: "{}" }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setCommerceReload(n => n + 1); setCatalogReload(n => n + 1); setToast(result.errors?.length ? result.errors.join(" ") : `${result.reconciled} payment records reconciled.`, result.errors?.length ? "error" : "success"); } catch (error) { setToast(error instanceof Error ? error.message : "Reconciliation failed.", "error"); }
                }}><RefreshCw size={16} />Reconcile payments</button>}
                <button
                  className="button"
                  onClick={() =>
                    download("metusk-orders", [
                      [
                        "Order",
                        "Customer",
                        "Email",
                        "Product",
                        "Amount (INR)",
                        "Date",
                        "Status",
                      ],
                      ...filteredOrders.map((o) => [
                        o.id,
                        o.customer,
                        o.email,
                        o.product,
                        o.amount,
                        o.date,
                        o.status,
                      ]),
                    ])
                  }
                >
                  <ArrowDownToLine size={16} />
                  Export orders
                </button></div>
              </div>
              <section className="card list-card">
                <div className="tabs" role="tablist" aria-label="Order status">
                  {["All", "Paid", "Pending", "Refunded"].map((s) => (
                    <button
                      key={s}
                      role="tab"
                      aria-selected={status === s}
                      className={status === s ? "selected" : ""}
                      onClick={() => {
                        setStatus(s);
                        setPage(1);
                      }}
                    >
                      {s === "All" ? "All orders" : s}
                      <span>
                        {s === "All"
                          ? availableOrders.length
                          : availableOrders.filter((o) => o.status === s).length}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="list-toolbar">
                  <label className="search-field">
                    <Search size={18} />
                    <input
                      placeholder="Search orders or customers…"
                      aria-label="Search orders"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setPage(1);
                      }}
                    />
                  </label>
                  <span className="muted caption">Database orders</span>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Order ID</th>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Payment</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders
                        .slice((page - 1) * pageSize, page * pageSize)
                        .map((o) => (
                          <tr key={o.id}>
                            <td>
                              <div className="customer-cell">
                                <span
                                  className={`avatar small-avatar ${["purple", "green", "blue"][availableOrders.indexOf(o) % 3]}`}
                                >
                                  {o.customer
                                    .split(" ")
                                    .map((n) => n[0])
                                    .join("")}
                                </span>
                                <div>
                                  <strong>{o.customer}</strong>
                                  <small>{o.email}</small>
                                </div>
                              </div>
                            </td>
                            <td>
                              <button
                                className="text-button order-reference"
                                onClick={() => setSelectedOrder(o)}
                              >
                                #{o.id}
                              </button>
                            </td>
                            <td>
                              {new Date(o.date).toLocaleDateString("en-GB", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </td>
                            <td className="semibold">{money(o.amount)}</td>
                            <td>
                              <strong className="prepaid-label">Prepaid</strong>
                              <span
                                className={`status ${o.status.toLowerCase()}`}
                              >
                                <i />
                                {o.status}
                              </span>
                            </td>
                            <td>
                              <button
                                className="subtle-button"
                                aria-label={`View order ${o.id}`}
                                onClick={() => setSelectedOrder(o)}
                              >
                                <Eye size={17} />
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {!filteredOrders.length && (
                  <div className="empty-state">
                    <Search size={28} />
                    <h3>No matching orders</h3>
                    <p>Try a different order or customer name.</p>
                  </div>
                )}
                {pagination(filteredOrders.length)}
              </section>
            </>
          )}
          {view === "customer-dashboard" && <CustomerDashboard data={customerData} filters={crmFilters} onConfigure={() => setModal("customer-config")} onReport={() => exportCustomers()} />}
          {view === "customer-details" && (
            customerData && activeCustomer ? <CustomerDetails key={activeCustomer.id} customer={activeCustomer} data={customerData} tab={customerTab} onTabChange={(tab) => openCustomer(activeCustomer.id, tab)} onOrder={(id) => setSelectedOrder(availableOrders.find((order) => order.id === id) ?? null)} /> : customerData ? <div className="empty-state"><UserRound size={32} /><h3>Customer not found</h3><p>This customer was not found in the database.</p><button className="button" onClick={() => openCustomers()}>View customers</button></div> : <p role="status">Loading customer details…</p>
          )}
          {(view === "payments" || view === "payment-transactions" || view === "payment-refunds" || view === "payment-invoices") && (
            <PaymentWorkspace view={view} service={paymentService} gatewayMode={gatewayMode} merchant={profile.workspace} onNavigate={navigate} onViewCustomer={openCustomer} onViewOrder={(id) => { const order = availableOrders.find((order) => order.id === id); if (order) setSelectedOrder(order); else setToast("Order not found. Refresh the payment list and try again.", "error"); }} onExport={download} onToast={setToast} />
          )}
          {(view === "licenses" || view === "license-packages") && (
            <LicenseWorkspace view={view} data={customerData} store={licenseStore} onChange={setLicenseStore} onNavigate={navigate} onCustomer={openCustomer} onOrder={(id) => { const order = availableOrders.find((order) => order.id === id); if (order) setSelectedOrder(order); }} onExport={download} onToast={setToast} />
          )}
          {view === "customers" && (
            <>
              <CustomerOverview data={customerData} period={period} onPeriod={setPeriod} onExport={() => exportCustomers()} onAddCustomer={openNewCustomer} />
              <div className="crm-demo-notice"><UsersRound size={17} /><span>{adminDemoMode ? "Demo customer records and activity · Website not connected. All dates use UTC." : "Customer records and authenticated activity from the database. All dates use UTC."}</span></div>
              <div className="crm-customer-tabs" aria-label="Customer activity filters">
                {[...customerFilters, ...(!customerFilters.includes(status) ? [status] : [])].map((filter) => <button key={filter} className={status === filter ? "selected" : ""} aria-pressed={status === filter} onClick={() => { setStatus(filter); setPage(1); }}>{filter === "All" ? "All customers" : filter}<span>{filterCustomers(customerList, "", filter, "newest", customerNow, period, customerData?.logins).length}</span></button>)}
              </div>
              <section className="card list-card">
                <div className="list-toolbar">
                  <label className="search-field">
                    <Search size={18} />
                    <input
                      placeholder="Search name, email or country…"
                      aria-label="Search customers"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setPage(1);
                      }}
                    />
                  </label>
                  <div className="crm-heading-actions"><span className="muted caption">{customerRows.length} customers</span><label className="select-wrap"><span className="sr-only">Sort customers</span><select aria-label="Sort customers" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}><option value="newest">Newest first</option><option value="name">Name A–Z</option><option value="spent">Highest spend</option><option value="login">Latest sign-in</option></select><ChevronDown size={14} /></label></div>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Country</th>
                        <th>Activity</th>
                        <th>Orders</th>
                        <th>Total earn</th>
                        <th>Last sign-in (UTC)</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customerRows
                        .slice((page - 1) * pageSize, page * pageSize)
                        .map((o) => (
                          <tr key={o.id}>
                            <td>
                              <div className="customer-cell">
                                <span className="avatar small-avatar">
                                  {o.name
                                    .split(" ")
                                    .map((n) => n[0])
                                    .join("")}
                                </span>
                                <button
                                  className="text-button semibold"
                                  onClick={() => openCustomer(o.id)}
                                >
                                  {o.name}
                                  <small className="crm-customer-email">{o.email}</small>
                                </button>
                              </div>
                            </td>
                            <td>{o.country}</td>
                            <td><span className={`status ${isCustomerOnline(o, customerNow) ? "active" : o.lastLoginAt ? "draft" : "pending"}`}>{isCustomerOnline(o, customerNow) ? "Online" : o.lastLoginAt ? "Offline" : "Never signed in"}</span></td>
                            <td>{o.orders.length}</td>
                            <td className="semibold">
                              {money(o.totalSpent)}
                            </td>
                            <td>{o.lastLoginAt ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(o.lastLoginAt)) : "Never signed in"}</td>
                            <td>
                              <button
                                className="subtle-button customer-details-button"
                                aria-label={`View details for ${o.name}`}
                                onClick={() => openCustomer(o.id)}
                              >
                                <Eye size={18} aria-hidden="true" />
                                <span>View details</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {!customerRows.length && (
                  <div className="empty-state">
                    <UsersRound size={28} />
                    <h3>No customers found</h3>
                    <p>Try a different name, email, country or activity filter.</p>
                    <button className="button" onClick={() => { setQuery(""); setStatus("All"); setPage(1); }}>Clear filters</button>
                  </div>
                )}
                {pagination(customerRows.length)}
              </section>
            </>
          )}
          {view === "settings/create-account" && <AccountSettings onBack={() => navigate("settings")} />}
          {view === "settings" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="breadcrumb">
                    Workspace <ChevronRight size={13} />
                    Settings
                  </div>
                  <h1>Workspace Settings</h1>
                  <p>Make this space your own.</p>
                </div>
              </div>
              <div className="settings-grid">
                <form
                  className="card settings-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    const name = String(form.get("name")).trim();
                    const email = String(form.get("email")).trim();
                    const workspace = String(form.get("workspace")).trim();
                    if (!name || !email || !workspace) {
                      setToast("Please complete all fields.", "error");
                      return;
                    }
                    setProfile({ name, email, workspace });
                    setToast("Workspace preferences saved in this browser.");
                  }}
                >
                  <h2>Profile &amp; workspace</h2>
                  <p className="muted caption">
                    Personalize your workspace. These details do not create a
                    login account.
                  </p>
                  <label>
                    Your name
                    <input
                      name="name"
                      defaultValue={profile.name}
                      required
                      maxLength={50}
                    />
                  </label>
                  <label>
                    Email address
                    <input
                      name="email"
                      type="email"
                      defaultValue={profile.email}
                      required
                      maxLength={150}
                    />
                  </label>
                  <label>
                    Workspace name
                    <input
                      name="workspace"
                      defaultValue={profile.workspace}
                      required
                      maxLength={60}
                    />
                  </label>
                  <button className="button primary" type="submit">
                    Save preferences
                  </button>
                </form>
                <div>
                  <section className="card notification-settings-card" aria-labelledby="notification-settings-heading">
                    <h2 id="notification-settings-heading"><Bell size={18} aria-hidden="true" />Notifications</h2>
                    <p className="muted caption">Choose updates shown in the notification bell. Saved automatically for this account on this browser.</p>
                    <div className="notification-setting-list">
                      {notificationOptions.map(option => <div className="notification-setting-row" key={option.key}>
                        <div><strong id={`notification-${option.key}-label`}>{option.label}</strong><p id={`notification-${option.key}-description`}>{option.description}</p></div>
                        <button type="button" className={`switch ${notificationPreferences[option.key] ? "on" : ""}`} role="switch" aria-checked={notificationPreferences[option.key]} aria-labelledby={`notification-${option.key}-label`} aria-describedby={`notification-${option.key}-description`} onClick={() => toggleNotification(option.key)}><span /></button>
                      </div>)}
                    </div>
                  </section>
                  <section className="card appearance-card">
                    <h2>Appearance</h2>
                    <p className="muted caption">
                      Choose what feels right for you.
                    </p>
                    <div className="theme-options">
                      {[
                        { v: "light", label: "Light", icon: Sun },
                        { v: "dark", label: "Dark", icon: Moon },
                        { v: "system", label: "System", icon: Monitor },
                      ].map((t) => (
                        <button
                          className={theme === t.v ? "selected" : ""}
                          key={t.v}
                          onClick={() => setTheme(t.v)}
                          aria-pressed={theme === t.v}
                        >
                          <t.icon size={23} />
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </section>
                  <section className="card connection-card">
                    <span className="connection-icon">
                      <Store size={21} />
                    </span>
                    <h2>Workspace backend</h2>
                    <p>
                      {adminDemoMode ? "Your admin currently shows the original demo data. Preview changes stay on this device; the backend is available separately." : "Products, customers, orders and commerce records are saved to your workspace database. Appearance preferences stay on this device."}
                    </p>
                    <span className="status pending">
                      <i />
                      {adminDemoMode ? "Demo preview active" : "Storefront integration pending"}
                    </span>
                    <p className="caption muted">
                      Connect your storefront to this backend’s authenticated APIs.
                      Configure Razorpay and private file scanning before live checkout.
                    </p>
                  </section>
                </div>
              </div>
            </>
          )}
          {view !== "dashboard" && view !== "analytics" && view !== "customer-dashboard" && (
            <footer>
              <span>
                © 2026 <strong>{profile.workspace}</strong>. All rights
                reserved.
              </span>
              <span>Made for creators. Built for growth.</span>
            </footer>
          )}
        </main>
      </div>
      {toast && <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast("")} />}
      {modal === "help" && (
        <Modal title="Welcome to Metusk Admin" onClose={() => setModal(null)}>
          <div className="help-content">
            <span className="help-icon">
              <Sparkles size={26} />
            </span>
            <h3>Your marketplace. One clear view.</h3>
            <p>
              Explore your dashboard, filter orders, manage designs and
              export reports.
            </p>
            <ul>
              <li>
                <strong>Search quickly</strong>
                <span>Use ⌘/Ctrl + K to jump to a page or design.</span>
              </li>
              <li>
                <strong>Make it yours</strong>
                <span>Update your profile and appearance in Settings.</span>
              </li>
              <li>
                <strong>Manage your workspace</strong>
                <span>
                  Commerce changes are saved to the server. The existing
                  storefront has not been connected.
                </span>
              </li>
            </ul>
            <button
              data-close-dialog
              className="button primary"
              onClick={() => setModal(null)}
            >
              Got it <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {selectedOrder && (
        <Modal
          title={`Order #${selectedOrder.id}`}
          onClose={() => setSelectedOrder(null)}
        >
          <div className="detail-summary">
            <span className={`status ${selectedOrder.status.toLowerCase()}`}>
              <i />
              {selectedOrder.status}
            </span>
            <span className="muted">{selectedOrder.date}</span>
          </div>
          <div className="detail-person">
            <span className="avatar">{selectedOrder.customer.slice(0, 1)}</span>
            <div>
              <strong>{selectedOrder.customer}</strong>
              <p>{selectedOrder.email}</p>
            </div>
          </div>
          <div className="order-product">
            <Pattern small />
            <div>
              <strong>{selectedOrder.product}</strong>
              <p>Digital design · Quantity 1</p>
            </div>
            <strong>{money(selectedOrder.amount)}</strong>
          </div>
          <dl className="order-totals">
            <div>
              <dt>Total</dt>
              <dd>{money(selectedOrder.amount)}</dd>
            </div>
            <div>
              <dt>Payment status</dt>
              <dd>{selectedOrder.status}</dd>
            </div>
          </dl>
          <p className="form-info">
            <CircleHelp size={18} />
            Payment status is confirmed by the provider. Manage captures and refunds in Payments.
          </p>
          <div className="modal-actions">
            <button className="button" disabled title="Order editing is unavailable: the order API is read-only."><Pencil size={16} />Edit</button>
            <button
              className="button"
              onClick={() =>
                download(`order-${selectedOrder.id}`, [
                  ["Order", "Customer", "Product", "Amount (INR)", "Status"],
                  [
                    selectedOrder.id,
                    selectedOrder.customer,
                    selectedOrder.product,
                    selectedOrder.amount,
                    selectedOrder.status,
                  ],
                ])
              }
            >
              <ArrowDownToLine size={16} />
              Export order
            </button>
            {!adminDemoMode && selectedOrder.status === "Pending" && <button className="button" onClick={async () => { try { const result = await commerceRequest<{ providerOrderId: string; mode: string }>(`/api/admin/orders/${selectedOrder.id}/checkout`, {}); setToast(`Razorpay ${result.mode} checkout ready: ${result.providerOrderId}`); } catch (error) { setToast(error instanceof Error ? error.message : "Checkout could not be prepared.", "error"); } }}>Prepare checkout</button>}
            <button
              className="button primary"
              data-close-dialog
              onClick={() => setSelectedOrder(null)}
            >
              Done
            </button>
          </div>
        </Modal>
      )}
      {modal === "customer-config" && <Modal title="Configuration" drawer onClose={() => setModal(null)}><CustomerConfiguration filters={crmFilters} onChange={setCrmFilters} customerData={customerData} onViewCustomers={openCustomers} /></Modal>}
      {!adminDemoMode && modal === "new-order" && customerData && <CommerceOrder data={customerData} products={products} onClose={() => setModal(null)} onCreated={() => { setModal(null); setCommerceReload(n => n + 1); setToast("Pending order created."); }} />}
      {modal === "new-customer" && (
        <Modal title="Add new customer" onClose={() => setModal(null)}>
          <form className="customer-create-form" onSubmit={saveCustomer}>
            <p className="muted caption">{adminDemoMode ? "Add a customer to your demo preview on this device." : "Add a customer record to your workspace database."}</p>
            {customerFormError && <p className="customer-form-error" role="alert">{customerFormError}</p>}
            <label>Name<input name="name" autoComplete="name" required minLength={2} maxLength={100} placeholder="Customer name" autoFocus /></label>
            <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="customer@example.com" /></label>
            <label>Country<input name="country" autoComplete="country-name" required minLength={2} maxLength={80} defaultValue="India" /></label>
            <div className="modal-actions"><button className="button" type="button" data-close-dialog onClick={() => setModal(null)}>Cancel</button><button className="button primary" type="submit" disabled={customerSaving}>{customerSaving ? "Saving…" : "Add customer"}</button></div>
          </form>
        </Modal>
      )}


    </div>
  );
}
