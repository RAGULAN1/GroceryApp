import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { authFetch, hasValidSession } from "../lib/session";
import { showAlert } from "../lib/alert";
import BackupBar from "../components/admin/BackupBar";
import ServerPanel from "../components/admin/ServerPanel";
import MasterPanel from "../components/admin/MasterPanel";
import CreateProduct from "../components/admin/CreateProduct";
import { useCategories } from "../lib/masters";
import StoreSettingsPanel from "../components/admin/StoreSettingsPanel";
import PriceEditor from "../components/admin/PriceEditor";
import ComboManager from "../components/admin/ComboManager";
import StaffManager from "../components/admin/StaffManager";
import RolesPanel from "../components/admin/RolesPanel";
import GstPanel from "../components/admin/GstPanel";
import ShopTypePanel from "../components/admin/ShopTypePanel";
import SupplierPanel from "../components/admin/SupplierPanel";
import ShopsDashboard from "../components/admin/ShopsDashboard";
import BinPanel from "../components/admin/BinPanel";
import { moveToBin } from "../lib/bin";
import ShopsManager, { ShopSalesReport } from "../components/admin/ShopsManager";
import PickupsPanel from "../components/admin/PickupsPanel";
import NotifyPanel from "../components/admin/NotifyPanel";
import { pushNudge, pushOrderStatus } from "../lib/push";
import BackButton from "../components/store/BackButton";
import { FChip, FRow, FSearch, FilterPanel } from "../components/admin/AdminFilters";
import { STAFF_PERMS, accessOf, fetchMyStaffRecord } from "../lib/staff";
import { mergeCatalog, parseAdminDoc, photoFor, refreshCatalog } from "../lib/catalog";
import { pickPhotoWeb, removeProductPhoto, saveProductPhoto, useProductPhoto } from "../lib/customImages";
import { orderCopyText, whatsappLink } from "../lib/orderText";
import { billText, orderBill, orderHeader, printBill } from "../lib/billPrint";
import { statusWhatsApp } from "../lib/statusMessage";
import { kvSold } from "../lib/kvStock";
import { giveStockBack, needsStockBack, takeStock, takenOf } from "../lib/orderStock";
import { CREDIT_METHOD, addEntry, fetchBooks, fetchEntries } from "../lib/credit";
import UserTabs from "../components/admin/UserTabs";
import SalesBreakdown, { MonthTopSellers } from "../components/admin/SalesBreakdown";
import ExportButtons from "../components/admin/ExportButtons";
import { changePoints, pointsEarned } from "../lib/loyalty";
import CreditPanel from "../components/admin/CreditPanel";
import DailyPrices from "../components/admin/DailyPrices";
import FunctionOrdersPanel from "../components/admin/FunctionOrdersPanel";
import ListOrdersPanel from "../components/admin/ListOrdersPanel";
import CouponsPanel from "../components/admin/CouponsPanel";
import WaOffersPanel from "../components/admin/WaOffersPanel";
import ExpiryPanel from "../components/admin/ExpiryPanel";
import LowStockPanel, { lowLevelOf } from "../components/admin/LowStockPanel";
import { useStoreSettings } from "../lib/storeSettings";
import { SITE_URL } from "../constants/store";
import { Image } from "expo-image";
import AppShell from "../components/admin/AppShell";

// Product photo in the admin Product Details screen (uploaded photo, built-in photo, or the emoji).
function AdminProductPhoto({ product, emoji }) {
  const photo = useProductPhoto(product);
  if (!photo) return <Text style={{ fontSize: 60, marginBottom: 8 }}>{emoji || "🛒"}</Text>;
  return <Image source={photo} style={{ width: 140, height: 140, borderRadius: 12, marginBottom: 8, backgroundColor: "#fff" }} contentFit="contain" />;
}

// Stock typed by the admin: a number (0 = out of stock); empty/invalid = 100.
const toStock = (v) => {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? 100 : Math.max(0, n);
};

const FIREBASE_API_KEY = "AIzaSyAsJs5DYiCone1Nvo4mDem9mWvt-3ZZZLQ";
const PROJECT_ID = "kadai-veedhi";
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

export default function AdminScreen() {
  const router = useRouter();
  const [orders, setOrders] = useState([]);
  const [openUser, setOpenUser] = useState(""); // customer whose order history is open
  const [pricesMode, setPricesMode] = useState("all"); // Prices tab: "daily" (⚡ Today's prices) or "all"
  const storeSettings = useStoreSettings(); // shop details for bills
  const [adminProducts, setAdminProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [productRatings, setProductRatings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [menuKey, setMenuKey] = useState("dashboard"); // side-menu item (two items can open the same tab)
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showCreateProduct, setShowCreateProduct] = useState(false); // Products -> "+ Create new product" page (from Master)
  const CATEGORIES = useCategories(); // built-in + new categories from Master
  const [showProductDetail, setShowProductDetail] = useState(false);
  const [showEditProduct, setShowEditProduct] = useState(false);
  const [detailEditing, setDetailEditing] = useState(false); // Product Details screen in edit mode
  const [togglingId, setTogglingId] = useState(null); // product being switched Active/Inactive
  const [viewingProduct, setViewingProduct] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);
  const [editForm, setEditForm] = useState({ name: "", nameTa: "", price: "", unit: "", category: "", emoji: "", stock: "" });
  const [productSearch, setProductSearch] = useState("");
  const [reportFilter, setReportFilter] = useState("all");
  const [reportDetail, setReportDetail] = useState(null);
  const [reportDetailTitle, setReportDetailTitle] = useState("");
  const [reportCategory, setReportCategory] = useState("all");
  const [reportProduct, setReportProduct] = useState("all");

  const [stockFilter, setStockFilter] = useState("all");
  const [adminInfo, setAdminInfo] = useState(null);
  const [expandedOrder, setExpandedOrder] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const selectedStatusRef = useRef(null);
  const selectedCategoryRef = useRef(null);
  const activeTabRef = useRef("dashboard");
  
  const [newProduct, setNewProduct] = useState({
    name: "", nameTa: "", price: "", mrp: "", unit: "", category: "", emoji: "", stock: "100"
  });
  const [photoBusy, setPhotoBusy] = useState(false);
  // Orders filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderDate, setOrderDate] = useState("all");
  const [orderPay, setOrderPay] = useState("all");
  // Products filters
  const [prodStatus, setProdStatus] = useState("all");
  const [prodCheck, setProdCheck] = useState(false);
  const [prodPhoto, setProdPhoto] = useState("all");
  // Users filters
  const [userSearch, setUserSearch] = useState("");
  const [userShow, setUserShow] = useState("all");
  const [creditBooks, setCreditBooks] = useState([]); // Users -> Buyers -> 💰 Credit to collect
  const [creditEntries, setCreditEntries] = useState(null); // Reports -> Day by day: every credit purchase / payment
  const [nudging, setNudging] = useState("");
  const [userSort, setUserSort] = useState("recent");
  const [reportProductSearch, setReportProductSearch] = useState("");
  const [dashRange, setDashRange] = useState("all");

  useEffect(() => {
    loadAdminInfo();
    loadAll();

    const backHandler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (selectedStatusRef.current !== null) {
        setSelectedStatus(null);
        selectedStatusRef.current = null;
        return true;
      }
      if (selectedCategoryRef.current !== null) {
        setSelectedCategory(null);
        selectedCategoryRef.current = null;
        return true;
      }
      if (activeTabRef.current !== "dashboard") {
        setActiveTab("dashboard");
        activeTabRef.current = "dashboard";
        return true;
      }
      return false;
    });

    const interval = setInterval(() => {
      fetchOrders();
      setLastUpdated(new Date());
    }, 30000);

    return () => {
      backHandler.remove();
      clearInterval(interval);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount (sets up back handler + polling)
  }, []);

  // Someone logged in as a shop / customer in another tab of this browser: that ends the Admin login here.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const onStorage = (e) => {
      if (e.key !== "kadai_admin" || e.newValue) return;
      showAlert("Logged out of Admin", "Admin was logged out in another tab of this browser. Please log in again.");
      router.replace(/"isStaff":true/.test(e.oldValue || "") ? "/staff-login" : "/admin-login");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [router]);

  const loadAdminInfo = async () => {
    try {
      const saved = await AsyncStorage.getItem("kadai_admin");
      // No admin login (or an old login without a token): go to the login page.
      // The data itself is protected by Firestore rules; this just avoids an empty screen.
      if (!saved || !(await hasValidSession())) {
        await AsyncStorage.removeItem("kadai_admin");
        router.replace(/"isStaff":true/.test(saved || "") ? "/staff-login" : "/admin-login");
        return;
      }
      const info = JSON.parse(saved);
      if (info.isStaff) {
        // Staff: re-read their access each time Admin opens, so the owner's changes apply straight away.
        const rec = await fetchMyStaffRecord(info.uid).catch(() => null);
        if (!rec || !rec.active) {
          await AsyncStorage.removeItem("kadai_admin");
          showAlert("No access", "Your staff login is turned off or removed. Please contact the shop owner.");
          router.replace("/staff-login");
          return;
        }
        const updated = { ...info, displayName: rec.name, role: rec.role, perms: rec.perms };
        await AsyncStorage.setItem("kadai_admin", JSON.stringify(updated));
        setAdminInfo(updated);
        const tabPerms = rec.perms.filter((k) => STAFF_PERMS.some((p) => p.key === k));
        if (!tabPerms.includes(activeTabRef.current)) setActiveTab(tabPerms[0] || "account");
        return;
      }
      setAdminInfo(info);
    } catch {}
  };

  const loadAll = async () => {
    setLoading(true);
    await Promise.all([fetchOrders(), fetchAdminProducts(), fetchCustomers(), fetchProductRatings()]);
    setLoading(false);
  };



  // Sync refs with state
  useEffect(() => { selectedStatusRef.current = selectedStatus; }, [selectedStatus]);
  useEffect(() => { selectedCategoryRef.current = selectedCategory; }, [selectedCategory]);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => {
    if (activeTab === "customers" && adminInfo && !adminInfo.isStaff) fetchBooks().then(setCreditBooks).catch(() => {});
  }, [activeTab, adminInfo]);
  // Reports -> Day by day: credit book purchases and payments (owner only - the books are private)
  useEffect(() => {
    if (activeTab !== "report" || menuKey !== "report-days" || !adminInfo || adminInfo.isStaff) return;
    let alive = true;
    fetchBooks()
      .then(async (books) => {
        const lists = await Promise.all(books.map((b) => fetchEntries(b.uid).then((es) => es.map((e) => ({ ...e, uid: b.uid, name: b.name || b.phone || "Family", balance: b.balance })))));
        if (alive) {
          setCreditBooks(books);
          setCreditEntries(lists.flat());
        }
      })
      .catch(() => alive && setCreditEntries([]));
    return () => {
      alive = false;
    };
  }, [activeTab, menuKey, adminInfo]);

  const fetchOrders = async () => {
    try {
      const res = await authFetch(`${BASE_URL}/orders?key=${FIREBASE_API_KEY}`);
      const data = await res.json();
      const docs = data.documents || [];
      docs.sort((a, b) => {
        const timeA = a.fields?.createdAt?.stringValue
          ? new Date(a.fields.createdAt.stringValue).getTime()
          : new Date(a.createTime || 0).getTime();
        const timeB = b.fields?.createdAt?.stringValue
          ? new Date(b.fields.createdAt.stringValue).getTime()
          : new Date(b.createTime || 0).getTime();
        return timeB - timeA;
      });
      setOrders(docs);
      setLastUpdated(new Date());
    } catch {}
  };

  const fetchAdminProducts = async () => {
    try {
      // Load every page (one page holds up to 300 documents).
      const docs = [];
      let pageToken = "";
      do {
        const res = await authFetch(`${BASE_URL}/adminProducts?key=${FIREBASE_API_KEY}&pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`);
        const data = await res.json();
        docs.push(...(data.documents || []));
        pageToken = data.nextPageToken || "";
      } while (pageToken);
      setAdminProducts(docs);
      refreshCatalog(); // keep the shop pages in this browser up to date
    } catch {}
  };

  const fetchCustomers = async () => {
    try {
      const res = await authFetch(`${BASE_URL}/users?key=${FIREBASE_API_KEY}`);
      const data = await res.json();
      setCustomers(data.documents || []);
    } catch {}
  };

  // Delete an order (owner, or staff with Orders + "Can delete"). Firestore rules check this too.
  const deleteOrder = (order) => {
    const f = order.fields || {};
    const no = order.name.split("/").pop().slice(-6).toUpperCase();
    showAlert("Remove order?", `Order #${no} - ${f.name?.stringValue || ""} - Rs.${f.total?.integerValue || 0}\n\nIt goes to the 🗑 Bin and disappears from reports. Only the owner can restore it or delete it for good.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            await moveToBin({ kind: "Order", label: `#${no} · ${f.name?.stringValue || ""} · ₹${f.total?.integerValue || 0}`, paths: [order.name] });
            setOrders((list) => list.filter((o) => o.name !== order.name));
          } catch (e) {
            showAlert("Could not remove", e.message || "You may not have permission to remove orders.");
          }
        },
      },
    ]);
  };

  // Delete a customer's profile and free their mobile number. (Their login itself can only be
  // removed in the Firebase console - deleting it from here needs a paid server.) Orders are kept.
  const deleteCustomer = (customer) => {
    const f = customer.fields || {};
    const label = f.displayName?.stringValue || f.email?.stringValue || "this customer";
    showAlert("Remove customer?", `${label}\n\nTheir profile, saved addresses and mobile number link go to the 🗑 Bin. Their past orders stay in Orders.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            const mobile = String(f.phone?.stringValue || "").replace(/\D/g, "").slice(-10);
            await moveToBin({ kind: "Buyer", label, paths: [customer.name, ...(mobile.length === 10 ? [`phoneIndex/${mobile}`] : [])] });
            setCustomers((list) => list.filter((c) => c.name !== customer.name));
          } catch (e) {
            showAlert("Could not remove", e.message || "You may not have permission to remove customers.");
          }
        },
      },
    ]);
  };

  const fetchProductRatings = async () => {
    try {
      const res = await authFetch(`${BASE_URL}/productRatings?key=${FIREBASE_API_KEY}`);
      const data = await res.json();
      setProductRatings(data.documents || []);
    } catch {}
  };

  const getProductSalesCount = (productName) => {
    let count = 0;
    orders.forEach(o => {
      try {
        const items = JSON.parse(o.fields?.items?.stringValue || "[]");
        items.forEach(item => {
          if (item.name === productName) count += (item.qty || 1);
        });
      } catch {}
    });
    return count;
  };

  const getProductRatingInfo = (productName) => {
    const matches = productRatings.filter(r => r.fields?.productName?.stringValue === productName);
    if (matches.length === 0) return { avg: "No ratings", count: 0 };
    const sum = matches.reduce((s, r) => s + (parseInt(r.fields?.rating?.integerValue) || 0), 0);
    const avg = (sum / matches.length).toFixed(1);
    return { avg: avg, count: matches.length };
  };

  // UPI paid straight to the shop: the owner marks the order paid after seeing the UPI alert
  const markOrderPaid = async (orderPath) => {
    try {
      const res = await authFetch(`https://firestore.googleapis.com/v1/${orderPath}?updateMask.fieldPaths=paymentStatus&updateMask.fieldPaths=paidAt&key=${FIREBASE_API_KEY}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { paymentStatus: { stringValue: "paid" }, paidAt: { stringValue: new Date().toISOString() } } }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setOrders((list) => list.map((o) => (o.name === orderPath ? { ...o, fields: { ...o.fields, paymentStatus: { stringValue: "paid" } } } : o)));
    } catch (e) {
      showAlert("Could not mark as paid", e.message);
    }
  };

  const updateOrderStatus = async (orderPath, newStatus) => {
    try {
      // accepting one of our own orders counts its products' stock down (once - "stockCounted")
      // (read fresh: it may have been accepted or cancelled on another phone)
      const now = await authFetch(`https://firestore.googleapis.com/v1/${orderPath}?key=${FIREBASE_API_KEY}`);
      if (!now.ok) throw new Error(`Error ${now.status}`);
      const ord = await now.json();
      const back = ord.fields?.stockBack?.booleanValue === true;
      const taken = takenOf({ stockTaken: ord.fields?.stockTaken?.stringValue });
      const ours = !ord.fields?.shopId?.stringValue;
      // opened again after a cancel: what was put back is taken again (also for a shop's order)
      const again = newStatus !== "Cancelled" && back && taken.length > 0;
      const countStock = again || (newStatus === "Processing" && ours && !ord.fields?.stockCounted?.booleanValue);
      const giveBack = newStatus === "Cancelled" && taken.length > 0 && !back;
      const items = (() => { try { return JSON.parse(ord.fields?.items?.stringValue || "[]"); } catch { return []; } })();
      // accepting a "Credit book" order adds it to the family's credit book (once - "creditRecorded")
      const addCredit = newStatus === "Processing" && ord && ord.fields?.paymentMethod?.stringValue === CREDIT_METHOD && !ord.fields?.creditRecorded?.booleanValue;
      // ⭐ loyalty: points earned (and points used) settle when we accept our own order; a cancel gives them back
      const uidOf = ord?.fields?.userId?.stringValue;
      const ourOrder = ord && !ord.fields?.shopId?.stringValue && uidOf;
      const settlePoints = newStatus === "Processing" && ourOrder && !ord.fields?.pointsDone?.booleanValue;
      const undoPoints = newStatus === "Cancelled" && ourOrder && ord.fields?.pointsDone?.booleanValue;
      const earned = settlePoints ? pointsEarned((parseInt(ord.fields?.total?.integerValue) || 0), storeSettings) : 0;
      const used = parseInt(ord?.fields?.pointsUsed?.integerValue) || 0;
      const fields = {
        status: { stringValue: newStatus },
        ...(countStock && ours ? { stockCounted: { booleanValue: true } } : {}),
        ...(addCredit ? { creditRecorded: { booleanValue: true } } : {}),
        ...(settlePoints ? { pointsDone: { booleanValue: true }, pointsEarned: { integerValue: String(earned) } } : {}),
        ...(undoPoints ? { pointsDone: { booleanValue: false } } : {}),
      };
      // the status and the stock are saved together; staff who may not change that stock: only the status
      let stockDone = countStock || giveBack;
      const plainSave = async (f) => {
        const mask = [...Object.keys(f).map((k) => `updateMask.fieldPaths=${k}`), `currentDocument.updateTime=${encodeURIComponent(ord.updateTime)}`].join("&");
        const r = await authFetch(`https://firestore.googleapis.com/v1/${orderPath}?${mask}&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: f }) });
        if (!r.ok) throw Object.assign(new Error(`Error ${r.status}`), { status: r.status });
      };
      try {
        if (countStock) await takeStock(orderPath, { ...fields, ...(again ? { stockBack: { booleanValue: false } } : {}) }, again ? taken : kvSold(items, everyProduct), ord.updateTime);
        else if (giveBack) await giveStockBack(orderPath, fields, taken, ord.updateTime);
        else await plainSave(fields);
      } catch (e) {
        if (e.status !== 403 || !stockDone || ord.fields?.status?.stringValue === newStatus) throw e;
        stockDone = false;
        await plainSave({ ...fields, ...(countStock && !again ? { stockTaken: { stringValue: "[]" } } : {}) });
      }
      const res = { ok: true };
      if (res.ok && settlePoints && earned - used !== 0) await changePoints(uidOf, earned - used).catch(() => {});
      if (res.ok && undoPoints) {
        const back = used - (parseInt(ord.fields?.pointsEarned?.integerValue) || 0);
        if (back) await changePoints(uidOf, back).catch(() => {});
      }
      if (res.ok && addCredit) {
        await addEntry(ord.fields.userId.stringValue, { type: "purchase", amount: parseInt(ord.fields?.total?.integerValue) || 0, orderId: orderPath.split("/").pop() }).catch((e) => showAlert("Credit book", `Could not add to the credit book: ${e.message}`));
      }
      if (giveBack && stockDone && ours) refreshCatalog();
      if (countStock && stockDone && ours) {
        refreshCatalog();
        // ⚠️ low-stock alert: items of this order that are now at or below their alert level
        const byId = new Map(everyProduct.map((p) => [p.id, p]));
        const sold = {};
        items.forEach((it) => (it.comboItems || [{ productId: it.productId || String(it.id).split("__")[0], qty: 1 }]).forEach((c) => (sold[c.productId] = (sold[c.productId] || 0) + (Number(c.qty) || 1) * (Number(it.qty) || 1))));
        const low = Object.entries(sold)
          .map(([id, q]) => ({ p: byId.get(id), left: (byId.get(id)?.stock ?? 100) - q }))
          .filter(({ p, left }) => p?.adminPath && left <= lowLevelOf(p));
        if (low.length) showAlert("⚠️ Low stock", low.map(({ p, left }) => `${p.name}: ${left} left`).join("\n"));
      }
      if (ord.fields?.status?.stringValue !== newStatus) pushOrderStatus(orderPath);
      // accepted before the stock was kept on the order: nobody knows what was taken off
      const check = newStatus === "Cancelled" && !["Placed", "Cancelled"].includes(ord.fields?.status?.stringValue) && !ord.fields?.stockTaken;
      showAlert("Updated!", `Status: ${newStatus}${giveBack ? (stockDone ? "\nThe stock was put back." : "\nThe stock was NOT put back. Ask the owner to tap 'Put stock back' on this order.") : ""}${check ? `\nCheck the stock of these items:\n${items.map((i) => `${i.qty} × ${i.name}`).join("\n")}` : ""}`);
      fetchOrders();
    } catch (e) {
      showAlert("Error", [400, 409].includes(e.status) ? "This order was changed by someone else just now. Please try again." : "Could not update the order. Please try again.");
      fetchOrders();
    }
  };

  const addProduct = async () => {
    if (!newProduct.name || !newProduct.price) { showAlert("Error", "Name and price required!"); return; }
    if (!newProduct.category) { showAlert("Error", "Please choose a category."); return; }
    try {
      const res = await authFetch(`${BASE_URL}/adminProducts?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: {
            name: { stringValue: newProduct.name },
            nameTa: { stringValue: newProduct.nameTa || "" },
            price: { stringValue: newProduct.price },
            unit: { stringValue: newProduct.unit },
            category: { stringValue: newProduct.category },
            emoji: { stringValue: newProduct.emoji || "🛒" },
            stock: { integerValue: toStock(newProduct.stock) },
            ...(newProduct.mrp ? { mrp: { stringValue: newProduct.mrp } } : {}),
          }
        }),
      });
      if (!res.ok) { showAlert("Error", "Could not add the product. Make sure you are logged in as admin."); return; }
      showAlert("Success!", "Product added!");
      setShowAddProduct(false);
      setNewProduct({ name: "", nameTa: "", price: "", mrp: "", unit: "", category: "", emoji: "", stock: "100" });
      fetchAdminProducts();
    } catch { showAlert("Error", "Failed!"); }
  };

  // inline = edit inside the Product Details screen (no separate edit screen)
  const openEditProduct = (product, inline = false) => {
    setEditingProduct(product);
    setEditForm({
      name: product.name || "",
      nameTa: product.nameTa || "",
      price: String(product.price || ""),
      mrp: String(product.mrp || ""),
      unit: product.unit || "",
      category: product.category || "",
      emoji: product.emoji || "",
      stock: String(product.stock ?? 100),
    });
    if (inline) setDetailEditing(true);
    else setShowEditProduct(true);
  };

  // Saves editForm for editingProduct. Returns true when saved.
  const saveEditProduct = async () => {
    if (!editForm.name || !editForm.price) { showAlert("Error", "Name and price required!"); return false; }
    try {
      const price = String(editForm.price).replace(/[^\d.]/g, "");
      const mrp = String(editForm.mrp || "").replace(/[^\d.]/g, "");
      const fields = {
        name: { stringValue: editForm.name.trim() },
        nameTa: { stringValue: (editForm.nameTa || "").trim() },
        price: { stringValue: price },
        mrp: { stringValue: Number(mrp) > Number(price) ? mrp : "" },
        unit: { stringValue: editForm.unit },
        category: { stringValue: editForm.category },
        emoji: { stringValue: editForm.emoji || "🛒" },
      };
      // the stock only when it was changed here (or for a first record), so an order accepted meanwhile still counts
      if (!editingProduct.path || editForm.stock !== String(editingProduct.stock ?? 100)) fields.stock = { integerValue: toStock(editForm.stock) };
      // Built-in product: one fixed record per product (base_<id>), created on first save, updated after.
      let docPath;
      if (editingProduct.path) {
        const parts = editingProduct.path.split("/documents/");
        docPath = parts.length > 1 ? parts[1] : editingProduct.path;
      } else {
        docPath = `adminProducts/base_${editingProduct.id}`;
        fields.baseId = { stringValue: editingProduct.id };
      }
      const mask = Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join("&");
      const res = await authFetch(`${BASE_URL}/${docPath}?${mask}&key=${FIREBASE_API_KEY}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
      });
      if (!res.ok) { showAlert("Error", "Failed to save! Make sure you are logged in as admin."); return false; }
      setShowEditProduct(false);
      await fetchAdminProducts();
      return true;
    } catch (err) { showAlert("Error", err.message); return false; }
  };

  // Active = shown on the website; Inactive = hidden from customers (kept in admin, can be turned back on).
  const setProductActive = async (product, active) => {
    setTogglingId(product.id);
    try {
      const fields = { hidden: { booleanValue: !active }, name: { stringValue: product.name } };
      let docPath;
      if (product.path) {
        const parts = product.path.split("/documents/");
        docPath = parts.length > 1 ? parts[1] : product.path;
      } else {
        docPath = `adminProducts/base_${product.id}`; // first change to a built-in product
        fields.baseId = { stringValue: product.id };
      }
      const mask = Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join("&");
      const res = await authFetch(`${BASE_URL}/${docPath}?${mask}&key=${FIREBASE_API_KEY}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
      });
      if (!res.ok) {
        showAlert("Error", "Could not change the product. Make sure you are logged in as admin.");
        return;
      }
      if (viewingProduct?.id === product.id) setViewingProduct((p) => ({ ...p, hidden: !active }));
      await fetchAdminProducts();
    } catch (err) {
      showAlert("Error", err.message);
    } finally {
      setTogglingId(null);
    }
  };

  // Inline edit in the Product Details screen: save, then show the new values.
  const saveInlineEdit = async () => {
    const ok = await saveEditProduct();
    if (!ok) return;
    setViewingProduct((p) => ({
      ...p,
      ...editForm,
      stock: parseInt(toStock(editForm.stock), 10),
      isBuiltIn: false,
      samplePrice: false,
      path: p.path || `projects/kadai-veedhi/databases/(default)/documents/adminProducts/base_${p.id}`,
    }));
    setDetailEditing(false);
    showAlert("Saved ✓", "Product updated on the website.");
  };

  // Remove: products you added move to the 🗑 Bin (their photo stays for Restore); built-in products get
  // deleted = true (hidden everywhere) and show in the Bin too. Only the owner restores or deletes for good.
  const deleteProduct = (product) => {
    const own = product.source === "admin";
    showAlert(
      "Remove product",
      `Remove "${product.name}"? It will be removed from the website and go to the 🗑 Bin. Only the owner can restore it or delete it for good.`,
      [
        { text: "Cancel" },
        { text: "Remove", style: "destructive", onPress: async () => {
          try {
            if (own) {
              await moveToBin({ kind: "Product", label: product.name, paths: [product.path] });
            } else {
              const res = await patchProductFields(product, { deleted: { booleanValue: true } });
              if (!res.ok) { showAlert("Error", "Could not remove. Make sure you are logged in."); return; }
            }
            setShowProductDetail(false);
            await fetchAdminProducts();
            showAlert("Removed", `"${product.name}" was removed from the website and is in the 🗑 Bin.`);
          } catch (err) { showAlert("Error", err.message); }
        }},
      ],
    );
  };

  // PATCH only the given fields on the product's admin record (creates base_<id> for built-in products).
  const patchProductFields = (product, extra) => {
    const fields = { ...extra, name: { stringValue: product.name } };
    let docPath;
    if (product.path) {
      const parts = product.path.split("/documents/");
      docPath = parts.length > 1 ? parts[1] : product.path;
    } else {
      docPath = `adminProducts/base_${product.id}`;
      fields.baseId = { stringValue: product.id };
    }
    const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
    return authFetch(`${BASE_URL}/${docPath}?${mask}&key=${FIREBASE_API_KEY}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields }),
    });
  };

  const uploadPhoto = async (product) => {
    try {
      const data = await pickPhotoWeb();
      if (!data) return;
      setPhotoBusy(true);
      await saveProductPhoto(product, data);
      await fetchAdminProducts();
      setViewingProduct((p) => (p && p.id === product.id ? { ...p, imageV: String(Date.now()), path: p.path || `projects/kadai-veedhi/databases/(default)/documents/adminProducts/base_${p.id}` } : p));
      showAlert("Photo saved ✓", "The new photo now shows on the website.");
    } catch (err) {
      showAlert("Photo", err.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = (product) => {
    showAlert("Remove photo", "Remove the uploaded photo? The old photo (or emoji) will show again.", [
      { text: "Cancel" },
      { text: "Remove", style: "destructive", onPress: async () => {
        try {
          setPhotoBusy(true);
          await removeProductPhoto(product);
          await fetchAdminProducts();
          setViewingProduct((p) => (p && p.id === product.id ? { ...p, imageV: "" } : p));
        } catch (err) { showAlert("Error", err.message); } finally { setPhotoBusy(false); }
      }},
    ]);
  };

  // Header "← Back": closes the open sub-screen first (category / order list), then goes to the
  // first tab, then leaves Admin for the previous page (or the shop home page).
  const adminBack = () => {
    if (showCreateProduct) { setShowCreateProduct(false); return; }
    if (selectedCategory) { setSelectedCategory(null); setProductSearch(""); return; }
    if (selectedStatus) { setSelectedStatus(null); return; }
    const first = tabs[0]?.key;
    if (first && activeTab !== first) { setActiveTab(first); return; }
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const handleLogout = () => {
    showAlert("Logout", "Are you sure you want to logout?", [
      { text: "Cancel" },
      { text: "Logout", style: "destructive", onPress: async () => {
        await AsyncStorage.removeItem("kadai_admin");
        router.replace("/(tabs)");
      }},
    ]);
  };

  const getTotalRevenue = () => orders.reduce((sum, o) => sum + (parseInt(o.fields?.total?.integerValue) || 0), 0);

  const getStatusColor = (s) => ({ Placed: "#FFF3CD", Processing: "#CCE5FF", "Out for Delivery": "#D4EDDA", Delivered: "#D4EDDA", Cancelled: "#F8D7DA" }[s] || "#FFF3CD");
  const getStatusTextColor = (s) => ({ Placed: "#856404", Processing: "#004085", "Out for Delivery": "#155724", Delivered: "#155724", Cancelled: "#721C24" }[s] || "#856404");
  const getStockColor = (stock) => stock <= 0 ? "#F8D7DA" : stock <= 10 ? "#FFF3CD" : "#D4EDDA";
  const getStockTextColor = (stock) => stock <= 0 ? "#721C24" : stock <= 10 ? "#856404" : "#155724";
  const getStockLabel = (stock) => stock <= 0 ? "Out of Stock" : stock <= 10 ? "Low Stock" : "In Stock";

  // Same catalogue the shop shows: built-in products with admin changes applied, plus admin-added products.
  const everyProduct = mergeCatalog(adminProducts.map(parseAdminDoc), { includeHidden: true }).map((p) => ({
    ...p,
    isBuiltIn: p.source === "builtin",
    path: p.adminPath,
  }));
  const allProducts = everyProduct.filter((p) => !p.deleted);
  const deletedProducts = everyProduct.filter((p) => p.deleted && !p.gone);

  const categoryCounts = {};
  allProducts.forEach(p => { if (p.category) categoryCounts[p.category] = (categoryCounts[p.category] || 0) + 1; });

  // Products tab filters (status / stock / price check / photo) + search
  const productPasses = (p) => {
    if (prodStatus === "active" && p.hidden) return false;
    if (prodStatus === "inactive" && !p.hidden) return false;
    if (stockFilter === "low" && !(p.stock <= 10 && p.stock > 0)) return false;
    if (stockFilter === "out" && !(p.stock <= 0)) return false;
    if (prodCheck && !(p.samplePrice && p.source === "builtin")) return false;
    const hasPhoto = !!(p.imageV || photoFor(p));
    if (prodPhoto === "with" && !hasPhoto) return false;
    if (prodPhoto === "without" && hasPhoto) return false;
    return true;
  };
  const productMatches = (p) => {
    const q = productSearch.trim().toLowerCase();
    return !q || p.name?.toLowerCase().includes(q) || (p.nameTa || "").includes(productSearch.trim()) || (p.id || "").toLowerCase() === q;
  };
  const productFiltersOn = prodStatus !== "all" || stockFilter !== "all" || prodCheck || prodPhoto !== "all";
  const clearProductFilters = () => { setProdStatus("all"); setStockFilter("all"); setProdCheck(false); setProdPhoto("all"); setProductSearch(""); };
  const productFilterChips = (
    <>
      <FRow label="Show:">
        {[["all", "All"], ["active", "● Active"], ["inactive", "○ Inactive"]].map(([k, l]) => <FChip key={k} label={l} active={prodStatus === k} onPress={() => setProdStatus(k)} />)}
      </FRow>
      <FRow label="Stock:">
        {[["all", "All"], ["low", "Low (≤10)"], ["out", "Out of stock"]].map(([k, l]) => <FChip key={k} label={l} active={stockFilter === k} color="#856404" onPress={() => setStockFilter(k)} />)}
      </FRow>
      <FRow label="Other:">
        <FChip label="⚠ Price to check" active={prodCheck} color="#C4622D" onPress={() => setProdCheck(!prodCheck)} />
        {[["with", "📷 With photo"], ["without", "No photo"]].map(([k, l]) => <FChip key={k} label={l} active={prodPhoto === k} color="#004085" onPress={() => setProdPhoto(prodPhoto === k ? "all" : k)} />)}
      </FRow>
    </>
  );

  // Super Admin = the owner (everything). Staff: only what was ticked for them (firestore.rules checks the same).
  // (Shop owners are the Admins of their own shops - shop screen, /shop-login.)
  const isOwner = !!adminInfo && !adminInfo.isStaff;
  const access = accessOf(adminInfo);
  const canEdit = access.edit;
  const canDelete = access.del;
  // Master -> Suppliers: owner everything; staff with Products + 'edit' add / change (rules: staffCan('products','edit'))
  const supEdit = isOwner || (canEdit && (adminInfo?.perms || []).includes("products"));
  const allTabs = [
    { key: "dashboard", emoji: "📊", label: "Dashboard" },
    { key: "orders", emoji: "📦", label: "Orders" },
    { key: "products", emoji: "🛍️", label: "Products" },
    { key: "prices", emoji: "💰", label: "Prices" },
    { key: "combos", emoji: "🎁", label: "Combos" },
    { key: "master", emoji: "🗂️", label: "Master", perm: "products" },
    { key: "customers", emoji: "👥", label: "Users" },
    { key: "report", emoji: "📈", label: "Report" },
    // partner-shop orders Kadai Veedhi delivers (staff with the Orders tab see it too)
    { key: "pickups", emoji: "🚚", label: "Deliveries", perm: "orders" },
    { key: "lists", emoji: "📝", label: "Lists", perm: "orders" },
    { key: "credit", emoji: "📒", label: "Credit", ownerOnly: true },
    { key: "shops", emoji: "🏪", label: "Shops", ownerOnly: true },
    { key: "store", emoji: "⚙️", label: "Store", ownerOnly: true },
    { key: "staff", emoji: "🧑‍💼", label: "Staff", ownerOnly: true },
    { key: "riders", emoji: "🛵", label: "Riders", ownerOnly: true },
    { key: "gst", emoji: "🧾", label: "GST rates", ownerOnly: true },
    { key: "shoptypes", emoji: "🏬", label: "Shop types", ownerOnly: true },
    { key: "suppliers", emoji: "📇", label: "Suppliers", perm: "products" },
    { key: "roles", emoji: "🔑", label: "User roles", ownerOnly: true },
    { key: "bin", emoji: "🗑", label: "Bin", ownerOnly: true, superOnly: true },
    { key: "shopsales", emoji: "📈", label: "Sales by shop", ownerOnly: true },
    { key: "server", emoji: "🖥️", label: "Server", ownerOnly: true, superOnly: true },
    { key: "account", emoji: isOwner || !adminInfo ? "👑" : "🙂", label: isOwner || !adminInfo ? "Admin" : "Me" },
  ];
  // Owner sees every tab; staff see only the tabs the owner ticked for them (+ their own account tab).
  const tabs = !adminInfo
    ? []
    : isOwner
      ? allTabs
      : allTabs.filter((t) => t.key === "account" || (!t.ownerOnly && (adminInfo.perms || []).includes(t.perm || t.key)));
  const canSee = (key) => tabs.some((t) => t.key === key);

  const renderDashboard = () => {
    const nowD = new Date();
    const DASH = [
      { key: "all", label: "All time", test: () => true },
      { key: "today", label: "Today", test: (t) => t.toDateString() === nowD.toDateString() },
      { key: "week", label: "Last 7 days", test: (t) => t >= new Date(nowD - 7 * 86400000) },
      { key: "month", label: "This month", test: (t) => t.getMonth() === nowD.getMonth() && t.getFullYear() === nowD.getFullYear() },
    ];
    const dTest = DASH.find((x) => x.key === dashRange)?.test || (() => true);
    const dOrders = orders.filter((o) => dTest(new Date(o.fields?.createdAt?.stringValue || o.createTime || 0)));
    const dRevenue = dOrders.reduce((sum, o) => sum + (parseInt(o.fields?.total?.integerValue) || 0), 0);
    return (
    <ScrollView showsVerticalScrollIndicator={false}>
      {isOwner ? <ShopsDashboard orders={orders} /> : null}
      <LowStockPanel products={everyProduct} onSaved={fetchAdminProducts} canEdit={canEdit} canAddSupplier={supEdit} />
      <ExpiryPanel products={everyProduct} onSaved={fetchAdminProducts} canEdit={canEdit} />
      <MonthTopSellers orders={orders} products={allProducts} onMore={canSee("report") ? () => { setMenuKey("report"); setActiveTab("report"); } : null} />
      <Text style={styles.sectionTitle}>📊 Overview</Text>
      <FilterPanel active={dashRange !== "all"} onClear={() => setDashRange("all")} count={dOrders.length} noun="orders in this period">
        <FRow label="Period:">
          {DASH.map((x) => <FChip key={x.key} label={x.label} active={dashRange === x.key} onPress={() => setDashRange(x.key)} />)}
        </FRow>
      </FilterPanel>
      <View style={styles.statsGrid}>
        <View style={[styles.statCard, { backgroundColor: "#E5FFE5" }]}>
          <Text style={styles.statEmoji}>📦</Text>
          <Text style={styles.statNumber}>{dOrders.length}</Text>
          <Text style={styles.statLabel}>Total Orders</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#FFF3CD" }]}>
          <Text style={styles.statEmoji}>🆕</Text>
          <Text style={styles.statNumber}>{dOrders.filter(o => o.fields?.status?.stringValue === "Placed").length}</Text>
          <Text style={styles.statLabel}>New Orders</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#CCE5FF" }]}>
          <Text style={styles.statEmoji}>🚚</Text>
          <Text style={styles.statNumber}>{dOrders.filter(o => o.fields?.status?.stringValue === "Out for Delivery").length}</Text>
          <Text style={styles.statLabel}>On Delivery</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#D4EDDA" }]}>
          <Text style={styles.statEmoji}>✅</Text>
          <Text style={styles.statNumber}>{dOrders.filter(o => o.fields?.status?.stringValue === "Delivered").length}</Text>
          <Text style={styles.statLabel}>Delivered</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#F8D7DA" }]}>
          <Text style={styles.statEmoji}>❌</Text>
          <Text style={styles.statNumber}>{dOrders.filter(o => o.fields?.status?.stringValue === "Cancelled").length}</Text>
          <Text style={styles.statLabel}>Cancelled</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#E8D5FF" }]}>
          <Text style={styles.statEmoji}>👥</Text>
          <Text style={styles.statNumber}>{customers.length}</Text>
          <Text style={styles.statLabel}>Customers</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#FFE5CC" }]}>
          <Text style={styles.statEmoji}>🛍️</Text>
          <Text style={styles.statNumber}>{allProducts.length}</Text>
          <Text style={styles.statLabel}>Products</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#E5FFE5" }]}>
          <Text style={styles.statEmoji}>💰</Text>
          <Text style={styles.statNumber}>Rs.{dRevenue}</Text>
          <Text style={styles.statLabel}>Revenue</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>🕐 Recent Orders</Text>
      {dOrders.slice(0, 5).map((order, index) => {
        const fields = order.fields || {};
        const status = fields.status?.stringValue || "Placed";
        return (
          <View key={index} style={styles.recentCard}>
            <View style={styles.orderTop}>
              <Text style={styles.customerName}>{fields.name?.stringValue || "Customer"}</Text>
              <View style={[styles.statusBadge, { backgroundColor: getStatusColor(status) }]}>
                <Text style={[styles.statusText, { color: getStatusTextColor(status) }]}>{status}</Text>
              </View>
            </View>
            <Text style={styles.orderTotal}>Rs.{fields.total?.integerValue || 0} | {fields.selectedSlot?.stringValue || ""}</Text>
          </View>
        );
      })}
      <View style={{ height: 100 }} />
    </ScrollView>
    );
  };

  const renderOrders = () => {
    // ----- filters: search (order no / name / phone / address), date, payment method -----
    const orderTime = (o) => new Date(o.fields?.createdAt?.stringValue || o.createTime || 0);
    const now = new Date();
    const DATES = [
      { key: "all", label: "All dates", test: () => true },
      { key: "today", label: "Today", test: (d) => d.toDateString() === now.toDateString() },
      { key: "yesterday", label: "Yesterday", test: (d) => d.toDateString() === new Date(now - 86400000).toDateString() },
      { key: "week", label: "Last 7 days", test: (d) => d >= new Date(now - 7 * 86400000) },
      { key: "month", label: "This month", test: (d) => d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() },
    ];
    const payMethods = [...new Set(orders.map((o) => o.fields?.paymentMethod?.stringValue).filter(Boolean))];
    const oq = orderSearch.trim().toLowerCase().replace(/^#/, "");
    const dateTest = DATES.find((d) => d.key === orderDate)?.test || (() => true);
    const shownOrders = orders.filter((o) => {
      const f = o.fields || {};
      const id = (o.name || "").split("/").pop().toLowerCase();
      if (!dateTest(orderTime(o))) return false;
      if (orderPay !== "all" && f.paymentMethod?.stringValue !== orderPay) return false;
      if (!oq) return true;
      return [id, f.name?.stringValue, f.phone?.stringValue, f.address?.stringValue, f.email?.stringValue]
        .some((v) => (v || "").toLowerCase().includes(oq));
    });
    const ordersFiltered = !!oq || orderDate !== "all" || orderPay !== "all";
    const clearOrderFilters = () => { setOrderSearch(""); setOrderDate("all"); setOrderPay("all"); };
    const orderFilterPanel = (
      <FilterPanel active={ordersFiltered} onClear={clearOrderFilters} count={shownOrders.length} noun="orders">
        <FSearch value={orderSearch} onChange={setOrderSearch} placeholder="Search order no, customer name, phone or address" />
        <FRow label="Date:">
          {DATES.map((d) => <FChip key={d.key} label={d.label} active={orderDate === d.key} onPress={() => setOrderDate(d.key)} />)}
        </FRow>
        {payMethods.length > 1 ? (
          <FRow label="Payment:">
            <FChip label="All" active={orderPay === "all"} onPress={() => setOrderPay("all")} />
            {payMethods.map((m) => <FChip key={m} label={m} active={orderPay === m} onPress={() => setOrderPay(m)} />)}
          </FRow>
        ) : null}
      </FilterPanel>
    );

    const categorized = {
      Placed: shownOrders.filter(o => o.fields?.status?.stringValue === "Placed"),
      Processing: shownOrders.filter(o => o.fields?.status?.stringValue === "Processing"),
      "Out for Delivery": shownOrders.filter(o => o.fields?.status?.stringValue === "Out for Delivery"),
      Delivered: shownOrders.filter(o => o.fields?.status?.stringValue === "Delivered"),
      Cancelled: shownOrders.filter(o => o.fields?.status?.stringValue === "Cancelled"),
    };

    const sections = [
      { key: "Placed", label: "New Orders", emoji: "🆕", color: "#FFF3CD", textColor: "#856404" },
      { key: "Processing", label: "Processing", emoji: "⚙️", color: "#CCE5FF", textColor: "#004085" },
      { key: "Out for Delivery", label: "Out for Delivery", emoji: "🚚", color: "#D4EDDA", textColor: "#155724" },
      { key: "Delivered", label: "Delivered", emoji: "✅", color: "#D4EDDA", textColor: "#155724" },
      { key: "Cancelled", label: "Cancelled", emoji: "❌", color: "#F8D7DA", textColor: "#721C24" },
    ];

    const renderOrderCard = (order, index) => {
              const fields = order.fields || {};
              const status = fields.status?.stringValue || "Placed";
              const orderId = (order.name || "").split("/").pop();
              return (
                <View key={index} style={styles.orderCard}>
                  <View style={styles.orderTop}>
                    <View>
                      <Text style={styles.orderId}>#{orderId.slice(-6)}</Text>
                      <Text style={styles.orderTime}>
                        {fields.createdAt?.stringValue
                          ? new Date(fields.createdAt.stringValue).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })
                          : "📅 " + new Date(order.createTime || Date.now()).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true })}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: getStatusColor(status) }]}>
                      <Text style={[styles.statusText, { color: getStatusTextColor(status) }]}>{status}</Text>
                    </View>
                  </View>
                  <Text style={styles.customerName}>{fields.name?.stringValue}</Text>
                  <Text style={styles.customerPhone}>{fields.phone?.stringValue}</Text>
                  {fields.fulfilment?.stringValue === "pickup" ? (
                    <Text style={{ color: "#8A5A00", fontWeight: "800", marginTop: 2 }}>
                      🛍️ TICK & PICK - the customer collects from the shop
                      {Number(fields.advanceAmount?.integerValue) > 0 ? ` · 🌓 advance ₹${fields.advanceAmount.integerValue}, ₹${fields.balanceDue?.integerValue || 0} at the shop${fields.paymentStatus?.stringValue === "advance" ? " (advance received)" : ""}` : ""}
                    </Text>
                  ) : null}
                  {fields.priceCheck?.stringValue === "warn" ? (
                    <Text nativeID={`price-warn-${order.name.split("/").pop()}`} style={{ color: "#B3261E", fontWeight: "800", marginTop: 2 }}>
                      ⚠️ Price check: {fields.priceNote?.stringValue || "prices differ from the price list"}
                    </Text>
                  ) : fields.priceCheck?.stringValue === "ok" ? (
                    <Text style={{ color: "#2E7D32", fontSize: 12, marginTop: 2 }}>✓ Prices checked</Text>
                  ) : null}
                  {fields.shopId?.stringValue ? (
                    <Text style={{ color: "#004085", fontWeight: "700", marginTop: 2 }}>
                      🏪 {fields.shopName?.stringValue || "Partner shop"} · {fields.deliveryBy?.stringValue === "kadai" ? "🚚 Kadai Veedhi to pick up" : "🛵 Shop delivers"}
                    </Text>
                  ) : null}
                  <Text style={styles.customerAddress}>{fields.address?.stringValue}{fields.pincode?.stringValue ? ` - ${fields.pincode.stringValue}` : ""}</Text>
                  <View style={styles.orderLinks}>
                    {fields.phone?.stringValue ? (
                      <TouchableOpacity style={styles.orderLinkBtn} onPress={() => Linking.openURL(`tel:+91${fields.phone.stringValue}`)}>
                        <Text style={styles.orderLinkText}>📞 Call</Text>
                      </TouchableOpacity>
                    ) : null}
                    {fields.phone?.stringValue ? (
                      <TouchableOpacity
                        style={[styles.orderLinkBtn, { borderColor: "#1FA855" }]}
                        onPress={() => {
                          let items = [];
                          try { items = JSON.parse(fields.items?.stringValue || "[]"); } catch {}
                          const text = orderCopyText({
                            id: order.name.split("/").pop(),
                            name: fields.name?.stringValue,
                            phone: fields.phone?.stringValue,
                            address: fields.address?.stringValue,
                            pincode: fields.pincode?.stringValue,
                            slot: fields.selectedSlot?.stringValue,
                            payment: fields.paymentMethod?.stringValue,
                            total: fields.total?.integerValue,
                            deliveryFee: fields.deliveryFee?.integerValue,
                            location: fields.location?.stringValue,
                            items,
                          });
                          Linking.openURL(whatsappLink(`${text}\n\nStatus: ${status}`, fields.phone.stringValue));
                        }}
                      >
                        <Text style={[styles.orderLinkText, { color: "#1FA855" }]}>💬 WhatsApp copy</Text>
                      </TouchableOpacity>
                    ) : null}
                    {fields.phone?.stringValue ? (
                      <TouchableOpacity
                        nativeID={`admin-wa-status-${order.name.split("/").pop()}`}
                        style={[styles.orderLinkBtn, { borderColor: "#1FA855" }]}
                        onPress={() =>
                          Linking.openURL(
                            statusWhatsApp(
                              { id: order.name.split("/").pop(), name: fields.name?.stringValue, phone: fields.phone?.stringValue, total: fields.total?.integerValue, selectedSlot: fields.selectedSlot?.stringValue, fulfilment: fields.fulfilment?.stringValue, status: fields.status?.stringValue },
                              fields.shopName?.stringValue || storeSettings.shopName || "Kadai Veedhi",
                            ),
                          )
                        }
                      >
                        <Text style={[styles.orderLinkText, { color: "#1FA855" }]}>💬 Status on WhatsApp</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      nativeID={`admin-bill-${order.name.split("/").pop()}`}
                      style={[styles.orderLinkBtn, { borderColor: "#1A2E1A" }]}
                      onPress={() => {
                        let items = [];
                        try { items = JSON.parse(fields.items?.stringValue || "[]"); } catch {}
                        const val = (k) => fields[k]?.stringValue ?? fields[k]?.integerValue ?? "";
                        // partner shop's order: its name on the bill; Kadai Veedhi's own: the store details
                        const header = orderHeader({ shopId: val("shopId"), shopName: val("shopName"), gstMode: val("gstMode"), shopGstin: val("shopGstin") }, storeSettings);
                        printBill(orderBill({ id: order.name.split("/").pop(), name: val("name"), phone: val("phone"), address: val("address"), items, total: val("total"), deliveryFee: val("deliveryFee"), paymentMethod: val("paymentMethod"), createdAt: val("createdAt"), status: val("status"), selectedSlot: val("selectedSlot") }, header));
                      }}
                    >
                      <Text style={[styles.orderLinkText, { color: "#1A2E1A" }]}>🧾 Bill</Text>
                    </TouchableOpacity>
                    {fields.phone?.stringValue ? (
                      <TouchableOpacity
                        nativeID={`admin-wa-bill-${order.name.split("/").pop()}`}
                        style={[styles.orderLinkBtn, { borderColor: "#1FA855" }]}
                        onPress={() => {
                          let items = [];
                          try { items = JSON.parse(fields.items?.stringValue || "[]"); } catch {}
                          const val = (k) => fields[k]?.stringValue ?? fields[k]?.integerValue ?? "";
                          const header = orderHeader({ shopId: val("shopId"), shopName: val("shopName"), gstMode: val("gstMode"), shopGstin: val("shopGstin") }, storeSettings);
                          const bill = orderBill({ id: order.name.split("/").pop(), name: val("name"), phone: val("phone"), address: val("address"), items, total: val("total"), deliveryFee: val("deliveryFee"), paymentMethod: val("paymentMethod"), createdAt: val("createdAt"), status: val("status"), selectedSlot: val("selectedSlot") }, header);
                          Linking.openURL(whatsappLink(billText(bill), val("phone")));
                        }}
                      >
                        <Text style={[styles.orderLinkText, { color: "#1FA855" }]}>💬 Bill on WhatsApp</Text>
                      </TouchableOpacity>
                    ) : null}
                    {fields.location?.stringValue ? (
                      <TouchableOpacity
                        style={[styles.orderLinkBtn, { borderColor: "#1A73E8" }]}
                        onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${fields.location.stringValue}`)}
                      >
                        <Text style={[styles.orderLinkText, { color: "#1A73E8" }]}>🗺️ Open in Google Maps</Text>
                      </TouchableOpacity>
                    ) : (
                      <Text style={styles.noPin}>No map pin</Text>
                    )}
                  </View>
                  {fields.cancelledBy?.stringValue === "customer" ? <Text style={styles.cancelledNote}>Cancelled by the customer</Text> : null}
                  {canDelete ? (
                    <TouchableOpacity style={styles.deleteSmall} onPress={() => deleteOrder(order)}>
                      <Text style={styles.deleteSmallText}>🗑 Remove order</Text>
                    </TouchableOpacity>
                  ) : null}
                  <Text style={styles.deliverySlot}>🕐 {fields.selectedSlot?.stringValue}</Text>
                  <Text style={styles.orderTotal}>💰 Rs.{fields.total?.integerValue}{fields.paymentMethod?.stringValue ? `  ·  ${fields.paymentMethod.stringValue}` : ""}{fields.deliveryKm?.doubleValue ? `  ·  📍 ${fields.deliveryKm.doubleValue} km` : ""}</Text>
                  {fields.couponCode?.stringValue || fields.pointsDiscount?.integerValue ? (
                    <Text style={{ color: "#8A5A00", fontWeight: "700" }}>
                      {fields.couponCode?.stringValue ? `🎟️ ${fields.couponCode.stringValue} −₹${fields.couponDiscount?.integerValue || 0}  ` : ""}
                      {fields.pointsDiscount?.integerValue ? `⭐ ${fields.pointsUsed?.integerValue} points −₹${fields.pointsDiscount.integerValue}` : ""}
                    </Text>
                  ) : null}
                  {fields.paymentStatus?.stringValue === "paid" ? (
                    <Text style={{ color: "#1B5E20", fontWeight: "800" }}>✅ Paid</Text>
                  ) : fields.status?.stringValue !== "Cancelled" ? (
                    <TouchableOpacity nativeID={`mark-paid-${order.name.split("/").pop()}`} onPress={() => markOrderPaid(order.name)} style={{ alignSelf: "flex-start", borderWidth: 1, borderColor: "#1B5E20", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, marginTop: 4 }}>
                      <Text style={{ color: "#1B5E20", fontWeight: "700" }}>✅ Mark as paid{/upi/i.test(fields.paymentMethod?.stringValue || "") ? " (check your UPI alert)" : ""}</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={styles.productsToggle}
                    onPress={() => setExpandedOrder(expandedOrder === orderId ? null : orderId)}
                  >
                    <Text style={styles.productsToggleText}>
                      {expandedOrder === orderId ? "▼ Hide Items" : "▶ View Items"}
                    </Text>
                  </TouchableOpacity>

                  {expandedOrder === orderId && (
                    <View style={styles.productsList}>
                      {(() => {
                        try {
                          const items = JSON.parse(fields.items?.stringValue || "[]");
                          return items.length > 0 ? items.map((item, i) => (
                            <View key={i}>
                              <View style={styles.orderedItem}>
                                <Text style={styles.orderedItemEmoji}>{item.emoji || "🛒"}</Text>
                                <Text style={styles.orderedItemName}>{item.name}</Text>
                                <Text style={styles.orderedItemQty}>x{item.qty}</Text>
                                <Text style={styles.orderedItemPrice}>{item.price}</Text>
                              </View>
                              {Array.isArray(item.comboItems)
                                ? item.comboItems.map((c, j) => (
                                    <Text key={j} style={{ fontSize: 12, color: "#555", marginLeft: 34, marginBottom: 2 }}>
                                      • {c.qty * (item.qty || 1)} × {c.name}{c.unit ? ` (${c.unit})` : ""}
                                    </Text>
                                  ))
                                : null}
                            </View>
                          )) : <Text style={styles.noItemsText}>No items</Text>;
                        } catch {
                          return <Text style={styles.noItemsText}>Items unavailable</Text>;
                        }
                      })()}
                    </View>
                  )}

                  {canEdit && needsStockBack({ status, stockBack: fields.stockBack?.booleanValue, stockTaken: fields.stockTaken?.stringValue }) ? (
                    <TouchableOpacity nativeID={`admin-stock-back-${order.name.split("/").pop()}`} style={[styles.actionBtn, styles.actionBtnActive]} onPress={() => updateOrderStatus(order.name, "Cancelled")}>
                      <Text style={[styles.actionBtnText, styles.actionBtnTextActive]}>📦 Put stock back</Text>
                    </TouchableOpacity>
                  ) : null}
                  {canEdit ? (
                  <View style={styles.actionRow}>
                    {["Processing", "Out for Delivery", "Delivered", "Cancelled"].map((s) => (
                      <TouchableOpacity
                        key={s}
                        nativeID={`admin-${s.split(" ")[0]}-${order.name.split("/").pop()}`}
                        style={[styles.actionBtn, status === s && styles.actionBtnActive]}
                        onPress={() => updateOrderStatus(order.name, s)}
                      >
                        <Text style={[styles.actionBtnText, status === s && styles.actionBtnTextActive]}>
                          {s === "Out for Delivery" ? "Delivery" : s}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  ) : (
                    <Text style={styles.viewOnly}>👁 View only - ask the owner to change the status</Text>
                  )}
                </View>
              );
    };

    if (selectedStatus) {
      const section = sections.find(s => s.key === selectedStatus);
      const filteredOrders = categorized[selectedStatus];
      return (
        <ScrollView showsVerticalScrollIndicator={false}>
          <TouchableOpacity style={styles.backBtn} onPress={() => setSelectedStatus(null)}>
            <Text style={styles.backBtnText}>← Back to Overview</Text>
          </TouchableOpacity>
          {orderFilterPanel}

          <View style={[styles.selectedHeader, { backgroundColor: section.color }]}>
            <Text style={styles.selectedHeaderEmoji}>{section.emoji}</Text>
            <Text style={[styles.selectedHeaderTitle, { color: section.textColor }]}>{section.label}</Text>
            <Text style={[styles.selectedHeaderCount, { color: section.textColor }]}>{filteredOrders.length} orders</Text>
          </View>

          {filteredOrders.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyEmoji}>{section.emoji}</Text>
              <Text style={styles.emptyText}>No {section.label} orders!</Text>
            </View>
          ) : (
            filteredOrders.map(renderOrderCard)
          )}
          <View style={{ height: 100 }} />
        </ScrollView>
      );
    }

    return (
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.liveRow}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>Live • {lastUpdated.toLocaleTimeString()}</Text>
          <TouchableOpacity style={styles.refreshSmallBtn} onPress={() => { fetchOrders(); setLastUpdated(new Date()); }}>
            <Text style={styles.refreshSmallBtnText}>🔄 Refresh</Text>
          </TouchableOpacity>
        </View>

        {orderFilterPanel}
        {oq ? (
          <>
            <Text style={styles.sectionTitle}>Search results ({shownOrders.length})</Text>
            {shownOrders.length === 0 ? <Text style={styles.noItemsText}>No orders match.</Text> : shownOrders.slice(0, 50).map(renderOrderCard)}
          </>
        ) : null}
        <Text style={styles.sectionTitle}>Orders Overview</Text>
        <View style={styles.ordersGrid}>
          {sections.map(section => (
            <TouchableOpacity
              key={section.key}
              style={[styles.orderBox, { backgroundColor: section.color }]}
              onPress={() => setSelectedStatus(section.key)}
            >
              <Text style={styles.orderBoxEmoji}>{section.emoji}</Text>
              <Text style={[styles.orderBoxCount, { color: section.textColor }]}>
                {categorized[section.key].length}
              </Text>
              <Text style={[styles.orderBoxLabel, { color: section.textColor }]}>{section.label}</Text>
              <Text style={[styles.orderBoxTap, { color: section.textColor }]}>Tap to view →</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Total Revenue</Text>
        <View style={styles.revenueBox}>
          <Text style={styles.revenueEmoji}>💰</Text>
          <Text style={styles.revenueAmount}>Rs.{getTotalRevenue()}</Text>
          <Text style={styles.revenueLabel}>from {orders.length} orders</Text>
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>
    );
  };

    const renderProducts = () => {
    if (showCreateProduct) {
      return (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <CreateProduct products={allProducts} startCategory={selectedCategory || ""} onAdded={fetchAdminProducts} onClose={() => setShowCreateProduct(false)} />
        </ScrollView>
      );
    }
    const renderProductCard = (product, index) => (
              <TouchableOpacity key={index} style={[styles.productCard, product.hidden && styles.productCardInactive]} onPress={() => { setViewingProduct(product); setDetailEditing(false); setShowProductDetail(true); }}>
                <View style={styles.productRow}>
                  <Text style={styles.productEmoji}>{product.emoji || "🛒"}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.productName}>{product.name}</Text>
                    <Text style={styles.productPrice}>Rs.{product.price} | {product.unit}</Text>
                    {product.samplePrice && product.source === "builtin" ? <Text style={styles.checkPrice}>⚠ Check price (approximate)</Text> : null}
                    {product.hidden ? <Text style={styles.inactiveNote}>Hidden from website</Text> : null}
                    <Text style={styles.productCategory}>{product.category}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 6 }}>
                    <TouchableOpacity
                      style={[styles.activeToggle, product.hidden ? styles.toggleInactive : styles.toggleActive, togglingId === product.id && { opacity: 0.5 }]}
                      onPress={() => setProductActive(product, !!product.hidden)}
                      disabled={!canEdit || togglingId === product.id}
                    >
                      <Text style={[styles.activeToggleText, { color: product.hidden ? "#721C24" : "#155724" }]}>
                        {togglingId === product.id ? "..." : product.hidden ? "○ Inactive" : "● Active"}
                      </Text>
                    </TouchableOpacity>
                    {!product.hidden ? (
                      <View style={[styles.stockBadge, { backgroundColor: getStockColor(product.stock) }]}>
                        <Text style={[styles.stockBadgeText, { color: getStockTextColor(product.stock) }]}>{getStockLabel(product.stock)}</Text>
                      </View>
                    ) : null}
                    <Text style={styles.stockCount}>Stock: {product.stock}</Text>
                  </View>
                </View>
              </TouchableOpacity>
    );

    const categories = {};
    allProducts.filter(productPasses).forEach(p => {
      const cat = p.category || "Other";
      if (!categories[cat]) categories[cat] = [];
      categories[cat].push(p);
    });

    const categoryColors = [
      { bg: "#E5FFE5", text: "#155724", emoji: "🥛" },
      { bg: "#FFF3CD", text: "#856404", emoji: "🍞" },
      { bg: "#CCE5FF", text: "#004085", emoji: "🌾" },
      { bg: "#F8D7DA", text: "#721C24", emoji: "🫘" },
      { bg: "#E8D5FF", text: "#4a0080", emoji: "🛒" },
      { bg: "#FFE5CC", text: "#8B4513", emoji: "🌶️" },
      { bg: "#D4EDDA", text: "#155724", emoji: "🍪" },
      { bg: "#FFF9E5", text: "#856404", emoji: "🥤" },
    ];

    if (selectedCategory) {
      const catProducts = (categories[selectedCategory] || []).filter(productMatches);
      return (
        <ScrollView showsVerticalScrollIndicator={false}>
          <TouchableOpacity style={styles.backBtn} onPress={() => { setSelectedCategory(null); setProductSearch(""); }}>
            <Text style={styles.backBtnText}>← Back to Categories</Text>
          </TouchableOpacity>

          <View style={styles.catDetailHeader}>
            <Text style={styles.catDetailEmoji}>{categoryColors[Object.keys(categories).indexOf(selectedCategory) % categoryColors.length]?.emoji || "🛒"}</Text>
            <View>
              <Text style={styles.catDetailTitle}>{selectedCategory}</Text>
              <Text style={styles.catDetailCount}>{catProducts.length} products</Text>
            </View>
          </View>

          <View style={styles.productSearchBox}>
            <TextInput
              style={styles.productSearchInput}
              placeholder={"🔍 Search in " + selectedCategory + "..."}
              value={productSearch}
              onChangeText={setProductSearch}
              placeholderTextColor="#aaa"
            />
            {productSearch !== "" && (
              <TouchableOpacity onPress={() => setProductSearch("")}>
                <Text style={styles.productSearchClear}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          <FilterPanel active={productFiltersOn} onClear={clearProductFilters} count={catProducts.length} noun="products">
            {productFilterChips}
          </FilterPanel>

          {canEdit ? (
          <>
          <TouchableOpacity nativeID="create-product-btn" style={styles.addBtn} onPress={() => setShowCreateProduct(true)}>
            <Text style={styles.addBtnText}>+ Create new product</Text>
          </TouchableOpacity>
          <TouchableOpacity nativeID="quick-add-product" onPress={() => setShowAddProduct(true)} style={styles.quickAdd}>
            <Text style={styles.quickAddText}>or quick add (type every field)</Text>
          </TouchableOpacity>
          </>
          ) : null}

          {catProducts.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyEmoji}>🔍</Text>
              <Text style={styles.emptyText}>No products found!</Text>
            </View>
          ) : (
            catProducts.map(renderProductCard)
          )}
          <View style={{ height: 100 }} />
        </ScrollView>
      );
    }

    return (
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.stockSummary}>
          <View style={[styles.stockSummaryCard, { backgroundColor: "#D4EDDA" }]}>
            <Text style={styles.stockSummaryNum}>{allProducts.length}</Text>
            <Text style={styles.stockSummaryLabel}>Total Products</Text>
          </View>
          <View style={[styles.stockSummaryCard, { backgroundColor: "#FFF3CD" }]}>
            <Text style={styles.stockSummaryNum}>{Object.keys(categories).length}</Text>
            <Text style={styles.stockSummaryLabel}>Categories</Text>
          </View>
          <View style={[styles.stockSummaryCard, { backgroundColor: "#CCE5FF" }]}>
            <Text style={styles.stockSummaryNum}>{adminProducts.length}</Text>
            <Text style={styles.stockSummaryLabel}>Custom Added</Text>
          </View>
        </View>

        {canEdit ? (
        <>
        <TouchableOpacity nativeID="create-product-btn" style={styles.addBtn} onPress={() => setShowCreateProduct(true)}>
          <Text style={styles.addBtnText}>+ Create new product</Text>
        </TouchableOpacity>
        <TouchableOpacity nativeID="quick-add-product" onPress={() => setShowAddProduct(true)} style={styles.quickAdd}>
          <Text style={styles.quickAddText}>or quick add (type every field)</Text>
        </TouchableOpacity>
        </>
        ) : (
          <Text style={styles.viewOnly}>👁 View only - you can look at products but not change them</Text>
        )}

        <FilterPanel
          active={productFiltersOn || !!productSearch}
          onClear={clearProductFilters}
          count={productFiltersOn || productSearch ? allProducts.filter((p) => productPasses(p) && productMatches(p)).length : null}
          noun="products found"
        >
          <FSearch value={productSearch} onChange={setProductSearch} placeholder="Search all products (English or தமிழ்)" />
          {productFilterChips}
        </FilterPanel>

        {productFiltersOn || productSearch ? (
          <>
            <Text style={styles.sectionTitle}>Results</Text>
            {(() => {
              const found = allProducts.filter((p) => productPasses(p) && productMatches(p));
              if (found.length === 0) return <Text style={styles.noItemsText}>No products match these filters.</Text>;
              return (
                <>
                  {found.slice(0, 60).map(renderProductCard)}
                  {found.length > 60 ? <Text style={styles.noItemsText}>{`Showing 60 of ${found.length} - type more letters or add a filter to narrow it down.`}</Text> : null}
                </>
              );
            })()}
          </>
        ) : null}

        <Text style={styles.sectionTitle}>Product Categories</Text>
        <View style={styles.ordersGrid}>
          {Object.entries(categories).map(([cat, prods], index) => {
            const colorSet = categoryColors[index % categoryColors.length];
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.orderBox, { backgroundColor: colorSet.bg }]}
                onPress={() => { setSelectedCategory(cat); setProductSearch(""); }}
              >
                <Text style={styles.orderBoxEmoji}>{colorSet.emoji}</Text>
                <Text style={[styles.orderBoxCount, { color: colorSet.text }]}>{prods.length}</Text>
                <Text style={[styles.orderBoxLabel, { color: colorSet.text }]}>{cat}</Text>
                <Text style={[styles.orderBoxTap, { color: colorSet.text }]}>Tap to view →</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {deletedProducts.length > 0 ? (
          <Text nativeID="products-in-bin" style={[styles.productCategory, { marginTop: 16 }]}>
            🗑 {deletedProducts.length} removed product(s) are in the Bin. Only the owner can restore them (Admin → Bin).
          </Text>
        ) : null}
        <View style={{ height: 100 }} />
      </ScrollView>
    );
  };

  const renderCustomers = () => {
    const ordersOf = (c) => {
      const uid = c.fields?.uid?.stringValue || (c.name || "").split("/").pop();
      return orders.filter((o) => o.fields?.userId?.stringValue === uid).length;
    };
    const lastLogin = (c) => new Date(c.fields?.lastLogin?.stringValue || c.updateTime || 0).getTime();
    const uq = userSearch.trim().toLowerCase();
    const weekAgo = Date.now() - 7 * 86400000;
    // Users -> Buyers tabs: New / Online today / Credit to collect / Active (ordered in 30 days) / Inactive
    const uidOf = (c) => c.fields?.uid?.stringValue || (c.name || "").split("/").pop();
    const lastOrderAt = {};
    for (const o of orders) {
      const u = o.fields?.userId?.stringValue;
      const t = new Date(o.fields?.createdAt?.stringValue || o.createTime || 0).getTime();
      if (u && t > (lastOrderAt[u] || 0)) lastOrderAt[u] = t;
    }
    const dueOf = Object.fromEntries(creditBooks.filter((b) => b.balance > 0).map((b) => [b.uid, b.balance]));
    const monthAgo = Date.now() - 30 * 86400000;
    const BUYER_TESTS = {
      new: (c) => new Date(c.createTime || 0).getTime() >= weekAgo,
      live: (c) => lastLogin(c) >= Date.now() - 86400000,
      pay: (c) => dueOf[uidOf(c)] > 0,
      active: (c) => (lastOrderAt[uidOf(c)] || 0) >= monthAgo,
      inactive: (c) => (lastOrderAt[uidOf(c)] || 0) < monthAgo,
      all: () => true,
    };
    const buyerTabs = [
      { key: "new", label: "🆕 New buyers", hint: "Signed up in the last 7 days." },
      { key: "live", label: "🟢 Buyers online today", hint: "Opened the website in the last 24 hours." },
      { key: "pay", label: "💰 Credit to collect", hint: "Money due in the Credit book (Orders → Credit book)." },
      { key: "active", label: "● Active buyers", hint: "Ordered in the last 30 days." },
      { key: "inactive", label: "○ Inactive buyers", hint: "No order for 30 days (or never ordered). Send them a “come back” message." },
      { key: "all", label: "All buyers" },
    ].map((t) => ({ ...t, count: customers.filter(BUYER_TESTS[t.key]).length }));
    let shownUsers = customers.filter((c) => {
      const f = c.fields || {};
      if (uq && ![f.displayName?.stringValue, f.email?.stringValue, f.phone?.stringValue].some((v) => (v || "").toLowerCase().includes(uq))) return false;
      if (!(BUYER_TESTS[userShow] || BUYER_TESTS.all)(c)) return false;
      return true;
    });
    const COME_BACK = {
      title: "We miss you! 🛒 உங்களை மிஸ் பண்றோம்!",
      body: "Offers are waiting for you at Kadai Veedhi - order soon! கடை வீதியில் உங்களுக்காக ஆஃபர்கள் காத்திருக்கின்றன - விரைவில் ஆர்டர் செய்யுங்கள்!",
    };
    const comeBackText = (name) =>
      `Hi ${name || ""} 👋 We miss you at Kadai Veedhi! 🛒 Offers are waiting for you - order soon: ${SITE_URL}/offers\n\nவணக்கம் ${name || ""} 👋 கடை வீதியில் உங்களுக்காக ஆஃபர்கள் காத்திருக்கின்றன - விரைவில் ஆர்டர் செய்யுங்கள்!`;
    const sendComeBack = () => {
      const uids = shownUsers.map(uidOf).filter(Boolean);
      if (!uids.length) return;
      showAlert("Send “come back” message?", `${uids.length} inactive buyer(s) get a notification on their phone (only those who turned notifications on):\n\n${COME_BACK.title}\n${COME_BACK.body}`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send",
          onPress: async () => {
            setNudging("busy");
            try {
              const r = await pushNudge(uids, { ...COME_BACK, url: "/offers" });
              setNudging(`✅ Sent to ${r.sent} phone(s). ${r.tried - r.reached} buyer(s) have notifications off - use 💬 WhatsApp for them.`);
            } catch (e) {
              setNudging(`⚠️ ${e.message}`);
            }
          },
        },
      ]);
    };
    if (userSort === "recent") shownUsers = [...shownUsers].sort((a, b) => lastLogin(b) - lastLogin(a));
    if (userSort === "orders") shownUsers = [...shownUsers].sort((a, b) => ordersOf(b) - ordersOf(a));
    if (userSort === "name") shownUsers = [...shownUsers].sort((a, b) => (a.fields?.displayName?.stringValue || "").localeCompare(b.fields?.displayName?.stringValue || ""));
    const usersFiltered = !!uq || userSort !== "recent";
    return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={[styles.statCard, { backgroundColor: "#E8D5FF", width: "100%", marginBottom: 16 }]}>
        <Text style={styles.statEmoji}>👥</Text>
        <Text style={styles.statNumber}>{customers.length}</Text>
        <Text style={styles.statLabel}>Total Registered Users</Text>
      </View>
      <TouchableOpacity style={styles.refreshBtn} onPress={fetchCustomers}>
        <Text style={styles.refreshBtnText}>🔄 Refresh Users</Text>
      </TouchableOpacity>
      <View style={{ marginBottom: 12 }}>
        <UserTabs tabs={buyerTabs} active={userShow} onChange={(k) => { setUserShow(k); setNudging(""); }} />
      </View>
      {userShow === "inactive" && isOwner && shownUsers.length ? (
        <View style={{ marginBottom: 12, gap: 6 }}>
          <TouchableOpacity nativeID="nudge-inactive" disabled={nudging === "busy"} onPress={sendComeBack} style={[styles.addBtn, { marginBottom: 0 }, nudging === "busy" && { opacity: 0.6 }]}>
            <Text style={styles.addBtnText}>{nudging === "busy" ? "Sending…" : `🔔 Send “come back - offers waiting” to ${shownUsers.length} buyer(s)`}</Text>
          </TouchableOpacity>
          {nudging && nudging !== "busy" ? <Text nativeID="nudge-result" style={{ color: nudging.startsWith("✅") ? "#155724" : "#B3261E", fontWeight: "700" }}>{nudging}</Text> : null}
        </View>
      ) : null}
      <FilterPanel active={usersFiltered} onClear={() => { setUserSearch(""); setUserShow("all"); setUserSort("recent"); }} count={shownUsers.length} noun="users">
        <FSearch value={userSearch} onChange={setUserSearch} placeholder="Search by name, email or phone" />
        <FRow label="Sort:">
          {[["recent", "Last login"], ["orders", "Most orders"], ["name", "Name A–Z"]].map(([k, l]) => <FChip key={k} label={l} active={userSort === k} color="#C4622D" onPress={() => setUserSort(k)} />)}
        </FRow>
      </FilterPanel>
      {customers.length > 0 && shownUsers.length === 0 ? <Text style={styles.noItemsText}>No users match these filters.</Text> : null}
      {customers.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyEmoji}>👥</Text>
          <Text style={styles.emptyText}>No users yet!</Text>
        </View>
      ) : shownUsers.map((customer, index) => {
        const fields = customer.fields || {};
        const uid = fields.uid?.stringValue;
        // their orders, newest first (orders are already sorted newest first)
        const theirOrders = orders.filter(o => o.fields?.userId?.stringValue === uid);
        const orderCount = theirOrders.length;
        const lastAddr = theirOrders.find((o) => o.fields?.fulfilment?.stringValue !== "pickup" && o.fields?.address?.stringValue)?.fields?.address?.stringValue || "";
        const spent = theirOrders.filter((o) => o.fields?.status?.stringValue !== "Cancelled").reduce((sum, o) => sum + (parseInt(o.fields?.total?.integerValue) || 0), 0);
        const open = openUser === uid;
        return (
          <View key={index} style={[styles.customerCard, { flexWrap: "wrap" }]} nativeID={`customer-${uid}`}>
            <Text style={styles.customerCardIcon}>👤</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerCardName}>{fields.displayName?.stringValue || "User"}</Text>
              {fields.phone?.stringValue ? <Text style={styles.customerCardEmail}>📱 {fields.phone.stringValue}</Text> : null}
              <Text style={styles.customerCardEmail}>{fields.email?.stringValue}</Text>
              {lastAddr ? <Text style={styles.customerCardEmail}>📍 {lastAddr}</Text> : null}
              <Text style={styles.customerCardDate}>Last login: {new Date(fields.lastLogin?.stringValue || Date.now()).toLocaleDateString()}{spent ? `  ·  Spent ₹${spent}` : ""}{lastOrderAt[uid] ? `  ·  Last order ${new Date(lastOrderAt[uid]).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "  ·  No orders yet"}</Text>
              {dueOf[uid] ? <Text nativeID={`credit-due-${uid}`} style={[styles.customerCardDate, { color: "#B3261E", fontWeight: "800" }]}>💰 ₹{dueOf[uid]} due in the Credit book</Text> : null}
            </View>
            <View style={{ alignItems: "flex-end", gap: 8 }}>
              <TouchableOpacity nativeID={`customer-orders-${uid}`} disabled={!orderCount} onPress={() => setOpenUser(open ? "" : uid)} style={[styles.stockBadge, { backgroundColor: orderCount > 0 ? "#D4EDDA" : "#f0f0f0" }]}>
                <Text style={[styles.stockBadgeText, { color: orderCount > 0 ? "#155724" : "#888" }]}>{orderCount} orders{orderCount ? (open ? " ▴" : " ▾") : ""}</Text>
              </TouchableOpacity>
              {userShow === "inactive" && fields.phone?.stringValue ? (
                <TouchableOpacity nativeID={`wa-comeback-${uid}`} onPress={() => Linking.openURL(whatsappLink(comeBackText(fields.displayName?.stringValue), fields.phone.stringValue))} style={[styles.stockBadge, { backgroundColor: "#E7F7EC" }]}>
                  <Text style={[styles.stockBadgeText, { color: "#155724" }]}>💬 WhatsApp</Text>
                </TouchableOpacity>
              ) : null}
              {canDelete ? (
                <TouchableOpacity style={styles.deleteSmall} onPress={() => deleteCustomer(customer)}>
                  <Text style={styles.deleteSmallText}>🗑 Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {open ? (
              <View style={{ width: "100%", marginTop: 8, borderTopWidth: 1, borderTopColor: "#eee", paddingTop: 6 }} nativeID={`customer-history-${uid}`}>
                {theirOrders.map((o) => {
                  let n = 0;
                  try { n = JSON.parse(o.fields?.items?.stringValue || "[]").reduce((c, i) => c + (i.qty || 1), 0); } catch {}
                  return (
                    <Text key={o.name} style={{ fontSize: 13, color: "#333", paddingVertical: 3 }}>
                      #{o.name.split("/").pop().slice(-6).toUpperCase()} · {new Date(o.fields?.createdAt?.stringValue || o.createTime).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · ₹{o.fields?.total?.integerValue || 0} · {n} items · {o.fields?.status?.stringValue}
                      {o.fields?.shopName?.stringValue ? ` · 🏪 ${o.fields.shopName.stringValue}` : ""}
                    </Text>
                  );
                })}
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={{ height: 100 }} />
    </ScrollView>
    );
  };

  const renderReport = () => {
    const now = new Date();

    const inPeriod = (createdAt) => {
      if (reportFilter === "all") return true;
      if (isNaN(createdAt.getTime())) return false;
      if (reportFilter === "today") return createdAt.toDateString() === now.toDateString();
      if (reportFilter === "week") return createdAt >= new Date(now - 7 * 24 * 60 * 60 * 1000);
      if (reportFilter === "month") return createdAt.getMonth() === now.getMonth() && createdAt.getFullYear() === now.getFullYear();
      if (reportFilter === "year") return createdAt.getFullYear() === now.getFullYear();
      return true;
    };
    const getFilteredOrders = () => {
      if (reportFilter === "all") return orders;
      return orders.filter(o => {
        const f = o.fields || {};
        const dateStr = f.createdAt?.stringValue || o.createTime;
        if (!dateStr) return false;
        const createdAt = new Date(dateStr);
        if (isNaN(createdAt.getTime())) return false;
        if (reportFilter === "today") return createdAt.toDateString() === now.toDateString();
        else if (reportFilter === "week") return createdAt >= new Date(now - 7 * 24 * 60 * 60 * 1000);
        else if (reportFilter === "month") return createdAt.getMonth() === now.getMonth() && createdAt.getFullYear() === now.getFullYear();
        else if (reportFilter === "year") return createdAt.getFullYear() === now.getFullYear();
        return true;
      });
    };

    // Category / product filters: keep orders that contain a matching item
    const itemsOf = (o) => { try { return JSON.parse(o.fields?.items?.stringValue || "[]"); } catch { return []; } };
    const itemMatch = (item) =>
      (reportCategory === "all" || (item.category || "Other") === reportCategory) && (reportProduct === "all" || item.name === reportProduct);
    const dateOrds = getFilteredOrders();
    const itemFilterOn = reportCategory !== "all" || reportProduct !== "all";
    const filteredOrds = itemFilterOn ? dateOrds.filter((o) => itemsOf(o).some(itemMatch)) : dateOrds;
    // sales of just the matching items (qty + amount)
    let itemQty = 0;
    let itemAmount = 0;
    if (itemFilterOn) {
      filteredOrds.forEach((o) => itemsOf(o).filter(itemMatch).forEach((it) => {
        itemQty += it.qty || 1;
        itemAmount += (parseInt(String(it.price || "0").replace("Rs.", "").trim()) || 0) * (it.qty || 1);
      }));
    }
    const reportCats = [...new Set(dateOrds.flatMap((o) => itemsOf(o).map((it) => it.category || "Other")))].sort();
    const soldNames = [...new Set(dateOrds.flatMap((o) => itemsOf(o).filter((it) => reportCategory === "all" || (it.category || "Other") === reportCategory).map((it) => it.name)).filter(Boolean))].sort();
    const rq = reportProductSearch.trim().toLowerCase();
    const productChoices = soldNames.filter((n) => !rq || n.toLowerCase().includes(rq)).slice(0, 20);
    const totalRevenue = filteredOrds.reduce((sum, o) => sum + (parseInt(o.fields?.total?.integerValue) || 0), 0);
    const delivered = filteredOrds.filter(o => o.fields?.status?.stringValue === "Delivered");
    const cancelled = filteredOrds.filter(o => o.fields?.status?.stringValue === "Cancelled");
    const placed = filteredOrds.filter(o => o.fields?.status?.stringValue === "Placed");
    const processing = filteredOrds.filter(o => o.fields?.status?.stringValue === "Processing");
    const outDelivery = filteredOrds.filter(o => o.fields?.status?.stringValue === "Out for Delivery");
    const avgOrder = filteredOrds.length > 0 ? Math.round(totalRevenue / filteredOrds.length) : 0;

    const slotCounts = {};
    filteredOrds.forEach(o => {
      const slot = o.fields?.selectedSlot?.stringValue || "Unknown";
      slotCounts[slot] = (slotCounts[slot] || 0) + 1;
    });
    const popularSlot = Object.entries(slotCounts).sort((a,b) => b[1]-a[1])[0]?.[0] || "N/A";

    const productRevenue = {};
    filteredOrds.forEach(o => {
      try {
        const items = JSON.parse(o.fields?.items?.stringValue || "[]");
        items.forEach(item => {
          const name = item.name || "Unknown";
          const price = parseInt(String(item.price || "0").replace("Rs.", "").trim()) * (item.qty || 1);
          productRevenue[name] = (productRevenue[name] || 0) + price;
        });
      } catch {}
    });

    const topProducts = Object.entries(productRevenue).sort((a,b) => b[1]-a[1]).slice(0, 5);

    const filters = [
      { key: "all", label: "All Time" },
      { key: "today", label: "Today" },
      { key: "week", label: "This Week" },
      { key: "month", label: "This Month" },
      { key: "year", label: "This Year" },
    ];

    const openDetail = (title, orderList) => {
      setReportDetailTitle(title);
      setReportDetail(orderList);
    };

    if (reportDetail) {
      const isProductReport = reportDetail.length > 0 && reportDetail[0] && reportDetail[0]._isProduct === true;
      return (
        <ScrollView showsVerticalScrollIndicator={false}>
          <TouchableOpacity style={styles.backBtn} onPress={() => setReportDetail(null)}>
            <Text style={styles.backBtnText}>← Back to Report</Text>
          </TouchableOpacity>
          <View style={styles.selectedHeader}>
            <Text style={styles.selectedHeaderEmoji}>📋</Text>
            <Text style={[styles.selectedHeaderTitle, { color: "#1A2E1A" }]}>{reportDetailTitle}</Text>
            <Text style={[styles.selectedHeaderCount, { color: "#1A2E1A" }]}>{reportDetail.length}</Text>
          </View>
          {reportDetail.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyEmoji}>{isProductReport ? "🛍️" : "📦"}</Text>
              <Text style={styles.emptyText}>{isProductReport ? "No products found!" : "No orders found!"}</Text>
            </View>
          ) : isProductReport ? (
            reportDetail.map((product, index) => {
              const salesCount = getProductSalesCount(product.name);
              const ratingInfo = getProductRatingInfo(product.name);
              return (
                <View key={index} style={styles.productCard}>
                  <View style={styles.productRow}>
                    <Text style={styles.productEmoji}>{product.emoji || "🛒"}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.productName}>{product.name}</Text>
                      <Text style={styles.productPrice}>Rs.{product.price} | {product.unit}</Text>
                    {product.samplePrice && product.source === "builtin" ? <Text style={styles.checkPrice}>⚠ Check price (approximate)</Text> : null}
                      <Text style={styles.productCategory}>{product.category}</Text>
                      <Text style={styles.salesRateText}>📈 {salesCount} sold</Text>
                      <Text style={styles.salesRateText}>⭐ {ratingInfo.avg} ({ratingInfo.count} reviews)</Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <View style={[styles.stockBadge, { backgroundColor: getStockColor(product.stock) }]}>
                        <Text style={[styles.stockBadgeText, { color: getStockTextColor(product.stock) }]}>{getStockLabel(product.stock)}</Text>
                      </View>
                      <Text style={styles.stockCount}>Stock: {product.stock}</Text>
                    </View>
                  </View>
                </View>
              );
            })
          ) : (
            reportDetail.map((order, index) => {
              const fields = order.fields || {};
              const status = fields.status?.stringValue || "Placed";
              const orderId = (order.name || "").split("/").pop();
              const date = fields.createdAt?.stringValue
                ? new Date(fields.createdAt.stringValue).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true })
                : "Old order";
              return (
                <View key={index} style={styles.orderCard}>
                  <View style={styles.orderTop}>
                    <View>
                      <Text style={styles.orderId}>#{orderId.slice(-6)}</Text>
                      <Text style={styles.orderTime}>{date}</Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: getStatusColor(status) }]}>
                      <Text style={[styles.statusText, { color: getStatusTextColor(status) }]}>{status}</Text>
                    </View>
                  </View>
                  <Text style={styles.customerName}>{fields.name?.stringValue}</Text>
                  <Text style={styles.customerPhone}>{fields.phone?.stringValue}</Text>
                  <Text style={styles.deliverySlot}>🕐 {fields.selectedSlot?.stringValue}</Text>
                  <Text style={styles.orderTotal}>💰 Rs.{fields.total?.integerValue}{fields.paymentMethod?.stringValue ? `  ·  ${fields.paymentMethod.stringValue}` : ""}{fields.deliveryKm?.doubleValue ? `  ·  📍 ${fields.deliveryKm.doubleValue} km` : ""}</Text>
                </View>
              );
            })
          )}
          <View style={{ height: 100 }} />
        </ScrollView>
      );
    }

    const reportView = menuKey === "report-days" ? "days" : menuKey === "report-by" ? "by" : "summary";
    const periodLabel = filters.find((fl) => fl.key === reportFilter)?.label || "All time";
    const EMPTY_DAY = { orders: 0, sales: 0, cash: 0, upi: 0, upiPaid: 0, creditOrders: 0, creditGiven: 0, creditPaid: 0 };
    const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const dayMap = {};
    filteredOrds.filter((o) => o.fields?.status?.stringValue !== "Cancelled").forEach((o) => {
      const when = o.fields?.createdAt?.stringValue || o.createTime;
      if (!when) return;
      const d = new Date(when);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const total = parseInt(o.fields?.total?.integerValue) || 0;
      const pm = o.fields?.paymentMethod?.stringValue || "";
      const row = dayMap[key] || (dayMap[key] = { ...EMPTY_DAY, list: [] });
      row.orders += 1;
      row.sales += total;
      row.list.push(o);
      if (pm === CREDIT_METHOD) row.creditOrders += total;
      else if (/upi/i.test(pm)) {
        row.upi += total;
        if (o.fields?.paymentStatus?.stringValue === "paid") row.upiPaid += total;
      } else row.cash += total;
    });
    // credit book: given on credit (purchases) and money paid back (payments), per day and per family
    const creditInPeriod = (creditEntries || []).filter((e) => e.at && inPeriod(new Date(e.at)));
    const families = {};
    creditInPeriod.forEach((e) => {
      const key = dayKey(new Date(e.at));
      const row = dayMap[key] || (dayMap[key] = { ...EMPTY_DAY, list: [] });
      if (e.type === "payment") row.creditPaid += e.amount;
      else row.creditGiven += e.amount;
      const fam = families[e.uid] || (families[e.uid] = { name: e.name, given: 0, paid: 0, balance: e.balance });
      if (e.type === "payment") fam.paid += e.amount;
      else fam.given += e.amount;
    });
    const familyRows = Object.values(families).sort((a, b) => b.balance - a.balance);
    const creditDueNow = creditBooks.reduce((sum, b) => sum + Math.max(0, b.balance), 0);
    const dayRows = Object.entries(dayMap).sort((a, b) => b[0].localeCompare(a[0]));
    return (
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle}>{reportView === "days" ? "📅 Day by day" : reportView === "by" ? "📊 Sales by" : "📈 Sales Report"}</Text>

        <FilterPanel
          active={reportFilter !== "all" || itemFilterOn}
          onClear={() => { setReportFilter("all"); setReportCategory("all"); setReportProduct("all"); setReportProductSearch(""); }}
          count={filteredOrds.length}
          noun="orders"
        >
          <FRow label="Date:">
            {filters.map((fl) => <FChip key={fl.key} label={fl.label} active={reportFilter === fl.key} onPress={() => setReportFilter(fl.key)} />)}
          </FRow>
          {reportCats.length > 0 ? (
            <FRow label="Category:">
              <FChip label="All" active={reportCategory === "all"} color="#C4622D" onPress={() => { setReportCategory("all"); setReportProduct("all"); }} />
              {reportCats.map((c) => <FChip key={c} label={c} active={reportCategory === c} color="#C4622D" onPress={() => { setReportCategory(c); setReportProduct("all"); }} />)}
            </FRow>
          ) : null}
          {soldNames.length > 0 ? (
            <>
              {soldNames.length > 8 ? <FSearch value={reportProductSearch} onChange={setReportProductSearch} placeholder="Find a sold product" /> : null}
              <FRow label="Product:">
                <FChip label="All" active={reportProduct === "all"} color="#004085" onPress={() => setReportProduct("all")} />
                {productChoices.map((n) => <FChip key={n} label={n} active={reportProduct === n} color="#004085" onPress={() => setReportProduct(reportProduct === n ? "all" : n)} />)}
              </FRow>
            </>
          ) : null}
        </FilterPanel>

        {reportView === "summary" ? (
          <>
        {itemFilterOn ? (
          <View style={[styles.revenueBox, { marginBottom: 12 }]}>
            <Text style={styles.revenueEmoji}>🧾</Text>
            <Text style={styles.revenueAmount}>Rs.{itemAmount}</Text>
            <Text style={styles.revenueLabel}>
              {`${itemQty} sold · ${reportProduct !== "all" ? reportProduct : reportCategory} · in ${filteredOrds.length} orders`}
            </Text>
          </View>
        ) : null}

        <View style={styles.statsGrid}>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#E5FFE5" }]} onPress={() => openDetail("All Orders", filteredOrds)}>
            <Text style={styles.statEmoji}>💰</Text>
            <Text style={styles.statNumber}>Rs.{totalRevenue}</Text>
            <Text style={styles.statLabel}>Revenue →</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#CCE5FF" }]} onPress={() => openDetail("All Orders", filteredOrds)}>
            <Text style={styles.statEmoji}>📦</Text>
            <Text style={styles.statNumber}>{filteredOrds.length}</Text>
            <Text style={styles.statLabel}>Orders →</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#D4EDDA" }]} onPress={() => openDetail("Delivered Orders", delivered)}>
            <Text style={styles.statEmoji}>✅</Text>
            <Text style={styles.statNumber}>{delivered.length}</Text>
            <Text style={styles.statLabel}>Delivered →</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#F8D7DA" }]} onPress={() => openDetail("Cancelled Orders", cancelled)}>
            <Text style={styles.statEmoji}>❌</Text>
            <Text style={styles.statNumber}>{cancelled.length}</Text>
            <Text style={styles.statLabel}>Cancelled →</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#FFF3CD" }]} onPress={() => openDetail("New Orders", placed)}>
            <Text style={styles.statEmoji}>🆕</Text>
            <Text style={styles.statNumber}>{placed.length}</Text>
            <Text style={styles.statLabel}>New Orders →</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#E8D5FF" }]} onPress={() => openDetail("Processing Orders", processing)}>
            <Text style={styles.statEmoji}>⚙️</Text>
            <Text style={styles.statNumber}>{processing.length}</Text>
            <Text style={styles.statLabel}>Processing →</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#D4EDDA" }]} onPress={() => openDetail("Out for Delivery", outDelivery)}>
            <Text style={styles.statEmoji}>🚚</Text>
            <Text style={styles.statNumber}>{outDelivery.length}</Text>
            <Text style={styles.statLabel}>On Delivery →</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.statCard, { backgroundColor: "#FFF3CD" }]} onPress={() => openDetail("All Orders", filteredOrds)}>
            <Text style={styles.statEmoji}>💵</Text>
            <Text style={styles.statNumber}>Rs.{avgOrder}</Text>
            <Text style={styles.statLabel}>Avg Order →</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.reportInfoCard}>
          <Text style={styles.reportInfoLabel}>🕐 Popular Slot</Text>
          <Text style={styles.reportInfoValue}>{popularSlot}</Text>
        </View>

          </>
        ) : null}

        {reportView === "days" ? (
          <>
            <ExportButtons
              id="days"
              title="Day by day"
              note={periodLabel}
              head={["Day", "Orders", "Sales (Rs)", "Cash (Rs)", "UPI (Rs)", "UPI paid (Rs)", "Credit given (Rs)", "Credit paid back (Rs)"]}
              rows={() => dayRows.map(([k, d]) => [k, d.orders, d.sales, d.cash, d.upi, d.upiPaid, d.creditGiven || d.creditOrders, d.creditPaid])}
            />
            <View nativeID="report-days" style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#eee", padding: 10, marginBottom: 16 }}>
              <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#ddd", paddingBottom: 6 }}>
                {["Day", "Orders", "Sales", "💵 Cash", "📱 UPI", "UPI paid", "📒 Credit given", "📒 Paid back"].map((h, i) => (
                  <Text key={h} style={{ flex: i === 0 ? 1.4 : 1, fontWeight: "800", fontSize: 12, color: "#444", textAlign: i === 0 ? "left" : "right" }}>{h}</Text>
                ))}
              </View>
              {!dayRows.length ? <Text style={{ color: "#888", paddingVertical: 8 }}>No orders in this period.</Text> : dayRows.map(([k, d]) => (
                <TouchableOpacity key={k} onPress={() => openDetail(`${new Date(`${k}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} Orders`, d.list)} style={{ flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#f3f3f3" }}>
                  <Text style={{ flex: 1.4, fontSize: 13 }}>{new Date(`${k}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</Text>
                  {[d.orders, `₹${d.sales}`, `₹${d.cash}`, `₹${d.upi}`, `₹${d.upiPaid}`, `₹${d.creditGiven || d.creditOrders}`, `₹${d.creditPaid}`].map((val, i) => (
                    <Text key={i} style={{ flex: 1, fontSize: 13, textAlign: "right", fontWeight: i === 1 ? "800" : "400" }}>{val}</Text>
                  ))}
                </TouchableOpacity>
              ))}
              {dayRows.length ? (
                <View style={{ flexDirection: "row", paddingTop: 8 }}>
                  <Text style={{ flex: 1.4, fontSize: 13, fontWeight: "800" }}>Total</Text>
                  {["orders", "sales", "cash", "upi", "upiPaid", "creditGiven", "creditPaid"].map((k2, i) => {
                    const t = dayRows.reduce((sum, [, d]) => sum + (k2 === "creditGiven" ? d.creditGiven || d.creditOrders : d[k2]), 0);
                    return <Text key={k2} style={{ flex: 1, fontSize: 13, textAlign: "right", fontWeight: "800" }}>{i === 0 ? t : `₹${t}`}</Text>;
                  })}
                </View>
              ) : null}
              <Text style={{ color: "#888", fontSize: 11, marginTop: 6 }}>Cancelled orders are left out. &quot;UPI paid&quot; = orders you marked as paid. Credit book orders are not counted in Cash. Tap a day to see its orders.</Text>
            </View>

            {isOwner ? (
              <View nativeID="report-credit" style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#eee", padding: 12, marginBottom: 16 }}>
                <Text style={{ fontSize: 17, fontWeight: "800", color: "#1A2E1A", marginBottom: 8 }}>📒 Credit book - {periodLabel}</Text>
                {creditEntries === null ? (
                  <ActivityIndicator color="#1A2E1A" />
                ) : (
                  <>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                      {[
                        ["Given on credit", familyRows.reduce((t, f) => t + f.given, 0), "#856404"],
                        ["Paid back", familyRows.reduce((t, f) => t + f.paid, 0), "#155724"],
                        ["Due now (all families)", creditDueNow, "#B3261E"],
                      ].map(([label, amount, color]) => (
                        <View key={label} style={{ flexGrow: 1, flexBasis: 150, backgroundColor: "#F7F9F5", borderRadius: 10, padding: 10 }}>
                          <Text style={{ fontSize: 12, color: "#6B7468", fontWeight: "700" }}>{label}</Text>
                          <Text style={{ fontSize: 18, fontWeight: "800", color }}>₹{amount}</Text>
                        </View>
                      ))}
                    </View>
                    {familyRows.length ? (
                      <>
                        <ExportButtons
                          id="credit"
                          title="Credit book"
                          note={periodLabel}
                          head={["Family", "Given on credit (Rs)", "Paid back (Rs)", "Due now (Rs)"]}
                          rows={() => familyRows.map((f) => [f.name, f.given, f.paid, f.balance])}
                        />
                        <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#ddd", paddingBottom: 6 }}>
                          {["Family", "Given", "Paid back", "Due now"].map((h, i) => (
                            <Text key={h} style={{ flex: i === 0 ? 2 : 1, fontWeight: "800", fontSize: 12, color: "#444", textAlign: i === 0 ? "left" : "right" }}>{h}</Text>
                          ))}
                        </View>
                        {familyRows.map((f) => (
                          <View key={f.name + f.balance} style={{ flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#f3f3f3" }}>
                            <Text style={{ flex: 2, fontSize: 13, fontWeight: "700" }}>{f.name}</Text>
                            <Text style={{ flex: 1, fontSize: 13, textAlign: "right" }}>₹{f.given}</Text>
                            <Text style={{ flex: 1, fontSize: 13, textAlign: "right", color: "#155724" }}>₹{f.paid}</Text>
                            <Text style={{ flex: 1, fontSize: 13, textAlign: "right", fontWeight: "800", color: f.balance > 0 ? "#B3261E" : "#155724" }}>₹{f.balance}</Text>
                          </View>
                        ))}
                      </>
                    ) : (
                      <Text style={{ color: "#888" }}>No credit given or paid back in this period.</Text>
                    )}
                    <Text style={{ color: "#888", fontSize: 11, marginTop: 6 }}>From Orders → Credit book. &quot;Due now&quot; is today&apos;s balance.</Text>
                  </>
                )}
              </View>
            ) : null}
          </>
        ) : null}

        {reportView === "by" ? <SalesBreakdown orders={filteredOrds} products={allProducts} onOpen={openDetail} period={periodLabel} /> : null}

        {reportView === "summary" ? (
          <>
            <Text style={styles.sectionTitle}>📑 Detailed reports</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
              {[
                ["report-days", "📅", "Day by day", "Orders, sales, cash and UPI for each day"],
                ["report-by", "📊", "Sales by", "Categories, types, brands and stores"],
                ...(canSee("shopsales") ? [["shopsales", "🏪", "Sales by shop", "Each partner shop's sales and commission"]] : []),
              ].map(([key, emoji, label, sub]) => (
                <TouchableOpacity key={key} nativeID={`open-${key}`} onPress={() => openMenu({ key, tab: key === "shopsales" ? "shopsales" : "report" })} style={{ flexGrow: 1, flexBasis: 220, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#E7E2D6", padding: 14 }}>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: "#1A2E1A" }}>{emoji} {label} →</Text>
                  <Text style={{ fontSize: 12, color: "#6B7468", marginTop: 4 }}>{sub}</Text>
                </TouchableOpacity>
              ))}
            </View>
        <Text style={styles.sectionTitle}>🏆 Top Products</Text>
        {topProducts.length === 0 ? (
          <View style={styles.emptyBox}><Text style={styles.emptyText}>No data</Text></View>
        ) : topProducts.map(([name, rev], i) => (
          <TouchableOpacity key={i} style={styles.reportBarCard} onPress={() => {
            const prodOrders = filteredOrds.filter(o => {
              try {
                const items = JSON.parse(o.fields?.items?.stringValue || "[]");
                return items.some(item => item.name === name);
              } catch { return false; }
            });
            openDetail(name + " Orders", prodOrders);
          }}>
            <Text style={styles.reportRank}>#{i+1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.reportBarLabel}>{name}</Text>
              <View style={styles.reportBarBg}>
                <View style={[styles.reportBarFill, { width: (rev / (topProducts[0]?.[1] || 1) * 100) + "%" }]} />
              </View>
            </View>
            <Text style={styles.reportBarValue}>Rs.{rev} →</Text>
          </TouchableOpacity>
        ))}

        <Text style={styles.sectionTitle}>🛍️ Products by Category</Text>
        <View style={styles.ordersGrid}>
          {(() => {
            const cats = {};
            allProducts.forEach(p => { const c = p.category || "Other"; if (!cats[c]) cats[c] = []; cats[c].push(p); });
            const colors = ["#E5FFE5","#FFF3CD","#CCE5FF","#F8D7DA","#E8D5FF","#FFE5CC","#D4EDDA","#FFF9E5"];
            const emojis = ["🥛","🍞","🌾","🫘","🛒","🌶️","🍪","🥤"];
            return Object.entries(cats).map(([cat, prods], i) => (
              <TouchableOpacity
                key={cat}
                style={[styles.orderBox, { backgroundColor: colors[i % colors.length] }]}
                onPress={() => {
                  setReportDetailTitle(cat + " Products");
                  const productList = prods.map(p => ({ _isProduct: true, name: p.name, price: p.price, unit: p.unit, category: p.category, emoji: p.emoji, stock: p.stock }));
                  setReportDetail(productList);
                }}
              >
                <Text style={styles.orderBoxEmoji}>{emojis[i % emojis.length]}</Text>
                <Text style={[styles.orderBoxCount, { color: "#1A2E1A" }]}>{prods.length}</Text>
                <Text style={[styles.orderBoxLabel, { color: "#1A2E1A" }]}>{cat}</Text>
                <Text style={[styles.orderBoxTap, { color: "#555" }]}>Tap to view →</Text>
              </TouchableOpacity>
            ));
          })()}
        </View>

            <Text style={styles.sectionTitle}>⬇️ Export this report</Text>
            <ExportButtons
              id="orders"
              title="Sales report"
              note={periodLabel}
              head={["Order", "Date", "Customer", "Phone", "Store", "Items", "Amount (Rs)", "Delivery (Rs)", "Payment", "Status", "Slot"]}
              rows={() => filteredOrds.map((o) => {
                const f = o.fields || {};
                const n = itemsOf(o).reduce((c, i) => c + (Number(i.qty) || 1), 0);
                return ["#" + (o.name || "").split("/").pop().slice(-6).toUpperCase(), new Date(f.createdAt?.stringValue || o.createTime || 0).toLocaleString("en-IN"), f.name?.stringValue || "", f.phone?.stringValue || "", f.shopName?.stringValue || "Kadai Veedhi", n, parseInt(f.total?.integerValue) || 0, parseInt(f.deliveryFee?.integerValue) || 0, f.paymentMethod?.stringValue || "", f.status?.stringValue || "", f.selectedSlot?.stringValue || ""];
              })}
            />
          </>
        ) : null}
        <View style={{ height: 100 }} />
      </ScrollView>
    );
  };

  const renderAccount = () => (
    <ScrollView showsVerticalScrollIndicator={false}>
      <View style={styles.adminProfileCard}>
        <Text style={styles.adminProfileIcon}>{isOwner ? "👑" : "🧑‍💼"}</Text>
        <Text style={styles.adminProfileTitle}>{isOwner ? "Super Admin Account" : adminInfo?.displayName || "Staff"}</Text>
        <Text style={styles.adminProfileEmail}>{adminInfo?.email || ""}</Text>
        <View style={styles.adminBadge}>
          <Text style={styles.adminBadgeText}>{isOwner ? "✅ Super Admin (owner) - full access" : `✅ ${adminInfo?.role || "Staff"}`}</Text>
        </View>
        {!isOwner ? (
          <Text style={[styles.adminProfileEmail, { marginTop: 8 }]}>
            You can open: {tabs.filter((t) => t.key !== "account").map((t) => t.label).join(", ") || "nothing yet"}
            {"\n"}
            {canEdit && canDelete ? "✏️ You can add, edit and delete" : canEdit ? "✏️ You can add and edit (no delete)" : canDelete ? "🗑 You can delete (no edit)" : "👁 View only"}
          </Text>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Quick Stats</Text>
      <View style={styles.statsGrid}>
        <View style={[styles.statCard, { backgroundColor: "#E5FFE5" }]}>
          <Text style={styles.statEmoji}>📦</Text>
          <Text style={styles.statNumber}>{orders.length}</Text>
          <Text style={styles.statLabel}>Total Orders</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#E8D5FF" }]}>
          <Text style={styles.statEmoji}>👥</Text>
          <Text style={styles.statNumber}>{customers.length}</Text>
          <Text style={styles.statLabel}>Users</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#FFE5CC" }]}>
          <Text style={styles.statEmoji}>🛍️</Text>
          <Text style={styles.statNumber}>{allProducts.length}</Text>
          <Text style={styles.statLabel}>Products</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: "#E5FFE5" }]}>
          <Text style={styles.statEmoji}>💰</Text>
          <Text style={styles.statNumber}>Rs.{getTotalRevenue()}</Text>
          <Text style={styles.statLabel}>Revenue</Text>
        </View>
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutBtnText}>🚪 Logout from Admin</Text>
      </TouchableOpacity>
      <View style={{ height: 100 }} />
    </ScrollView>
  );

  // Side menu (groups with dropdowns). Each item opens one of the tabs above; staff see only their tabs.
  const newOrders = orders.filter((o) => (o.fields?.status?.stringValue || "Placed") === "Placed").length;
  const MENU = [
    { key: "dashboard", tab: "dashboard", label: "Dashboard", icon: "home-outline" },
    {
      key: "g-orders", label: "Orders", icon: "cube-outline",
      items: [
        { key: "orders", tab: "orders", label: "New & all orders", icon: "receipt-outline", badge: newOrders || null },
        { key: "pickups", tab: "pickups", label: "Deliveries / pickups", icon: "bicycle-outline" },
        { key: "lists", tab: "lists", label: "Photo & function lists", icon: "document-text-outline" },
        { key: "credit", tab: "credit", label: "Credit book", icon: "book-outline" },
      ],
    },
    {
      key: "g-catalogue", label: "Catalogue", icon: "pricetags-outline",
      items: [
        { key: "products", tab: "products", label: "Products", icon: "bag-handle-outline" },
        { key: "prices", tab: "prices", label: "Prices", icon: "cash-outline" },
        { key: "combos", tab: "combos", label: "Combos & coupons", icon: "gift-outline" },
      ],
    },
    {
      key: "g-users", label: "Users", icon: "people-outline",
      items: [
        { key: "shops", tab: "shops", label: "Shops", icon: "storefront-outline" },
        { key: "customers", tab: "customers", label: "Buyers", icon: "person-outline" },
        { key: "riders", tab: "riders", label: "Delivery riders", icon: "bicycle-outline" },
        { key: "staff", tab: "staff", label: "Staff", icon: "id-card-outline" },
        { key: "wa-offers", tab: "combos", anchor: "wa-offers", label: "WhatsApp offers", icon: "logo-whatsapp" },
      ],
    },
    {
      key: "g-master", label: "Master", icon: "albums-outline",
      items: [
        { key: "master-category", tab: "master", label: "Categories", icon: "folder-outline" },
        { key: "master-type", tab: "master", label: "Types", icon: "pricetag-outline" },
        { key: "master-product", tab: "master", label: "Products", icon: "cube-outline" },
        { key: "master-brand", tab: "master", label: "Brands", icon: "star-outline" },
        { key: "master-size", tab: "master", label: "Quantities", icon: "scale-outline" },
        { key: "master-shoptype", tab: "shoptypes", label: "Shop types", icon: "storefront-outline" },
        { key: "master-gst", tab: "gst", label: "GST rates", icon: "receipt-outline" },
        { key: "master-supplier", tab: "suppliers", label: "Suppliers", icon: "call-outline" },
        { key: "master-role", tab: "roles", label: "User roles", icon: "key-outline" },
      ],
    },
    { key: "g-reports", label: "Reports", icon: "stats-chart-outline", items: [
        { key: "report", tab: "report", label: "Sales report", icon: "trending-up-outline" },
        { key: "report-days", tab: "report", label: "Day by day", icon: "calendar-outline" },
        { key: "report-by", tab: "report", label: "Sales by", icon: "pie-chart-outline" },
        { key: "shopsales", tab: "shopsales", label: "Sales by shop", icon: "storefront-outline" },
      ] },
    { key: "bin", tab: "bin", label: "Bin", icon: "trash-outline" },
    {
      key: "g-settings", label: "Settings", icon: "settings-outline",
      items: [
        { key: "store", tab: "store", label: "Store", icon: "options-outline" },
        { key: "server", tab: "server", label: "Server & backups", icon: "server-outline" },
        { key: "account", tab: "account", label: isOwner || !adminInfo ? "My account" : "Me", icon: "person-circle-outline" },
      ],
    },
  ]
    .map((e) => (e.items ? { ...e, items: e.items.filter((i) => canSee(i.tab)) } : e))
    .filter((e) => (e.items ? e.items.length : canSee(e.tab)));
  const menuItems = MENU.flatMap((e) => e.items || [e]);
  const activeMenu = (menuItems.find((i) => i.key === menuKey && i.tab === activeTab) || menuItems.find((i) => i.tab === activeTab))?.key || "";
  const openMenu = (item) => {
    setMenuKey(item.key);
    setActiveTab(item.tab);
    setShowCreateProduct(false);
    if (item.anchor && Platform.OS === "web") setTimeout(() => document.getElementById(item.anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }), 600);
  };

  return (
    <View style={{ flex: 1 }}>
    <AppShell
      title="Kadai Veedhi"
      subtitle={isOwner || !adminInfo ? "Super Admin" : `Staff · ${adminInfo.displayName || ""}`}
      menu={MENU}
      active={activeMenu}
      onSelect={openMenu}
      right={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {/* back from an open category / order list */}
          {selectedCategory || selectedStatus ? <BackButton onPress={adminBack} /> : null}
          <TouchableOpacity nativeID="admin-logout" onPress={handleLogout} style={styles.topLogout}>
            <Text style={styles.exitBtn}>🚪 Logout</Text>
          </TouchableOpacity>
        </View>
      }
    >
      {loading ? (
        <ActivityIndicator size="large" color="#1A2E1A" style={{ marginTop: 40 }} />
      ) : (
        <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 14 }}>
          {isOwner ? <BackupBar tab={activeTab} onOpen={() => openMenu({ key: "server", tab: "server" })} /> : null}
          {!adminInfo ? null : !canSee(activeTab) ? renderAccount() : null}
          {adminInfo && canSee(activeTab) && activeTab === "dashboard" && renderDashboard()}
          {canSee(activeTab) && activeTab === "orders" && renderOrders()}
          {canSee(activeTab) && activeTab === "products" && renderProducts()}
          {canSee(activeTab) && activeTab === "prices" && (
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
                {[["daily", "⚡ Today's prices"], ["all", "💰 All prices"]].map(([k, l]) => (
                  <TouchableOpacity key={k} nativeID={`prices-${k}`} onPress={() => setPricesMode(k)} style={{ borderWidth: 1, borderColor: "#1A2E1A", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: pricesMode === k ? "#1A2E1A" : "#fff" }}>
                    <Text style={{ fontWeight: "800", color: pricesMode === k ? "#fff" : "#1A2E1A" }}>{l}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {pricesMode === "daily" ? (
                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  <DailyPrices products={everyProduct} onSaved={fetchAdminProducts} readOnly={!canEdit} />
                </ScrollView>
              ) : (
                <PriceEditor products={allProducts} onSaved={fetchAdminProducts} readOnly={!canEdit} />
              )}
            </View>
          )}
          {canSee(activeTab) && activeTab === "combos" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {isOwner ? <NotifyPanel /> : null}
              {isOwner ? <CouponsPanel /> : null}
              {isOwner ? <WaOffersPanel customers={customers} /> : null}
              <ComboManager products={allProducts} canEdit={canEdit} canDelete={canDelete} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "customers" && renderCustomers()}
          {canSee(activeTab) && activeTab === "report" && renderReport()}
          {canSee(activeTab) && activeTab === "account" && renderAccount()}
          {canSee(activeTab) && activeTab === "staff" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <StaffManager kind="staff" orders={orders} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "shopsales" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <ShopSalesReport orders={orders} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "riders" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <StaffManager kind="rider" orders={orders} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "pickups" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <PickupsPanel orders={orders} onRefresh={fetchOrders} canEdit={isOwner || canEdit} canEditPeople={isOwner} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "lists" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <ListOrdersPanel products={allProducts} />
              <FunctionOrdersPanel canEdit={isOwner || canEdit} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "credit" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <CreditPanel customers={customers} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "shops" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <ShopsManager orders={orders} superAdmin={isOwner} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "master" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <MasterPanel kind={menuKey.startsWith("master-") ? menuKey.slice(7) : "category"} canEdit={canEdit} canDelete={canDelete} canRestore={isOwner} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "bin" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <BinPanel
                removedProducts={deletedProducts}
                onRestoreProduct={async (p) => {
                  const res = await patchProductFields(p, { deleted: { booleanValue: false } });
                  if (!res.ok) throw new Error(`Could not restore (${res.status}).`);
                  await fetchAdminProducts();
                }}
                onForgetProduct={async (p) => {
                  const res = await patchProductFields(p, { gone: { booleanValue: true } });
                  if (!res.ok) throw new Error(`Could not delete (${res.status}).`);
                  await fetchAdminProducts();
                }}
              />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "gst" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <GstPanel />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "shoptypes" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <ShopTypePanel />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "suppliers" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <SupplierPanel canAdd={supEdit} canEdit={supEdit} canRemove={isOwner} />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "roles" && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <RolesPanel />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "server" && (
            <ScrollView showsVerticalScrollIndicator={false}>
              <ServerPanel />
            </ScrollView>
          )}
          {canSee(activeTab) && activeTab === "store" && (
            <ScrollView showsVerticalScrollIndicator={false}>
              <StoreSettingsPanel />
            </ScrollView>
          )}
        </View>
      )}

    </AppShell>

      <Modal visible={showProductDetail} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <Text style={styles.modalTitle}>{detailEditing ? "Edit Product" : "Product Details"}</Text>
              <TouchableOpacity onPress={() => { setDetailEditing(false); setShowProductDetail(false); }}>
                <Text style={{ fontSize: 18, color: "#888" }}>X</Text>
              </TouchableOpacity>
            </View>
            {viewingProduct && (
              <ScrollView keyboardShouldPersistTaps="handled">
                <View style={{ alignItems: "center", padding: 20, backgroundColor: "#F8F9FA", borderRadius: 16, marginBottom: 16 }}>
                  <AdminProductPhoto product={viewingProduct} emoji={detailEditing ? editForm.emoji : viewingProduct.emoji} />
                  {!detailEditing && canEdit ? (
                    <View style={{ flexDirection: "row", gap: 8, marginBottom: 10, flexWrap: "wrap", justifyContent: "center" }}>
                      <TouchableOpacity style={[styles.photoBtn, photoBusy && { opacity: 0.5 }]} disabled={photoBusy} onPress={() => uploadPhoto(viewingProduct)}>
                        <Text style={styles.photoBtnText}>{photoBusy ? "Saving..." : viewingProduct.imageV ? "📷 Change photo" : "📷 Upload photo"}</Text>
                      </TouchableOpacity>
                      {viewingProduct.imageV ? (
                        <TouchableOpacity style={[styles.photoBtn, { borderColor: "#E8A1A8" }, photoBusy && { opacity: 0.5 }]} disabled={photoBusy} onPress={() => removePhoto(viewingProduct)}>
                          <Text style={[styles.photoBtnText, { color: "#721C24" }]}>Remove photo</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ) : null}
                  {detailEditing ? (
                    <TextInput
                      style={[styles.modalInput, styles.inlineName]}
                      value={editForm.name}
                      onChangeText={(v) => setEditForm({ ...editForm, name: v })}
                      placeholder="Product name *"
                      placeholderTextColor="#aaa"
                    />
                  ) : (
                    <>
                      <Text style={{ fontSize: 22, fontWeight: "bold", color: "#1A2E1A", textAlign: "center" }}>{viewingProduct.name}</Text>
                      {viewingProduct.nameTa ? <Text style={{ fontSize: 15, color: "#666", marginTop: 4 }}>{viewingProduct.nameTa}</Text> : null}
                    </>
                  )}
                </View>
                {[
                  { key: "nameTa", label: "Tamil name", value: viewingProduct.nameTa || "-" },
                  { key: "price", label: "Price (₹)", value: "Rs." + viewingProduct.price, numeric: true },
                  { key: "mrp", label: "MRP (₹, optional)", value: viewingProduct.mrp ? "Rs." + viewingProduct.mrp : "-", numeric: true },
                  { key: "unit", label: "Unit / pack size", value: viewingProduct.unit },
                  { key: "category", label: "Category", value: viewingProduct.category },
                  { key: "stock", label: "Stock (0 = out of stock)", value: String(viewingProduct.stock), numeric: true },
                  { key: "emoji", label: "Emoji", value: viewingProduct.emoji || "🛒" },
                  { key: null, label: "Type", value: viewingProduct.isBuiltIn ? "Built-in" : "Custom" },
                ]
                  .filter((row) => detailEditing || row.key !== "emoji")
                  .map((row) => (
                    <View key={row.label} style={[styles.detailRow, detailEditing && row.key && styles.detailRowEditing]}>
                      <Text style={{ color: "#888", flexShrink: 0 }}>{row.label}</Text>
                      {detailEditing && row.key ? (
                        <TextInput
                          style={styles.inlineInput}
                          value={editForm[row.key] ?? ""}
                          onChangeText={(v) => setEditForm({ ...editForm, [row.key]: v })}
                          keyboardType={row.numeric ? "numeric" : "default"}
                          selectTextOnFocus
                        />
                      ) : (
                        <Text style={{ fontWeight: "600", color: "#1A2E1A", flexShrink: 1, textAlign: "right" }}>{row.value}</Text>
                      )}
                    </View>
                  ))}
                {!detailEditing ? (
                  <View style={[styles.detailRow, { borderColor: viewingProduct.hidden ? "#F5C6CB" : "#C3E6CB" }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: "700", color: viewingProduct.hidden ? "#721C24" : "#155724" }}>
                        {viewingProduct.hidden ? "○ Inactive - hidden from website" : "● Active - shown on website"}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.activeToggle, viewingProduct.hidden ? styles.toggleActive : styles.toggleInactive, togglingId === viewingProduct.id && { opacity: 0.5 }]}
                      onPress={() => setProductActive(viewingProduct, !!viewingProduct.hidden)}
                      disabled={!canEdit || togglingId === viewingProduct.id}
                    >
                      <Text style={[styles.activeToggleText, { color: viewingProduct.hidden ? "#155724" : "#721C24" }]}>
                        {togglingId === viewingProduct.id ? "..." : !canEdit ? (viewingProduct.hidden ? "Inactive" : "Active") : viewingProduct.hidden ? "Make Active" : "Make Inactive"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
                {!detailEditing && viewingProduct.samplePrice && viewingProduct.isBuiltIn ? (
                  <Text style={styles.checkPrice}>⚠ Approximate price - tap Edit Product to set the real price</Text>
                ) : null}
                <View style={{ gap: 8, marginTop: 8 }}>
                  {detailEditing ? (
                    <>
                      <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#C4622D" }]} onPress={saveInlineEdit}>
                        <Text style={{ color: "#fff", fontWeight: "700", textAlign: "center" }}>💾 Save changes</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#eee" }]} onPress={() => setDetailEditing(false)}>
                        <Text style={{ color: "#333", fontWeight: "600", textAlign: "center" }}>Cancel</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <>
                      {canEdit ? (
                      <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#CCE5FF" }]} onPress={() => openEditProduct(viewingProduct, true)}>
                        <Text style={{ color: "#004085", fontWeight: "600", textAlign: "center" }}>✏️ Edit Product</Text>
                      </TouchableOpacity>
                      ) : null}
                      {canDelete ? (
                      <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#F8D7DA" }]} onPress={() => deleteProduct(viewingProduct)}>
                        <Text style={{ color: "#721C24", fontWeight: "600", textAlign: "center" }}>🗑 Remove product</Text>
                      </TouchableOpacity>
                      ) : null}
                      {!canEdit && !canDelete ? <Text style={styles.viewOnly}>👁 View only</Text> : null}
                      <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#1A2E1A" }]} onPress={() => setShowProductDetail(false)}>
                        <Text style={{ color: "#fff", fontWeight: "600", textAlign: "center" }}>Close</Text>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={showEditProduct} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <Text style={styles.modalTitle}>Edit Product</Text>
              <TouchableOpacity onPress={() => setShowEditProduct(false)}>
                <Text style={{ fontSize: 18, color: "#888" }}>X</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              {[
                { key: "name", placeholder: "Product Name *" },
                { key: "nameTa", placeholder: "Tamil name (e.g. துவரம் பருப்பு)" },
                { key: "price", placeholder: "Price *" },
                { key: "unit", placeholder: "Unit (e.g. per kg)" },
                { key: "category", placeholder: "Category" },
                { key: "emoji", placeholder: "Emoji" },
                { key: "stock", placeholder: "Stock Count" },
              ].map((field) => (
                <TextInput
                  key={field.key}
                  style={styles.modalInput}
                  placeholder={field.placeholder}
                  value={editForm[field.key]}
                  onChangeText={(text) => setEditForm({ ...editForm, [field.key]: text })}
                  placeholderTextColor="#aaa"
                  keyboardType={field.key === "stock" || field.key === "price" ? "numeric" : "default"}
                />
              ))}
            </ScrollView>
            <View style={styles.modalBtns}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#eee" }]} onPress={() => setShowEditProduct(false)}>
                <Text style={{ color: "#333", fontWeight: "600" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#1A2E1A" }]} onPress={saveEditProduct}>
                <Text style={{ color: "#fff", fontWeight: "600" }}>Save Changes</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showAddProduct} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Add New Product</Text>
            <ScrollView>
              {[
                { key: "name", placeholder: "Product Name *" },
                { key: "nameTa", placeholder: "Tamil name (e.g. துவரம் பருப்பு)" },
                { key: "price", placeholder: "Price (e.g. 60) *" },
                { key: "mrp", placeholder: "MRP (optional, e.g. 75)" },
                { key: "unit", placeholder: "Pack size (e.g. 500 g)" },
                { key: "emoji", placeholder: "Emoji (e.g. 🥜)" },
                { key: "stock", placeholder: "Stock Count (e.g. 100)" },
              ].map((field) => (
                <TextInput
                  key={field.key}
                  style={styles.modalInput}
                  placeholder={field.placeholder}
                  value={newProduct[field.key]}
                  onChangeText={(text) => setNewProduct({ ...newProduct, [field.key]: text })}
                  placeholderTextColor="#aaa"
                  keyboardType={field.key === "stock" || field.key === "price" || field.key === "mrp" ? "numeric" : "default"}
                />
              ))}
              <Text style={{ fontWeight: "700", color: "#1A2E1A", marginTop: 4, marginBottom: 8 }}>Category *</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                {CATEGORIES.map((c) => {
                  const on = newProduct.category === c.name;
                  return (
                    <TouchableOpacity key={c.name} onPress={() => setNewProduct({ ...newProduct, category: c.name, emoji: newProduct.emoji || c.emoji })} style={[styles.catChip, on && styles.catChipOn]}>
                      <Text style={[styles.catChipText, on && { color: "#fff" }]}>{c.emoji} {c.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={{ color: "#888", fontSize: 12, marginBottom: 8 }}>After adding, open the product to upload its photo.</Text>
            </ScrollView>
            <View style={styles.modalBtns}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#eee" }]} onPress={() => setShowAddProduct(false)}>
                <Text style={{ color: "#333", fontWeight: "600" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#1A2E1A" }]} onPress={addProduct}>
                <Text style={{ color: "#fff", fontWeight: "600" }}>Add Product</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  detailRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, padding: 12, backgroundColor: "#fff", borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: "#eee" },
  viewOnly: { fontSize: 12, color: "#856404", backgroundColor: "#FFF3CD", borderRadius: 8, padding: 8, marginTop: 8, textAlign: "center", fontWeight: "700" },
  productCardInactive: { opacity: 0.6, backgroundColor: "#F4F2EE" },
  photoBtn: { borderWidth: 1.5, borderColor: "#7FB27F", backgroundColor: "#fff", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7 },
  photoBtnText: { fontWeight: "700", color: "#155724", fontSize: 13 },
  catChip: { borderWidth: 1, borderColor: "#ddd", backgroundColor: "#fff", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6 },
  catChipOn: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  catChipText: { fontSize: 12, fontWeight: "600", color: "#333" },
  restoreBtn: { backgroundColor: "#D4EDDA", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  inactiveNote: { fontSize: 11, fontWeight: "700", color: "#721C24", marginTop: 2 },
  activeToggle: { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1.5 },
  toggleActive: { backgroundColor: "#D4EDDA", borderColor: "#7FB27F" },
  toggleInactive: { backgroundColor: "#F8D7DA", borderColor: "#E8A1A8" },
  activeToggleText: { fontSize: 12, fontWeight: "800" },
  detailRowEditing: { borderColor: "#C4622D", paddingVertical: 6 },
  inlineInput: { flex: 1, maxWidth: 260, borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15, fontWeight: "600", color: "#1A2E1A", backgroundColor: "#FAFAF7", textAlign: "right" },
  inlineName: { width: "100%", maxWidth: 420, fontSize: 20, fontWeight: "bold", textAlign: "center", marginBottom: 0 },
  checkPrice: { fontSize: 11, fontWeight: "700", color: "#856404", backgroundColor: "#FFF3CD", alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginTop: 3, overflow: "hidden" },
  container: { flex: 1, backgroundColor: "#F8F9FA", paddingTop: 50 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, marginBottom: 12 },
  headerTitle: { fontSize: 20, fontWeight: "bold", color: "#1A2E1A" },
  exitBtn: { color: "#C4622D", fontWeight: "600", fontSize: 14 },
  sectionTitle: { fontSize: 16, fontWeight: "bold", color: "#1A2E1A", marginBottom: 12, marginTop: 8 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  statCard: { width: "47%", borderRadius: 16, padding: 14, alignItems: "center" },
  statEmoji: { fontSize: 26, marginBottom: 4 },
  statNumber: { fontSize: 18, fontWeight: "bold", color: "#1A2E1A" },
  statLabel: { fontSize: 11, color: "#555", marginTop: 2 },
  recentCard: { backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#eee" },
  orderTop: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  orderId: { fontSize: 13, fontWeight: "bold", color: "#1A2E1A" },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  statusText: { fontSize: 11, fontWeight: "600" },
  customerName: { fontSize: 14, fontWeight: "600", color: "#1A2E1A" },
  customerPhone: { fontSize: 12, color: "#888", marginTop: 2 },
  customerAddress: { fontSize: 11, color: "#888", marginTop: 2 },
  deliverySlot: { fontSize: 11, color: "#555", marginTop: 4 },
  orderTotal: { fontSize: 13, fontWeight: "bold", color: "#C4622D", marginTop: 4 },
  refreshBtn: { backgroundColor: "#E5FFE5", borderRadius: 12, padding: 12, alignItems: "center", marginBottom: 12 },
  refreshBtnText: { color: "#1A2E1A", fontWeight: "600" },
  orderCard: { backgroundColor: "#fff", marginBottom: 10, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#eee" },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  actionBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: "#1A2E1A" },
  actionBtnActive: { backgroundColor: "#1A2E1A" },
  actionBtnText: { fontSize: 11, color: "#1A2E1A", fontWeight: "500" },
  actionBtnTextActive: { color: "#fff" },
  stockSummary: { flexDirection: "row", gap: 8, marginBottom: 12 },
  stockSummaryCard: { flex: 1, borderRadius: 12, padding: 12, alignItems: "center" },
  stockSummaryNum: { fontSize: 20, fontWeight: "bold", color: "#1A2E1A" },
  stockSummaryLabel: { fontSize: 10, color: "#555", marginTop: 2 },
  categoryChip: { backgroundColor: "#fff", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, marginRight: 8, borderWidth: 1, borderColor: "#eee", alignItems: "center" },
  categoryChipText: { fontSize: 11, color: "#1A2E1A", fontWeight: "600" },
  categoryChipCount: { fontSize: 14, fontWeight: "bold", color: "#C4622D" },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  filterBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: "#eee" },
  filterBtnActive: { backgroundColor: "#1A2E1A" },
  filterBtnText: { fontSize: 11, color: "#888", fontWeight: "600" },
  filterBtnTextActive: { color: "#fff" },
  addBtn: { backgroundColor: "#1A2E1A", borderRadius: 12, padding: 14, alignItems: "center", marginBottom: 10 },
  addBtnText: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  quickAdd: { alignSelf: "center", paddingVertical: 4, marginTop: -4, marginBottom: 10 },
  quickAddText: { color: "#6B7468", fontSize: 13, textDecorationLine: "underline" },
  productCard: { backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#eee" },
  productRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  productEmoji: { fontSize: 26 },
  productName: { fontSize: 13, fontWeight: "600", color: "#1A2E1A" },
  productPrice: { fontSize: 12, color: "#C4622D", marginTop: 2 },
  productCategory: { fontSize: 11, color: "#888" },
  stockBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  stockBadgeText: { fontSize: 10, fontWeight: "600" },
  stockCount: { fontSize: 11, color: "#888" },
  salesRateText: { fontSize: 11, color: "#666", marginTop: 2 },
  deleteBtn: { backgroundColor: "#F8D7DA", borderRadius: 6, padding: 5 },
  deleteBtnText: { color: "#721C24", fontWeight: "600", fontSize: 11 },
  customerCard: { backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#eee", flexDirection: "row", alignItems: "center", gap: 10 },
  customerCardIcon: { fontSize: 28 },
  customerCardName: { fontSize: 14, fontWeight: "600", color: "#1A2E1A" },
  customerCardEmail: { fontSize: 12, color: "#888" },
  customerCardDate: { fontSize: 11, color: "#aaa", marginTop: 2 },
  adminProfileCard: { backgroundColor: "#1A2E1A", borderRadius: 20, padding: 24, alignItems: "center", marginBottom: 20 },
  adminProfileIcon: { fontSize: 60, marginBottom: 8 },
  adminProfileTitle: { fontSize: 22, fontWeight: "bold", color: "#fff" },
  adminProfileEmail: { fontSize: 13, color: "#aaa", marginTop: 4 },
  adminBadge: { backgroundColor: "#C4622D", borderRadius: 20, paddingHorizontal: 16, paddingVertical: 6, marginTop: 12 },
  adminBadgeText: { color: "#fff", fontWeight: "600", fontSize: 13 },
  logoutBtn: { backgroundColor: "#C4622D", borderRadius: 16, padding: 18, alignItems: "center", marginTop: 8 },
  logoutBtnText: { color: "#fff", fontSize: 16, fontWeight: "bold" },
  emptyBox: { alignItems: "center", marginTop: 40 },
  emptyEmoji: { fontSize: 50, marginBottom: 12 },
  emptyText: { fontSize: 18, fontWeight: "bold", color: "#1A2E1A" },
  topLogout: { borderWidth: 1, borderColor: "#DDE5DF", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  bottomTab: { flexDirection: "row", backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#eee", paddingBottom: 8, paddingTop: 8 },
  bottomTabBtn: { flex: 1, alignItems: "center", paddingVertical: 4 },
  bottomTabBtnActive: { borderTopWidth: 2, borderTopColor: "#1A2E1A" },
  bottomTabEmoji: { fontSize: 20 },
  bottomTabLabel: { fontSize: 9, color: "#888", marginTop: 2 },
  bottomTabLabelActive: { color: "#1A2E1A", fontWeight: "600" },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modal: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: "80%" },
  modalTitle: { fontSize: 20, fontWeight: "bold", color: "#1A2E1A", marginBottom: 16 },
  modalInput: { backgroundColor: "#F8F9FA", borderRadius: 12, padding: 14, fontSize: 14, marginBottom: 10, borderWidth: 1, borderColor: "#eee", color: "#1A2E1A" },
  modalBtns: { flexDirection: "row", gap: 12, marginTop: 8 },
  modalBtn: { flex: 1, borderRadius: 12, padding: 14, alignItems: "center" },
  liveRow: { flexDirection: "row", alignItems: "center", backgroundColor: "#E5FFE5", borderRadius: 12, padding: 10, marginBottom: 12, gap: 8 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#28a745" },
  liveText: { flex: 1, fontSize: 12, color: "#155724", fontWeight: "500" },
  refreshSmallBtn: { backgroundColor: "#1A2E1A", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  refreshSmallBtnText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  productsToggle: { backgroundColor: "#F0F8F0", borderRadius: 8, padding: 8, marginTop: 8, alignItems: "center" },
  productsToggleText: { color: "#1A2E1A", fontSize: 12, fontWeight: "600" },
  productsList: { backgroundColor: "#F8F9FA", borderRadius: 8, padding: 8, marginTop: 6 },
  orderedItem: { flexDirection: "row", alignItems: "center", paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: "#eee", gap: 8 },
  orderedItemEmoji: { fontSize: 18 },
  orderedItemName: { flex: 1, fontSize: 13, color: "#1A2E1A", fontWeight: "500" },
  orderedItemQty: { fontSize: 12, color: "#888" },
  orderedItemPrice: { fontSize: 13, color: "#C4622D", fontWeight: "600" },
  noItemsText: { fontSize: 12, color: "#888", textAlign: "center", padding: 8 },
  orderSection: { marginBottom: 16 },
  orderSectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 12, borderRadius: 12, marginBottom: 8 },
  orderSectionTitle: { fontSize: 15, fontWeight: "bold" },
  orderSectionCount: { fontSize: 20, fontWeight: "bold" },
  emptySectionBox: { backgroundColor: "#fff", borderRadius: 12, padding: 12, alignItems: "center", borderWidth: 1, borderColor: "#eee", marginBottom: 4 },
  emptySectionText: { fontSize: 13, color: "#aaa" },
  orderTime: { fontSize: 11, color: "#888" },
  ordersGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  orderBox: { width: "47%", borderRadius: 16, padding: 16, alignItems: "center" },
  orderBoxEmoji: { fontSize: 32, marginBottom: 8 },
  orderBoxCount: { fontSize: 32, fontWeight: "bold" },
  orderBoxLabel: { fontSize: 13, fontWeight: "600", marginTop: 4, textAlign: "center" },
  orderBoxTap: { fontSize: 10, marginTop: 6, opacity: 0.7 },
  backBtn: { backgroundColor: "#1A2E1A", borderRadius: 12, padding: 12, marginBottom: 12 },
  backBtnText: { color: "#fff", fontWeight: "600", fontSize: 14 },
  selectedHeader: { borderRadius: 16, padding: 16, alignItems: "center", marginBottom: 16, flexDirection: "row", gap: 12 },
  selectedHeaderEmoji: { fontSize: 30 },
  selectedHeaderTitle: { fontSize: 18, fontWeight: "bold", flex: 1 },
  selectedHeaderCount: { fontSize: 22, fontWeight: "bold" },
  revenueBox: { backgroundColor: "#E5FFE5", borderRadius: 16, padding: 20, alignItems: "center", marginBottom: 16 },
  revenueEmoji: { fontSize: 40, marginBottom: 8 },
  revenueAmount: { fontSize: 32, fontWeight: "bold", color: "#1A2E1A" },
  revenueLabel: { fontSize: 13, color: "#555", marginTop: 4 },
  reportBtn: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: "#FFF3CD", borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: "#eee" },
  reportBtnEmoji: { fontSize: 36 },
  reportBtnTitle: { fontSize: 16, fontWeight: "bold", color: "#856404" },
  reportBtnSub: { fontSize: 12, color: "#888", marginTop: 2 },
  filterChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: "#fff", borderWidth: 1, borderColor: "#eee", marginRight: 8 },
  filterChipActive: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  filterChipText: { fontSize: 13, color: "#888", fontWeight: "600" },
  filterChipTextActive: { color: "#fff" },
  reportBarCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#eee", gap: 10 },
  reportBarLabel: { fontSize: 13, color: "#1A2E1A", fontWeight: "500", marginBottom: 4 },
  reportBarBg: { height: 8, backgroundColor: "#eee", borderRadius: 4, overflow: "hidden" },
  reportBarFill: { height: 8, backgroundColor: "#1A2E1A", borderRadius: 4 },
  reportBarValue: { fontSize: 13, fontWeight: "bold", color: "#C4622D", minWidth: 60, textAlign: "right" },
  reportRank: { fontSize: 16, fontWeight: "bold", color: "#888", minWidth: 28 },
  reportInfoCard: { backgroundColor: "#fff", borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#eee", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  reportInfoLabel: { fontSize: 14, color: "#888" },
  reportInfoValue: { fontSize: 14, fontWeight: "bold", color: "#1A2E1A" },
  productSearchBox: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: "#eee" },
  productSearchInput: { flex: 1, fontSize: 14, color: "#1A2E1A" },
  productSearchClear: { fontSize: 16, color: "#888", paddingHorizontal: 8 },
  catDetailHeader: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: "#eee" },
  catDetailEmoji: { fontSize: 40 },
  catDetailTitle: { fontSize: 20, fontWeight: "bold", color: "#1A2E1A" },
  catDetailCount: { fontSize: 13, color: "#888", marginTop: 4 },
  orderLinks: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 6, marginBottom: 2 },
  orderLinkBtn: { borderWidth: 1.5, borderColor: "#1A2E1A", borderRadius: 18, paddingHorizontal: 12, paddingVertical: 5 },
  orderLinkText: { fontSize: 12, fontWeight: "800", color: "#1A2E1A" },
  noPin: { fontSize: 11, color: "#999" },
  cancelledNote: { fontSize: 12, color: "#B3261E", fontWeight: "700", marginTop: 4 },
  deleteSmall: { alignSelf: "flex-start", borderWidth: 1.5, borderColor: "#B3261E", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 },
  deleteSmallText: { color: "#B3261E", fontSize: 12, fontWeight: "800" },
});






















































































