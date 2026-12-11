/* =========================================================================
   api.js  (js/core/api.js)
   One place that talks to the Django API.
   ========================================================================= */
(function (global) {
  "use strict";

  // Backend address. Default "" = same address as the page, so devserver.py can proxy /api/*.
  // To call a backend directly instead, open a page once with  ?api=http://192.168.1.25:8000
  // It is remembered in this browser. Use  ?api=reset  to go back to the default.
  const DEFAULT_API_BASE = ""; // "" = same address as this page (used with devserver.py proxy)
  const API_KEY = "agroflow:v1:apibase";
  function resolveApiBase() {
    try {
      const q = new URLSearchParams(location.search).get("api");
      if (q === "reset") localStorage.removeItem(API_KEY);
      else if (q) localStorage.setItem(API_KEY, q.replace(/\/+$/, ""));
      return localStorage.getItem(API_KEY) || DEFAULT_API_BASE;
    } catch (e) {
      return DEFAULT_API_BASE;
    }
  }

  const CONFIG = {
    API_BASE: resolveApiBase(),
    ENDPOINTS: {
      csrf: "/api/auth/csrf/",
      register: "/api/auth/register/",
      login: "/api/auth/login/",
      logout: "/api/auth/logout/",
      me: "/api/auth/me/",
      farms: "/api/farms/",
    },
    PAGES: (function (r) {
      return {
        signIn: r + "pages/auth/login.html",
        signUp: r + "pages/auth/register.html",
        app: r + "pages/app.html"
      };
    })(new URL("../../", (document.currentScript || {}).src || location.href).href),
    FARM_ENDPOINTS: {
      flocks: "/api/farms/{farm}/flocks/",
      activities: "/api/farms/{farm}/activities/",
      production: "/api/farms/{farm}/production/",
      sales: "/api/farms/{farm}/sales/",
      purchases: "/api/farms/{farm}/purchases/",
      expenses: "/api/farms/{farm}/expenses/",
      parties: "/api/farms/{farm}/parties/",
      items: "/api/farms/{farm}/items/",
      units: "/api/units/",
      openingPosition: "/api/farms/{farm}/opening-position/",
      adjustments: "/api/farms/{farm}/adjustments/",
      adjustmentsCreate: "/api/farms/{farm}/adjustments/create/",
      // Direct stock adjustment (Loss, Theft, Discrepancy). Does not edit the original transaction.
      stockAdjust: "/api/farms/{farm}/stock-adjust/",
      payments: "/api/farms/{farm}/payments/",
      // Financial, operations and alert summary for the Dashboard. Takes ?days=30 (or 7, 90 ...).
      dashboard: "/api/farms/{farm}/dashboard/",
      reports: "/api/farms/{farm}/reports/",
      notifications: "/api/farms/{farm}/notifications/",
      targets: "/api/farms/{farm}/targets/",
      forecasts: "/api/farms/{farm}/forecasts/",
      // Users & Permissions: the farm's team members.
      members: "/api/farms/{farm}/members/",
    },
    DEFAULTS: { eggUnitId: 2, eggItemId: null },
  };

  const LS = {
    get: function (k, d) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch {
        return d;
      }
    },
    set: function (k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch { }
    },
    del: function (k) {
      try {
        localStorage.removeItem(k);
      } catch { }
    },
  };

  const wait = function (ms) {
    return new Promise(function (r) {
      setTimeout(r, ms);
    });
  };

  const cookie = function (n) {
    const m = document.cookie.match(new RegExp("(^|; )" + n + "=([^;]*)"));
    return m ? decodeURIComponent(m[2]) : "";
  };

  const K_MOCK = "agroflow:v1:mock";
  const K_USERS = "agroflow:v1:users";
  const K_SESSION = "agroflow:v1:session";
  const K_FARMS = "agroflow:v1:farms:";
  const K_FARM_CACHE = "agroflow:v1:farmcache:";
  const K_EGG_ITEM = "agroflow:v1:eggitem:";

  const qp = new URLSearchParams(location.search);
  if (qp.get("mock") === "1") LS.set(K_MOCK, true);
  if (qp.get("mock") === "0") LS.del(K_MOCK);
  const isMock = !!LS.get(K_MOCK, false);

  const ALIAS = { password2: "confirm_password", name: "full_name" };
  const MESSAGE_KEYS = ["detail", "message", "non_field_errors", "error"];

  function firstText(v) {
    if (Array.isArray(v)) return firstText(v[0]);
    if (v && typeof v === "object") {
      const k = Object.keys(v)[0];
      return k === undefined ? "" : firstText(v[k]);
    }
    return v == null ? "" : String(v);
  }

  function normalize(data, status, fallback) {
    const fields = {};
    let message = "";
    if (data && typeof data === "object") {
      const src = data.error && typeof data.error === "object" ? data.error : data;
      if (src.fields && typeof src.fields === "object") {
        for (const k in src.fields) fields[ALIAS[k] || k] = firstText(src.fields[k]);
      }
      for (const k in src) {
        if (k === "fields" || k === "code") continue;
        const text = firstText(src[k]);
        if (!text) continue;
        if (MESSAGE_KEYS.includes(k)) message = message || text;
        else if (!fields[ALIAS[k] || k]) fields[ALIAS[k] || k] = text;
      }
      if (typeof data.error === "string") message = message || data.error;
    }
    if (!message) {
      message = fallback
        || (status === 0 ? "Network problem. Check your connection and try again."
          : status === 429 ? "Too many attempts. Wait a few minutes and try again."
          : status >= 500 ? "Something went wrong on our side. Please try again."
          : "We could not complete that request.");
    }
    return { fields: fields, message: message };
  }

  function ApiError(status, data, fallback) {
    const n = normalize(data, status, fallback);
    Error.call(this, n.message);
    // Error.call() does not set the message on "this", so set it explicitly.
    // Without this, err.message was always empty and failed saves showed a blank error.
    this.message = n.message;
    this.name = "ApiError";
    this.status = status;
    this.fields = n.fields;
    this.data = data;
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  async function csrfToken(force) {
    const existing = cookie("csrftoken");
    if (existing && !force) return existing;
    try {
      const res = await fetch(CONFIG.API_BASE + CONFIG.ENDPOINTS.csrf, {
        credentials: "include",
        headers: { Accept: "application/json" }
      });
      let d = null;
      try { d = await res.json(); } catch { }
      return (d && (d.csrfToken || d.csrf_token)) || cookie("csrftoken") || "";
    } catch {
      return "";
    }
  }

  async function request(method, path, body, retried) {
    const headers = { Accept: "application/json" };
    const isForm = typeof FormData !== "undefined" && body instanceof FormData; // the browser sets the multipart header itself
    if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
    if (method !== "GET") headers["X-CSRFToken"] = await csrfToken(!!retried);
    let res;
    try {
      res = await fetch(CONFIG.API_BASE + path, {
        method: method,
        credentials: "include",
        headers: headers,
        cache: "no-store",
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, null);
    }
    let data = null;
    try { data = await res.json(); } catch { }
    if (res.status === 403 && method !== "GET" && !retried) {
      return request(method, path, body, true);
    }
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }

  const mock = {
    session: function () { return LS.get(K_SESSION, null); },
    register: async function (p) {
      await wait(400);
      const email = String(p.email || "").trim().toLowerCase();
      const users = LS.get(K_USERS, {});
      if (users[email]) throw new ApiError(400, { email: ["A user with this email already exists."] });
      if (String(p.password || "").length < 8) throw new ApiError(400, { password: ["This password is too short."] });
      if (p.password !== p.password2) throw new ApiError(400, { password2: ["Passwords do not match."] });
      users[email] = { full_name: p.full_name, password: p.password };
      LS.set(K_USERS, users);
      const user = { full_name: p.full_name, email: email };
      LS.set(K_SESSION, user);
      return { user: user, message: "Account created successfully." };
    },
    login: async function (p) {
      await wait(400);
      const email = String(p.email || "").trim().toLowerCase();
      const u = LS.get(K_USERS, {})[email];
      if (!u || u.password !== p.password) throw new ApiError(400, { non_field_errors: ["Unable to log in with provided credentials."] });
      const user = { full_name: u.full_name, email: email };
      LS.set(K_SESSION, user);
      return { user: user, message: "Login successful." };
    },
    me: async function () {
      await wait(120);
      const s = mock.session();
      if (!s) throw new ApiError(401, { detail: "Authentication credentials were not provided." });
      return s;
    },
    logout: async function () { LS.del(K_SESSION); return {}; },
    listFarms: async function () {
      await wait(250);
      const s = mock.session();
      if (!s) throw new ApiError(401, { detail: "Authentication credentials were not provided." });
      return LS.get(K_FARMS + s.email, []);
    },
    createFarm: async function (v) {
      await wait(300);
      const s = mock.session();
      if (!s) throw new ApiError(401, { detail: "Authentication credentials were not provided." });
      const list = LS.get(K_FARMS + s.email, []);
      const farm = {
        id: Date.now().toString(36),
        name: v.name,
        location: v.location || "",
        contact_info: v.contact_info || "",
        role: "OWNER",
        settings: {
          currency: v.currency || "NGN",
          timezone: v.timezone || "Africa/Lagos",
          unit_system: v.unit_system || "metric"
        }
      };
      list.push(farm);
      LS.set(K_FARMS + s.email, list);
      return farm;
    },
  };

  const farmUrl = function (key, farmId) {
    return CONFIG.FARM_ENDPOINTS[key].replace("{farm}", encodeURIComponent(farmId));
  };

  const toId = function (v) {
    return (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v);
  };

  const listOf = function (d) {
    return (Array.isArray(d) ? d : (d && (d.results || d.items || d.units)) || []);
  };

  // A list of plain names (states, cities). Empty and null entries are dropped.
  const nameList = function (d) {
    return listOf(d)
      .map(function (x) { return x == null ? "" : String(x).trim(); })
      .filter(Boolean);
  };

  const noList = function (err) {
    return err && (err.status === 404 || err.status === 405);
  };

  // ---------- server data: pagination + number parsing ----------
  const n = function (v) { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
  // When a record was created. Servers name this differently, so accept the common names.
  const stampOf = function (x) {
    return x.created_at || x.entry_timestamp || x.created || x.timestamp || x.created_on || x.updated_at || x.modified_at || "";
  };

  // DRF gives absolute "next" URLs; request() adds API_BASE itself, so keep only path + query.
  const toPath = function (u) {
    try { const x = new URL(u, CONFIG.API_BASE); return x.pathname + x.search; } catch { return null; }
  };

  // Follows every "next" link so all records load, not just the first page.
  // The first page tells us how many records there are, so when the server uses page numbers the remaining
  // pages are fetched a few at a time in parallel instead of one after another. Any other kind of paging
  // (cursor, offset) falls back to following "next" one page at a time, exactly as before.
  async function listAll(path) {
    const first = await request("GET", path);
    if (Array.isArray(first)) return first;
    const firstRows = (first && first.results) || [];
    if (first && first.next && firstRows.length && Number.isFinite(Number(first.count))) {
      const next = toPath(first.next);
      const pages = Math.ceil(Number(first.count) / firstRows.length);
      if (next && /[?&]page=2(&|$)/.test(next) && pages > 2 && pages <= 200) {
        const pageUrl = function (n) { return next.replace(/([?&]page=)\d+/, "$1" + n); };
        const out = [firstRows];
        for (let start = 2; start <= pages; start += 5) {
          const batch = [];
          for (let n = start; n < start + 5 && n <= pages; n++) batch.push(request("GET", pageUrl(n)));
          (await Promise.all(batch)).forEach(function (d) { out.push((d && d.results) || []); });
        }
        return [].concat.apply([], out);
      }
    }
    let url = first && first.next ? toPath(first.next) : null, out = firstRows.slice(), guard = 0;
    while (url && guard++ < 200) {
      const d = await request("GET", url);
      if (Array.isArray(d)) return out.concat(d);
      out = out.concat((d && d.results) || []);
      url = d && d.next ? toPath(d.next) : null;
    }
    return out;
  }

  const ACTIVITY_LABELS = {
    FEED_CONSUMPTION: "Feed consumption", MORTALITY: "Mortality", VACCINATION: "Vaccination",
    MEDICATION: "Medication", FLOCK_CHANGE: "Flock change", LOSS: "Damage", OTHER: "Others"
  };

  const normFlock = function (f) {
    return {
      id: f.id, identifier: f.identifier, breed: f.breed || "",
      arrival_date: f.arrival_date, age_at_arrival: f.age_at_arrival,
      starting_count: n(f.initial_count), current_count: n(f.current_count),
      mortality_rate: n(f.mortality_rate), stage: f.stage || "", status: f.status || "",
      created_at: stampOf(f), created_by: f.created_by_name || ""
    };
  };
  const normProduction = function (p) {
    return {
      // "item" is kept so a stock adjustment on a production row knows which item to move.
      id: p.id, flock: p.flock, item: idOf(p.item), date: p.event_date,
      collected: n(p.quantity_collected), damaged: n(p.quantity_damaged), saleable: n(p.quantity_saleable),
      notes: p.notes || "",
      // Each quantity now has its own unit (Egg, Tray, Crate). Older records only had a single "unit",
      // so fall back to that when the new fields are missing.
      unit_collected: unitOf(p.unit_collected != null ? p.unit_collected : p.unit),
      unit_damaged: unitOf(p.unit_damaged != null ? p.unit_damaged : p.unit),
      // Saleable is calculated by the backend; use its unit if it sends one, otherwise the collected unit.
      unit_saleable: unitOf(p.unit_saleable != null ? p.unit_saleable : (p.unit_collected != null ? p.unit_collected : p.unit)),
      // kept so any existing table column that reads "packaging" still shows something
      packaging: unitOf(p.unit_collected != null ? p.unit_collected : (p.unit != null ? p.unit : p.packaging)),
      recorded_by: p.created_by_name || "", created_at: stampOf(p), created_by: p.created_by_name || ""
    };
  };
  const normActivity = function (a) {
    return {
      id: a.id, flock: a.flock || null, code: a.activity_type,
      type: ACTIVITY_LABELS[a.activity_type] || a.activity_type,
      date: a.event_date, details: a.notes || (a.quantity != null ? String(n(a.quantity)) : ""),
      quantity: a.quantity != null ? n(a.quantity) : null,
      // The raw notes, kept apart from "details" (which falls back to the quantity) so Adjust shows the real value.
      notes: a.notes || "",
      // The item used (feed, medication) as an id plus a readable name, so the Farm Activities table can show
      // an "Item" column. Both are empty when the backend does not send an item for this activity.
      item: idOf(a.item),
      item_name: a.item_name || nameOf(a.item) || "",
      // The unit of the quantity (Bag, Kg ...). Empty when the backend does not send one.
      unit: unitOf(a.unit_name != null ? a.unit_name : a.unit),
      created_at: stampOf(a), created_by: a.created_by_name || ""
    };
  };

  // Server decimals arrive as strings ("150.00"); the UI works with numbers.
  // The server calls the date "event_date"; the UI calls it "date".
  // A sale on the server is a customer ("party") plus one or more line items, each with an item,
  // quantity, unit, unit price and total. The table shows one row per sale, so lines are summed up here.
  const idOf = function (v) { return v && typeof v === "object" ? v.id : v; };
  const nameOf = function (v) { return v && typeof v === "object" ? (v.name || "") : ""; };
  // A line's unit may arrive as a plain string ("Crate") or, on some backends, as an object with a name.
  const unitOf = function (v) {
    if (v && typeof v === "object") return v.name || v.abbreviation || "";
    return v == null ? "" : String(v);
  };
  // The unit of a sale or purchase line. Servers differ: it may be a plain string, an object, or sent
  // beside a numeric id as unit_name / unit_display / unit_abbreviation. A bare number (an id) is never shown.
  const lineUnit = function (l) {
    const found = [l.unit_name, l.unit_display, l.unit_abbreviation, l.unit_label, l.unit]
      .map(unitOf)
      .find(function (t) { return t && !/^\d+$/.test(t); });
    return found || "";
  };
  // Payment fields shared by sales, purchases and expenses. If the server did not send an
  // outstanding balance, work it out from the total and the amount paid.
  const paymentOf = function (x, total) {
    const paid = n(x.amount_paid);
    const owed = x.outstanding_balance != null
      ? n(x.outstanding_balance)
      : (x.amount_owed != null ? n(x.amount_owed) : Math.max(0, total - paid));
    return { amount_paid: paid, outstanding_balance: owed };
  };
  // One later payment made against a sale, purchase or expense.
  const normPayment = function (p) {
    return {
      id: p.id,
      date: p.event_date || p.date || "",
      amount: n(p.amount),
      method: String(p.payment_method || p.method || "").toUpperCase(),
      reference: p.reference || "",
      created_by: p.created_by_name || ""
    };
  };
  const paymentsOf = function (x) {
    return (Array.isArray(x.payments) ? x.payments : []).map(normPayment);
  };
  const normSale = function (x) {
    const lines = (Array.isArray(x.lines) ? x.lines : []).map(function (l) {
      return {
        item: idOf(l.item), item_name: l.item_name || nameOf(l.item),
        // The flock the birds came from (only set when birds were sold from a specific flock).
        flock: idOf(l.flock),
        quantity: n(l.quantity), unit: lineUnit(l), unit_price: n(l.unit_price), total: n(l.total)
      };
    });
    const sum = function (k) { return lines.reduce(function (t, l) { return t + l[k]; }, 0); };
    // The sale total is the amount after the discount. The server may call it total_amount or total.
    const total = x.total_amount != null ? n(x.total_amount) : (x.total != null ? n(x.total) : sum("total"));
    const pay = paymentOf(x, total);
    return {
      id: x.id, date: x.event_date,
      party: idOf(x.party),
      customer: x.party_name || x.customer_name || nameOf(x.party) || (typeof x.customer === "string" ? x.customer : ""),
      lines: lines,
      product: lines.map(function (l) { return l.item_name; }).filter(Boolean).join(", ") || (typeof x.product === "string" ? x.product : ""),
      quantity: lines.length ? sum("quantity") : n(x.quantity),
      unit: (lines.length && lines[0].unit) || unitOf(x.unit),
      price: lines.length ? lines[0].unit_price : n(x.price),
      discount_type: String(x.discount_type || "FIXED").toUpperCase(),
      discount_value: n(x.discount_value),
      total: total,
      // Calculated by the backend from the weighted average cost. null when the server does not send them.
      total_cost_of_goods: x.total_cost_of_goods != null ? n(x.total_cost_of_goods) : null,
      gross_profit: x.gross_profit != null ? n(x.gross_profit) : null,
      amount_paid: pay.amount_paid,
      outstanding_balance: pay.outstanding_balance,
      payments: paymentsOf(x),
      notes: x.notes || "",
      created_at: stampOf(x), created_by: x.created_by_name || ""
    };
  };
  // A purchase on the server has the same shape as a sale: a supplier ("party") plus one or more
  // line items. The table shows one row per purchase, so the lines are summed up here.
  const normPurchase = function (x) {
    const lines = (Array.isArray(x.lines) ? x.lines : []).map(function (l) {
      return {
        item: idOf(l.item), item_name: l.item_name || nameOf(l.item),
        quantity: n(l.quantity), unit: lineUnit(l), unit_price: n(l.unit_price), total: n(l.total)
      };
    });
    const sum = function (k) { return lines.reduce(function (t, l) { return t + l[k]; }, 0); };
    const totalCost = x.total_amount != null ? n(x.total_amount) : (lines.length ? sum("total") : n(x.total_cost));
    const pay = paymentOf(x, totalCost);
    return {
      id: x.id, date: x.event_date,
      party: idOf(x.party),
      supplier: x.party_name || x.supplier_name || nameOf(x.party) || (typeof x.supplier === "string" ? x.supplier : ""),
      lines: lines,
      item: lines.map(function (l) { return l.item_name; }).filter(Boolean).join(", ") || (typeof x.item === "string" ? x.item : ""),
      quantity: lines.length ? sum("quantity") : n(x.quantity),
      unit: (lines.length && lines[0].unit) || lineUnit(x),
      unit_cost: lines.length ? lines[0].unit_price : n(x.unit_cost),
      total_cost: totalCost,
      // Receipt status ("Received" / "Ordered"). Empty when the server does not send one yet.
      status: String(x.receipt_status || x.status || ""),
      amount_paid: pay.amount_paid,
      outstanding_balance: pay.outstanding_balance,
      payments: paymentsOf(x),
      notes: x.notes || "",
      created_at: stampOf(x), created_by: x.created_by_name || ""
    };
  };
  // One adjustment (a correction made to a record). "changes" is a list of { field, old_value, new_value };
  // it is parsed here in case the server sends it as a JSON string.
  const normAdjustment = function (x) {
    let changes = x.changes;
    if (typeof changes === "string") { try { changes = JSON.parse(changes); } catch (e) { changes = []; } }
    if (!Array.isArray(changes)) changes = [];
    return {
      id: x.id,
      date: x.entry_timestamp || x.created_at || x.event_date || "",
      target_model: String(x.target_model || ""),
      target_id: idOf(x.target_id),
      reason: String(x.reason || ""),
      notes: x.notes || "",
      changes: changes.map(function (c) { return { field: c.field, old_value: c.old_value, new_value: c.new_value }; }),
      created_at: x.entry_timestamp || x.created_at || "",
      created_by: x.created_by_name || ""
    };
  };
  // An expense can be linked to a supplier ("party"). The backend calls the free text "notes";
  // the UI calls it "description". The supplier name is filled in by the app from the supplier lookup
  // when the server only sends the id.
  const normExpense = function (x) {
    const amount = n(x.amount);
    const pay = paymentOf(x, amount);
    return {
      id: x.id, date: x.event_date,
      party: idOf(x.party),
      supplier: x.party_name || x.supplier_name || nameOf(x.party) || (typeof x.supplier === "string" ? x.supplier : ""),
      category: x.category || "",
      description: x.notes || x.description || "",
      amount: amount, payment_details: x.payment_details || "",
      amount_paid: pay.amount_paid,
      outstanding_balance: pay.outstanding_balance,
      payments: paymentsOf(x),
      created_at: stampOf(x), created_by: x.created_by_name || ""
    };
  };

  // ---------- Inventory: units, items and unit conversions ----------
  const normUnit = function (u) {
    return { id: u.id, name: u.name || u.abbreviation || "", abbreviation: u.abbreviation || "" };
  };
  const normInventoryItem = function (i) {
    return {
      id: i.id, name: i.name || "",
      category: String(i.category || "").toUpperCase(),
      base_unit: idOf(i.base_unit),
      base_unit_name: i.base_unit_name || i.base_unit_display || nameOf(i.base_unit) || "",
      is_stock_tracked: !!i.is_stock_tracked,
      // The stock on hand as sent by the server (null when the server does not send it).
      current_stock: i.current_stock != null ? n(i.current_stock) : null,
      // Valuation calculated by the backend (weighted average cost). null when the server does not send them.
      current_average_cost: i.current_average_cost != null ? n(i.current_average_cost) : null,
      total_stock_value: i.total_stock_value != null ? n(i.total_stock_value) : null,
      // false once the item has been archived (soft-deleted) on the server
      is_active: i.is_active !== false,
      // When the item last changed. Falls back to the created time; empty when the server sends neither.
      updated_at: i.updated_at || i.modified_at || i.created_at || ""
    };
  };
  const normConversion = function (c) {
    return {
      id: c.id, unit: idOf(c.unit),
      unit_name: c.unit_name || c.unit_display || nameOf(c.unit) || "",
      factor: n(c.factor), is_base_unit: !!c.is_base_unit
    };
  };

  // One stock movement (a row of the stock ledger). The raw server fields (event_date, source_type,
  // direction, quantity, notes ...) are kept as they are, so the History window keeps working.
  // The money fields become numbers, or null when the server does not send them.
  const normStockMovement = function (m) {
    return Object.assign({}, m, {
      unit_cost: m.unit_cost != null ? n(m.unit_cost) : null,
      total_value: m.total_value != null ? n(m.total_value) : null
    });
  };

  // The dashboard summary from the server. Decimals may arrive as strings ("150.00"), so every number is
  // parsed here and the Dashboard can use the values directly. Field names are kept as the server sends them
  // (for example "party__name" on a recent sale). A missing section becomes an empty one.
  const normDashboard = function (d) {
    d = d || {};
    const nums = function (o) {
      const out = {};
      Object.keys(o || {}).forEach(function (k) { out[k] = n(o[k]); });
      return out;
    };
    const ra = d.recent_activity || {};
    const al = d.alerts || {};
    return {
      financial: nums(d.financial),
      cash_flow: nums(d.cash_flow),
      operations: nums(d.operations),
      recent_activity: {
        recent_sales: (Array.isArray(ra.recent_sales) ? ra.recent_sales : []).map(function (x) {
          return Object.assign({}, x, {
            total_amount: n(x.total_amount),
            // null when the server does not send a profit for this sale
            gross_profit: x.gross_profit != null ? n(x.gross_profit) : null
          });
        }),
        recent_expenses: (Array.isArray(ra.recent_expenses) ? ra.recent_expenses : []).map(function (x) {
          return Object.assign({}, x, { amount: n(x.amount) });
        })
      },
      alerts: {
        low_stock_items: (Array.isArray(al.low_stock_items) ? al.low_stock_items : []).map(function (x) {
          return Object.assign({}, x, { current_stock: n(x.current_stock) });
        })
      },
      period: d.period || {}
    };
  };

  // ---------- Records page: stats, trend and breakdown ----------
  // Each Records tab -> its base endpoint plus the sub-paths the backend exposes.
  // "stats" feeds the summary cards (values + a "trends" object), "trend" feeds the main chart,
  // "breakdown" feeds the donut chart. null means that tab has no such endpoint.
  // breakdownDated: false means the breakdown is a snapshot, so no date range is sent with it.
  // If a path is wrong for your backend, fix it here (one line per tab).
  const REPORT_ENDPOINTS = {
    production: { base: "production", stats: "stats/", trend: "trend/", breakdown: null },
    sales:      { base: "sales",      stats: "stats/", trend: "trend/", breakdown: "by-customer/", breakdownDated: true },
    purchase:   { base: "purchases",  stats: "stats/", trend: "trend/", breakdown: null },
    expense:    { base: "expenses",   stats: "stats/", trend: "trend/", breakdown: "by-category/", breakdownDated: true },
    flock:      { base: "flocks",     stats: "stats/", trend: null,     breakdown: "by-stage/",    breakdownDated: false },
    // The backend has no /activities/by-type/ endpoint. The "By Type" donut reads stats.by_type instead,
    // so the breakdown request is switched off (it only produced a harmless 404).
    activity:   { base: "activities", stats: "stats/", trend: "trend/", breakdown: null },
    inventory:  { base: "items",      stats: "stats/", trend: "trend/", breakdown: "by-category/", breakdownDated: true }
  };

  // Keys whose values are text labels, so a numeric-looking string there is NOT turned into a number.
  const LABEL_KEYS = ["date", "day", "label", "name", "customer", "category", "stage", "type", "party", "party_name", "period", "unit",
    "identifier", "flock", "item", "week_start", "last_order", "at", "entry_timestamp", "target", "segment", "reason", "text", "severity", "metric", "as_of", "group", "key", "title", "desc", "icon", "actor", "recorded_by"];

  // Decimals arrive as strings ("150.00"); the charts and cards need numbers. Works on any nested shape.
  function numDeep(v, key) {
    if (Array.isArray(v)) return v.map(function (x) { return numDeep(x); });
    if (v && typeof v === "object") {
      const o = {};
      Object.keys(v).forEach(function (k) { o[k] = numDeep(v[k], k); });
      return o;
    }
    if (typeof v === "string" && LABEL_KEYS.indexOf(key) === -1 && /^-?\d+(\.\d+)?$/.test(v.trim())) return parseFloat(v);
    return v;
  }

  // A trend or breakdown response may be a bare array or wrapped in an object.
  function unwrapList(d) {
    if (Array.isArray(d)) return d;
    if (!d || typeof d !== "object") return [];
    const inner = d.results || d.data || d.trend || d.series || d.items || d.breakdown;
    return Array.isArray(inner) ? inner : [];
  }

  // Local YYYY-MM-DD (toISOString would shift the day for users ahead of or behind UTC).
  const ymd = function (d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };

  // range is { days: 30 } or { start_date: "2026-01-01", end_date: "2026-11-13" }.
  // range.activity_type (optional, Farm Activities only) narrows stats and trend to one type, for example
  // "FEED_CONSUMPTION". It is only added when withType is true, so the breakdown request never carries it.
  function reportQuery(range, withType) {
    range = range || {};
    const p = [];
    if (range.start_date && range.end_date) {
      p.push("start_date=" + encodeURIComponent(range.start_date), "end_date=" + encodeURIComponent(range.end_date));
    } else {
      p.push("days=" + Math.max(1, parseInt(range.days, 10) || 30));
    }
    if (withType && range.activity_type) p.push("activity_type=" + encodeURIComponent(range.activity_type));
    return "?" + p.join("&");
  }

  // Turns the date-range dropdown value into a range object.
  // preset: "7d" | "30d" | "90d" | "year". For "custom" the view builds { start_date, end_date } itself.
  function presetRange(preset) {
    if (preset === "year") {
      const now = new Date();
      return { start_date: ymd(new Date(now.getFullYear(), 0, 1)), end_date: ymd(now) };
    }
    return { days: ({ "7d": 7, "30d": 30, "90d": 90 })[preset] || 30 };
  }

  // The server wants the id of a party (customer or supplier), but the form lets the user type a name.
  // Find the party with that name, or create it if it is new.
  async function partyIdFor(farmId, name, type, field) {
    const wanted = String(name || "").trim();
    const label = type === "SUPPLIER" ? "supplier" : "customer";
    const fail = function (status, msg) {
      const d = {};
      d[field] = [msg];
      return new ApiError(status, d);
    };
    let parties;
    try {
      parties = type === "SUPPLIER" ? await AgroAPI.listSuppliers(farmId) : await AgroAPI.listCustomers(farmId);
    } catch (err) {
      throw fail(err.status || 0, label.charAt(0).toUpperCase() + label.slice(1) + "s could not be loaded from the server (" + (err.status || "no response") + ").");
    }
    const found = parties.find(function (c) { return c.name.trim().toLowerCase() === wanted.toLowerCase(); });
    if (found) return found.id;
    try {
      const created = await request("POST", farmUrl("parties", farmId), { name: wanted, party_type: type });
      if (created && created.id) return created.id;
    } catch (err) {
      const why = (err.fields && Object.keys(err.fields).length ? firstText(Object.values(err.fields)) : "") || err.message;
      throw fail(err.status || 0, "This " + label + " could not be saved: " + why);
    }
    throw fail(0, "This " + label + " could not be saved on the server.");
  }
  const customerIdFor = function (farmId, name) { return partyIdFor(farmId, name, "CUSTOMER", "customer"); };
  const supplierIdFor = function (farmId, name) { return partyIdFor(farmId, name, "SUPPLIER", "supplier"); };

  // No longer used by the Production form (the user now picks the item), but kept in case
  // something else still needs a default egg item.
  async function eggItemId(farmId) {
    if (CONFIG.DEFAULTS.eggItemId) return CONFIG.DEFAULTS.eggItemId;
    const cached = LS.get(K_EGG_ITEM + farmId, null);
    if (cached) return cached;
    try {
      // listAll, so the egg item is found even if it is not on the first page
      const egg = (await listAll(farmUrl("items", farmId))).find(function (i) {
        return i.category === "EGG" && i.is_active !== false;
      });
      if (egg) {
        LS.set(K_EGG_ITEM + farmId, egg.id);
        return egg.id;
      }
    } catch (err) {
      if (!noList(err)) throw err;
    }
    let unitId = CONFIG.DEFAULTS.eggUnitId;
    if (!unitId) {
      try {
        const u = listOf(await request("GET", CONFIG.FARM_ENDPOINTS.units)).find(function (x) {
          return String(x.abbreviation).toLowerCase() === "egg";
        });
        if (u) unitId = u.id;
      } catch (err) {
        if (!noList(err)) throw err;
      }
    }
    if (!unitId) {
      const created = await request("POST", CONFIG.FARM_ENDPOINTS.units, {
        name: "Egg",
        abbreviation: "egg"
      });
      unitId = created && created.id;
    }
    const item = await request("POST", farmUrl("items", farmId), {
      name: "Fresh Eggs",
      category: "EGG",
      base_unit: unitId,
      is_stock_tracked: true
    });
    if (!item || !item.id) {
      throw new ApiError(0, null, "The egg item could not be set up on the server.");
    }
    LS.set(K_EGG_ITEM + farmId, item.id);
    return item.id;
  }

  // ---------- Missing-cost warning ----------
  // Feed, medication and vaccination usage is costed as quantity x the item's average purchase cost.
  // If the item was never purchased, that cost is 0, so cost reports would look better than they really are.
  // The activity is still saved (free samples and forgotten purchases are real), but the user is told.
  const missingCostMessage = function (itemName) {
    return "Warning: \"" + itemName + "\" has no recorded cost. The usage was saved, but cost reports will show 0 for it until you record a Purchase for this item.";
  };
  // Shows the message with the app's toast() if there is one, otherwise only logs it.
  // The toast is called as toast(message, "warning"); a toast that ignores the second argument still works.
  const notifyWarning = function (message) {
    try {
      if (typeof global.toast === "function") global.toast(message, "warning");
      else console.warn(message);
    } catch (e) {
      console.warn(message);
    }
  };

  // Feed consumption must be linked to an inventory item, with the quantity in that item's base unit,
  // so the backend can deduct stock, record cost and build the feed forecast.
  // Returns { item, quantity, name, no_cost }. The quantity is already converted and rounded to 2 places.
  // no_cost is true when the server reports the item's average cost as 0 (it has never been purchased).
  async function resolveFeedLink(farmId, v) {
    const wanted = String(v.feed_item || "").trim().toLowerCase();
    const items = await AgroAPI.listItems(farmId);
    const item = items.find(function (i) { return String(i.name).trim().toLowerCase() === wanted; });
    if (!item) throw new ApiError(0, { feed_item: ["Choose a feed item from your inventory."] });

    const typed = String(v.unit || "").trim().toLowerCase();
    const units = await AgroAPI.listUnits();
    const chosen = units.find(function (u) {
      return String(u.name).toLowerCase() === typed || String(u.abbreviation || "").toLowerCase() === typed;
    });

    let factor = 1;
    const isBase = chosen
      ? String(chosen.id) === String(item.base_unit)
      : typed === String(item.base_unit_name || "").toLowerCase();
    if (!isBase) {
      const convs = chosen ? await AgroAPI.listConversions(farmId, item.id) : [];
      const conv = chosen && convs.find(function (c) { return String(c.unit) === String(chosen.id); });
      if (!conv) {
        throw new ApiError(0, { unit: ["No conversion from " + v.unit + " to " + item.base_unit_name + " is set for " + item.name + ". Add it in Inventory first."] });
      }
      factor = conv.factor;
    }
    return {
      item: item.id,
      quantity: Math.round(Number(v.quantity) * factor * 100) / 100,
      name: item.name,
      // Only true when the server actually sent a cost and it is zero. If the server sends no cost
      // at all (null), nothing is known, so no warning is raised.
      no_cost: item.current_average_cost != null && item.current_average_cost <= 0
    };
  }

  // Medication and Vaccination let the user type a name that is not in Inventory yet.
  // This makes sure an item with that name exists: if it does not, it is created as a stock-tracked
  // MEDICINE item. The new item's base unit is the unit the user typed (so the quantity needs no
  // conversion), falling back to Piece / Bottle / Vial / Sachet, then to the first unit on the server.
  // Returns true when a new item had to be created (a brand new item has never been purchased).
  async function ensureMedicineItem(farmId, name, unitName) {
    const wanted = String(name || "").trim().toLowerCase();
    if (!wanted) return false;
    const items = await AgroAPI.listItems(farmId);
    const exists = items.some(function (i) { return String(i.name).trim().toLowerCase() === wanted; });
    if (exists) return false;

    const units = await AgroAPI.listUnits();
    const typed = String(unitName || "").trim().toLowerCase();
    const typedUnit = typed && units.find(function (u) {
      return String(u.name).toLowerCase() === typed || String(u.abbreviation || "").toLowerCase() === typed;
    });
    const fallback = units.find(function (u) { return /^(piece|bottle|vial|sachet)$/i.test(u.name); });
    const base = typedUnit || fallback || units[0];
    if (!base) throw new ApiError(0, null, "No units are set up on the server, so the new medicine could not be created.");

    await AgroAPI.createItem(farmId, {
      name: String(name).trim(),
      category: "MEDICINE",
      base_unit: base.id,
      is_stock_tracked: true
    });
    return true;
  }

  // Maps the form's field names to the names the backend expects.
  // warnings (optional array): any non-blocking warning for the user is pushed here as a text message.
  // createRecord shows them only after the record has been saved successfully.
  async function recordBody(type, farmId, v, warnings) {
    warnings = Array.isArray(warnings) ? warnings : [];
    if (type === "flock") {
      const body = {
        identifier: String(v.identifier).trim(),
        breed: String(v.breed).trim(),
        arrival_date: v.arrival_date,
        initial_count: Number(v.starting_count),
        stage: v.stage,
        status: v.status
      };
      if (v.age_at_arrival !== "" && v.age_at_arrival != null) body.age_at_arrival = Number(v.age_at_arrival);
      // The backend creates the matching expense from the acquisition cost, so it must be sent.
      if (v.acquisition_cost !== "" && v.acquisition_cost != null && Number(v.acquisition_cost) > 0) {
        body.acquisition_cost = Number(v.acquisition_cost).toFixed(2);
      }
      return body;
    }
    if (type === "production") {
      // The item comes from the "Item" dropdown on the Production form.
      // If nothing was chosen, show an error under the field instead of a vague server rejection.
      const itemId = toId(v.item);
      if (itemId === "" || itemId == null || (typeof itemId === "number" && !Number.isFinite(itemId))) {
        throw new ApiError(0, { item: ["Choose an item from the list."] });
      }
      const body = {
        flock: toId(v.flock),
        item: itemId,
        quantity_collected: Number(v.collected),
        unit_collected: v.unit_collected,
        quantity_damaged: v.damaged === "" || v.damaged == null ? 0 : Number(v.damaged),
        // With no damaged quantity the unit is irrelevant; fall back to the collected unit so the field is never empty.
        unit_damaged: v.unit_damaged || v.unit_collected,
        event_date: v.date,
        classification: "LIVE"
      };
      // There is no "unit" and no "quantity_saleable" in the payload anymore: the backend calculates the saleable quantity.
      if (v.notes) body.notes = String(v.notes).trim();
      return body;
    }
    if (type === "activity") {
      const qty = v.birds !== undefined && v.birds !== "" ? v.birds : v.quantity;
      const body = {
        flock: v.flock ? toId(v.flock) : undefined,
        activity_type: v.code,
        quantity: qty === "" || qty == null ? undefined : Number(qty),
        // v.details is the one-line summary (it already contains the reason), so
        // only add the free-text notes after it. Adding reason again duplicated it.
        notes: [v.details, v.notes].filter(Boolean).join(" | ").trim(),
        event_date: v.date,
        classification: "LIVE"
      };

      // Feed entries are linked to an inventory item and sent in that item's base unit.
      if (v.code === "FEED_CONSUMPTION") {
        const link = await resolveFeedLink(farmId, v);
        body.item = link.item;
        body.quantity = link.quantity;
        // Never blocks the save: the user is only warned (after the save) that cost reports will show 0.
        if (link.no_cost) warnings.push(missingCostMessage(link.name));
      }
      // Medication & Vaccination: the user can pick a medicine or type a new name.
      // A new name is created in Inventory first (see ensureMedicineItem), then the activity is linked
      // to that item so stock and cost are captured. If anything in this linking fails, the activity is
      // still saved as a plain record with no stock link, instead of blocking the user.
      if (v.code === "MEDICATION" || v.code === "VACCINATION") {
        const itemName = String(v.med_item || v.vax_item || v.product || "").trim();
        if (itemName) {
          try {
            const created = await ensureMedicineItem(farmId, itemName, v.unit);
            const link = await resolveFeedLink(farmId, { feed_item: itemName, quantity: v.quantity, unit: v.unit });
            body.item = link.item;
            body.quantity = link.quantity;
            // A medicine created just now has never been purchased, so it has no cost either.
            if (created || link.no_cost) warnings.push(missingCostMessage(link.name));
          } catch (e) {
            // Could not create or link the item -> keep the free-text record, no stock link.
          }
        }
      }
      return body;
    }
    const orZero = function (x) { return x === "" || x == null ? 0 : Number(x); };
    // The backend wants decimals as strings with two places ("3.00").
    const money = function (x) { return (Math.round(Number(x) * 100) / 100).toFixed(2); };
    if (type === "sales") {
      return {
        event_date: v.date,
        // v.party_id is used when editing an existing sale (the customer is already known by id).
        // Otherwise the typed customer name is looked up or created.
        party: v.party_id != null && v.party_id !== "" ? toId(v.party_id) : await customerIdFor(farmId, v.customer),
        // The discount and the amount paid are sent at the top level of the payload, not inside the line.
        discount_type: v.discount_type === "PERCENT" ? "PERCENT" : "FIXED",
        discount_value: money(orZero(v.discount_value)),
        amount_paid: money(orZero(v.amount_paid)),
        // How the amount paid now was paid (CASH, BANK_TRANSFER, CARD, MOBILE_MONEY).
        payment_method: v.payment_method || "CASH",
        // Receipt number or bank reference for the amount paid now. Left out when empty.
        reference: String(v.reference || "").trim() || undefined,
        notes: v.notes ? String(v.notes).trim() : "",
        lines: [
          {
            item: Number(v.product),
            quantity: money(v.quantity),
            // The unit the goods were sold in (Crate, Tray, Egg, Bag, Kg, Bird). It belongs to the line.
            unit: v.unit || "",
            unit_price: money(v.price),
            // The line is the full price before the discount. The discount is sent separately above.
            total: money(orZero(v.quantity) * orZero(v.price)),
            // Only set when birds are sold from a specific flock ("Sell Birds"). The backend then
            // lowers that flock's current count and marks it "Sold out" when it reaches 0.
            flock: v.flock ? toId(v.flock) : undefined
          }
        ]
      };
    }
    if (type === "purchase") {
      // Same shape as a sale: a supplier (party) and a list of lines. The backend adds up the total
      // and the outstanding balance itself, so only the amount paid is sent.
      const itemId = toId(v.item);
      if (itemId === "" || itemId == null || (typeof itemId === "number" && !Number.isFinite(itemId))) {
        throw new ApiError(0, { item: ["Choose an item from the list."] });
      }
      return {
        event_date: v.date,
        // v.party_id is used when editing an existing purchase (the supplier is already known by id).
        // Otherwise the typed supplier name is looked up or created.
        party: v.party_id != null && v.party_id !== "" ? toId(v.party_id) : await supplierIdFor(farmId, v.supplier),
        // Whether the goods have arrived yet. The server stores RECEIVED or ORDERED.
        receipt_status: v.receipt_status === "ORDERED" ? "ORDERED" : "RECEIVED",
        amount_paid: money(orZero(v.amount_paid)),
        payment_method: v.payment_method || "CASH",
        // Receipt number or bank reference for the amount paid now. Left out when empty.
        reference: String(v.reference || "").trim() || undefined,
        notes: v.stock_received ? String(v.stock_received).trim() : "",
        lines: [
          {
            item: itemId,
            quantity: money(v.quantity),
            // The unit the goods were bought in (Bag, Bottle, Kg ...). It belongs to the line.
            unit: v.unit || "",
            unit_price: money(v.unit_cost),
            total: money(v.total_cost)
          }
        ]
      };
    }
    if (type === "expense") {
      // The unified Expense form has a Description box and a Notes box; both go into the backend's "notes".
      const notes = [v.description, v.notes, v.supporting_note].map(function (t) { return String(t || "").trim(); }).filter(Boolean).join(" | ");
      const payload = {
        event_date: v.date,
        amount: money(v.amount),
        notes: notes,
        category: v.category || "General",
        payment_details: v.payment_details,
        // The unified form sends the method code directly (CASH, BANK_TRANSFER, CARD, MOBILE_MONEY).
        // Older callers send a readable name in payment_details, so that is mapped as a fallback.
        payment_method: v.payment_method || ({ "cash": "CASH", "bank transfer": "BANK_TRANSFER", "card/pos": "CARD", "mobile money": "MOBILE_MONEY" })[String(v.payment_details || "").trim().toLowerCase()] || "CASH",
        // The backend works out the outstanding balance from amount and amount_paid.
        amount_paid: money(orZero(v.amount_paid)),
        reference: String(v.reference || "").trim() || undefined,
        classification: "LIVE"
      };
      // The supplier is optional. If one was typed, link it (it is created as a supplier if it is new).
      if (v.supplier && String(v.supplier).trim() !== "") {
        payload.party = await supplierIdFor(farmId, v.supplier);
      }
      return payload;
    }
    throw new Error("Unsupported record type for backend: " + type);
  }

  // Builds a Purchase payload from a stockable expense form, creating the inventory item
  // on the fly if the typed name does not exist yet.
  async function stockableExpenseBody(farmId, v, warnings) {
    const itemName = String(v.item || "").trim();
    if (!itemName) throw new ApiError(0, { item: ["Item name is required for stockable items."] });
    const money = function (x) { return (Math.round(Number(x || 0) * 100) / 100).toFixed(2); };
    const qty = n(v.quantity), unitCost = n(v.unit_cost);
    if (!(qty > 0)) throw new ApiError(0, { quantity: ["Enter a quantity greater than zero."] });
    if (!(unitCost > 0)) throw new ApiError(0, { unit_cost: ["Enter a unit cost greater than zero."] });

    let items = await AgroAPI.listItems(farmId);
    let item = items.find(function (i) { return String(i.name).trim().toLowerCase() === itemName.toLowerCase(); });
    if (!item) {
      const units = await AgroAPI.listUnits();
      const typed = String(v.unit || "").trim().toLowerCase();
      const unit = units.find(function (u) { return String(u.name).toLowerCase() === typed || String(u.abbreviation || "").toLowerCase() === typed; })
        || units.find(function (u) { return /^(bag|kg|litre|piece|bottle|crate|tray)$/i.test(u.name); }) || units[0];
      if (!unit) throw new ApiError(0, null, "No units exist on the server, so the new item could not be created.");
      await AgroAPI.createItem(farmId, { name: itemName, category: guessItemCategory(itemName), base_unit: unit.id, is_stock_tracked: true });
      items = await AgroAPI.listItems(farmId);
      item = items.find(function (i) { return String(i.name).trim().toLowerCase() === itemName.toLowerCase(); });
      if (!item) throw new ApiError(0, null, 'The new item "' + itemName + '" could not be created.');
    }

    return {
      event_date: v.date,
      party: String(v.supplier || "").trim() ? await supplierIdFor(farmId, v.supplier) : undefined,
      receipt_status: String(v.receipt_status).toUpperCase() === "ORDERED" ? "ORDERED" : "RECEIVED",
      amount_paid: money(v.amount_paid),
      payment_method: v.payment_method || "CASH",
      reference: String(v.reference || "").trim() || undefined,
      notes: String(v.notes || "").trim(),
      lines: [{ item: item.id, quantity: money(qty), unit: v.unit || "", unit_price: money(unitCost), total: money(qty * unitCost) }]
    };
  }

  // Best-guess inventory category for a brand-new typed item name.
  // NOTE: "SUPPLY" must be a valid category on your backend Item model. If it is not, change it
  // to a valid one (for example "OTHER" or "EQUIPMENT"). A wrong code only stops a brand-new item
  // from being auto-created (the user sees an error); existing items still work.
  function guessItemCategory(name) {
    const t = String(name).toLowerCase();
    if (/feed|mash|starter|grower|finisher|pellet|crumble|grit/.test(t)) return "FEED";
    if (/medic|vaccin|drug|antibiot|deworm|vitamin|coccidi|treat/.test(t)) return "MEDICINE";
    if (/egg|crate|tray/.test(t)) return "EGG";
    if (/hen|bird|chick|broiler|layer|pullet|cull|rooster/.test(t)) return "LIVESTOCK";
    return "SUPPLY";
  }

  // UI record type -> key in FARM_ENDPOINTS
  const RECORD_KEYS = {
    flock: "flocks", production: "production", activity: "activities",
    sales: "sales", purchase: "purchases", expense: "expenses"
  };

  let currentEmail = "";

  const normUser = function (u) {
    u = u || {};
    const name = u.full_name || u.name || [u.first_name, u.last_name].filter(Boolean).join(" ").trim() || u.email || "";
    if (u.email) currentEmail = u.email.toLowerCase();
    return { id: u.id, name: name, email: u.email || "" };
  };

  // Ids are always strings in the UI. DOM data-attributes are strings, so a
  // numeric id from Django would never match with === when switching farms.
  // Settings may sit on the farm or beside it in the response; take either.
  const normFarm = function (item) {
    const f = item.farm || item;
    return {
      id: String(f.id),
      name: f.name,
      location: f.location || "",
      contact_info: f.contact_info || "",
      role: item.role || f.role || "",
      settings: f.settings || item.settings || undefined,
      // "layers" | "broilers" | "both". The app treats a missing value as "layers".
      farm_type: f.farm_type || item.farm_type || undefined
    };
  };

  // If the list endpoint doesn't return settings for a farm, reuse the ones the
  // server confirmed when the farm was created, so the currency doesn't snap
  // back to NGN after a refresh.
  const withCachedSettings = function (farms) {
    const cache = LS.get(K_FARM_CACHE + currentEmail, []);
    return farms.map(function (f) {
      const c = cache.find(function (x) { return String(x.id) === f.id; });
      if (!c) return f;
      const out = Object.assign({}, f);
      if (!out.settings && c.settings) out.settings = c.settings;
      if (!out.farm_type && c.farm_type) out.farm_type = c.farm_type;
      return out;
    });
  };

  // The supplier profile. is_verified is the backend's "verified supplier" flag; onboarding_status is PENDING, APPROVED or REJECTED.
  const normSupplier = function (x) {
    x = x || {};
    return {
      id: x.id,
      business_name: x.business_name || "",
      business_type: String(x.business_type || "").toUpperCase(),
      onboarding_status: String(x.onboarding_status || "").toUpperCase(),
      rejection_reason: x.rejection_reason || "",
      is_verified: x.is_verified === true
    };
  };

  const E = CONFIG.ENDPOINTS;

  const AgroAPI = {
    config: CONFIG,
    pages: CONFIG.PAGES,
    mock: isMock,
    ApiError: ApiError,

    register: async function (body) {
      const d = isMock ? await mock.register(body) : await request("POST", E.register, body);
      return { user: normUser(d.user || d), message: d.message || "" };
    },

    login: async function (body) {
      const d = isMock ? await mock.login(body) : await request("POST", E.login, body);
      return { user: normUser(d.user || d), message: d.message || "" };
    },

    logout: async function () {
      if (isMock) return mock.logout();
      let logoutError = null;
      try {
        await request("POST", E.logout, {});
      } catch (err) {
        logoutError = err;
        console.error("Logout request failed:", err.status, err.data);
      }
      try {
        await request("GET", E.me);
      } catch (err) {
        if (err.status === 401 || err.status === 403) return {};
        throw err;
      }
      console.error("Still signed in after logout.", logoutError || "");
      const csrfBlocked = logoutError && logoutError.status === 403 && /csrf/i.test(logoutError.message);
      throw new ApiError(0, null, csrfBlocked
        ? "Sign out was blocked by CSRF: " + logoutError.message
        : "We couldn't sign you out. Please try again.");
    },

    me: async function () {
      const d = isMock ? await mock.me() : await request("GET", E.me);
      return normUser(d.user || d);
    },

    listFarms: async function () {
      let d;
      if (isMock) {
        d = await mock.listFarms();
      } else {
        try {
          d = await request("GET", E.farms);
        } catch (err) {
          if (err.status === 405 || err.status === 404) {
            console.warn("GET " + E.farms + " not available. Using cached farms.");
            d = LS.get(K_FARM_CACHE + currentEmail, []);
          } else {
            throw err;
          }
        }
      }
      const arr = Array.isArray(d) ? d : (d && (d.results || d.farms)) || [];
      return withCachedSettings(arr.map(normFarm));
    },

    // ---------- Records: one list + one create method per backend resource ----------
    // Each list method follows every "next" page and returns UI-shaped rows
    // (string decimals such as "150.00" are already converted to numbers).
    listFlocks: async function (farmId) {
      return (await listAll(farmUrl("flocks", farmId))).map(normFlock);
    },
    listProduction: async function (farmId) {
      return (await listAll(farmUrl("production", farmId))).map(normProduction);
    },
    listActivities: async function (farmId) {
      return (await listAll(farmUrl("activities", farmId))).map(normActivity);
    },
    listSales: async function (farmId) {
      return (await listAll(farmUrl("sales", farmId))).map(normSale);
    },
    listPurchases: async function (farmId) {
      return (await listAll(farmUrl("purchases", farmId))).map(normPurchase);
    },
    // Unified Expense list: merges purchases (stockable items) and expenses (pure costs) into one list.
    // Each row carries is_stockable plus _originalType / _originalData so Adjust and Archive still work.
    listExpenses: async function (farmId) {
      // Fetch both endpoints in parallel
      const [expensesRaw, purchasesRaw] = await Promise.all([
        listAll(farmUrl("expenses", farmId)),
        listAll(farmUrl("purchases", farmId))
      ]);

      // Normalize purchases to match the unified expense structure
      const normalizedPurchases = purchasesRaw.map((p) => {
        const normP = normPurchase(p);
        return {
          id: normP.id,
          date: normP.date,
          supplier: normP.supplier,
          item: normP.item, // Identifies it as stockable
          quantity: normP.quantity,
          unit: normP.unit,
          total_cost: normP.total_cost,
          amount: normP.total_cost, // For stats compatibility
          amount_paid: normP.amount_paid,
          outstanding_balance: normP.outstanding_balance,
          category: "Stockable Item",
          description: normP.notes || "",
          is_stockable: true, // Flag for the table
          created_at: normP.created_at,
          // Keep original data for adjustments/archiving
          _originalType: 'purchase',
          _originalData: normP
        };
      });

      // Normalize expenses
      const normalizedExpenses = expensesRaw.map((e) => {
        const normE = normExpense(e);
        return {
          ...normE,
          is_stockable: false,
          _originalType: 'expense',
          _originalData: normE
        };
      });

      // Merge and sort by date (newest first)
      return [...normalizedPurchases, ...normalizedExpenses].sort((a, b) => {
        return new Date(b.date) - new Date(a.date);
      });
    },
    // Lists used by the Sales and Purchase forms: customers and suppliers (parties) and items.
    listCustomers: async function (farmId) {
      return (await listAll(farmUrl("parties", farmId)))
        .filter(function (p) { return !p.party_type || String(p.party_type).toUpperCase() === "CUSTOMER"; })
        .map(function (p) { return { id: p.id, name: p.name || p.full_name || p.display_name || "" }; });
    },
    listSuppliers: async function (farmId) {
      return (await listAll(farmUrl("parties", farmId)))
        .filter(function (p) { return String(p.party_type || "").toUpperCase() === "SUPPLIER"; })
        .map(function (p) { return { id: p.id, name: p.name || p.full_name || p.display_name || "" }; });
    },
    // Archived items are left out so they no longer appear in the Sales, Purchase and Sell Birds forms.
    // The base unit is included because the Unit dropdown on the Purchase, Sales and Feed forms
    // offers the item's base unit plus the units that have a conversion for it.
    // current_average_cost is included so Farm Activities can warn when an item has never been purchased.
    // It is null when the server does not send it.
    listItems: async function (farmId) {
      return (await listAll(farmUrl("items", farmId)))
        .filter(function (i) { return i.is_active !== false; })
        .map(function (i) {
          return {
            id: i.id, name: i.name || "", category: i.category || "",
            base_unit: idOf(i.base_unit),
            base_unit_name: i.base_unit_name || i.base_unit_display || nameOf(i.base_unit) || "",
            current_average_cost: i.current_average_cost != null ? n(i.current_average_cost) : null
          };
        });
    },

    // ---------- Inventory: items, units and unit conversions ----------
    // All global units (kg, bag, egg, bird ...), used by the item and conversion dropdowns.
    listUnits: async function () {
      return (await listAll(CONFIG.FARM_ENDPOINTS.units)).map(normUnit);
    },
    // Full item rows for the Inventory screen (listItems above is the slim list used by the forms).
    // Archived items are left out of the table.
    listInventory: async function (farmId) {
      return (await listAll(farmUrl("items", farmId)))
        .map(normInventoryItem)
        .filter(function (i) { return i.is_active; });
    },
    // v: { name, category, base_unit, is_stock_tracked, initial_stock? }
    // initial_stock is the optional opening stock, counted in the item's base unit.
    createItem: function (farmId, v) {
      const body = {
        name: String(v.name).trim(),
        category: v.category,
        base_unit: toId(v.base_unit),
        is_stock_tracked: !!v.is_stock_tracked
      };
      if (v.initial_stock != null && v.initial_stock !== "" && Number(v.initial_stock) > 0) {
        body.initial_stock = Number(v.initial_stock);
      }
      return request("POST", farmUrl("items", farmId), body);
    },
    // v: { name, category, base_unit, is_stock_tracked }. Only the fields you pass are sent.
    // The backend rejects a base_unit change (400) once the item has been used in transactions.
    updateItem: function (farmId, itemId, v) {
      const body = {};
      if (v.name != null) body.name = String(v.name).trim();
      if (v.category != null) body.category = v.category;
      if (v.base_unit != null) body.base_unit = toId(v.base_unit);
      if (v.is_stock_tracked != null) body.is_stock_tracked = !!v.is_stock_tracked;
      return request("PATCH", farmUrl("items", farmId) + encodeURIComponent(itemId) + "/", body);
    },
    // Soft delete: the backend sets is_active = false and keeps the history.
    archiveItem: function (farmId, itemId) {
      return request("DELETE", farmUrl("items", farmId) + encodeURIComponent(itemId) + "/");
    },
    listConversions: async function (farmId, itemId) {
      return (await listAll(farmUrl("items", farmId) + encodeURIComponent(itemId) + "/conversions/")).map(normConversion);
    },
    // Stock movements for one item (the stock ledger shown in the History window).
    listStockMovements: async function (farmId, itemId) {
      return (await listAll(farmUrl("items", farmId) + encodeURIComponent(itemId) + "/movements/")).map(normStockMovement);
    },
    // v: { unit, factor, is_base_unit }
    createConversion: function (farmId, itemId, v) {
      return request("POST", farmUrl("items", farmId) + encodeURIComponent(itemId) + "/conversions/", {
        unit: toId(v.unit),
        factor: Number(v.factor),
        is_base_unit: !!v.is_base_unit
      });
    },
    // v: { unit, factor, is_base_unit }. Only the fields you pass are sent.
    // PATCH /api/farms/{farm}/items/{item}/conversions/{id}/
    updateConversion: function (farmId, itemId, conversionId, v) {
      const body = {};
      if (v.unit != null) body.unit = toId(v.unit);
      if (v.factor != null) body.factor = Number(v.factor);
      if (v.is_base_unit != null) body.is_base_unit = !!v.is_base_unit;
      return request("PATCH", farmUrl("items", farmId) + encodeURIComponent(itemId) + "/conversions/" + encodeURIComponent(conversionId) + "/", body);
    },
    // DELETE /api/farms/{farm}/items/{item}/conversions/{id}/
    deleteConversion: function (farmId, itemId, conversionId) {
      return request("DELETE", farmUrl("items", farmId) + encodeURIComponent(itemId) + "/conversions/" + encodeURIComponent(conversionId) + "/");
    },

    // Dropdown data must never stop the whole app from loading, so a failed list becomes an empty one.
    loadLookups: async function (farmId) {
      const safe = async function (promise) {
        try { return await promise; } catch (err) { console.warn("Could not load a lookup list:", err.status, err.data); return []; }
      };
      const r = await Promise.all([
        safe(AgroAPI.listCustomers(farmId)),
        safe(AgroAPI.listItems(farmId)),
        safe(AgroAPI.listSuppliers(farmId))
      ]);
      return { customers: r[0], items: r[1], suppliers: r[2] };
    },
    // Create methods take the form values (UI field names) and map them to the backend names.
    createFlock: function (farmId, v) { return AgroAPI.createRecord("flock", farmId, v); },
    createProduction: function (farmId, v) { return AgroAPI.createRecord("production", farmId, v); },
    createActivity: function (farmId, v) { return AgroAPI.createRecord("activity", farmId, v); },

    // Returns { id, warnings }. warnings is a list of non-blocking messages (for example "this item has no
    // recorded cost"). They have already been shown with toast() once the record was saved; they are also
    // returned so the calling screen can show them its own way if it prefers.
    createRecord: async function (type, farmId, v) {
      if (isMock) {
        await wait(300);
        return { id: "m" + Date.now().toString(36), warnings: [] };
      }

      const warnings = [];

      // Unified expense: a stockable item (is_stockable = "YES") is stored as a PURCHASE,
      // so it hits inventory and the cost reports. A pure expense continues below as an expense.
      if (type === "expense" && String(v.is_stockable).toUpperCase() === "YES") {
        const purchaseBody = await stockableExpenseBody(farmId, v, warnings);
        const pd = await request("POST", farmUrl("purchases", farmId), purchaseBody);
        warnings.forEach(notifyWarning);
        return { id: pd && pd.id, warnings: warnings };
      }

      const key = RECORD_KEYS[type];
      if (!key) throw new Error("Unsupported record type: " + type);
      const body = await recordBody(type, farmId, v, warnings);
      const d = await request("POST", farmUrl(key, farmId), body);
      const rec = (d && (d.flock || d.activity || d.production || d)) || {};
      // Only warn once the save has worked, so a failed save never shows a warning for nothing.
      warnings.forEach(notifyWarning);
      return { id: rec.id, warnings: warnings };
    },

    // Update an existing sale. The backend reverses the old stock and applies the new one.
    // v: the same form values createRecord("sales", ...) takes.
    updateSale: async function (farmId, saleId, v) {
      if (isMock) { await wait(300); return { id: saleId }; }
      const body = await recordBody("sales", farmId, v);
      return request("PUT", farmUrl("sales", farmId) + encodeURIComponent(saleId) + "/", body);
    },

    // Correct ONE field of an existing sale (used by the Adjust window).
    // rec      : the sale row as the UI holds it (state.data.sales item, shaped by normSale)
    // fieldKey : "quantity" | "unit_price" | "total_amount"
    // newValue : the corrected number
    // It rebuilds the full sale from rec, changes only that field, keeps the sale's own notes,
    // and calls updateSale so the backend reverses the old stock and applies the new one.
    updateSaleField: async function (farmId, rec, fieldKey, newValue) {
      const lines = Array.isArray(rec.lines) ? rec.lines : [];
      if (lines.length > 1) {
        throw new ApiError(0, null, "This sale has several lines, so it can't be adjusted here.");
      }
      const hasParty = rec.party != null && rec.party !== "";
      if (!hasParty && !rec.customer) {
        throw new ApiError(0, null, "This sale has no customer on record, so it can't be adjusted here.");
      }
      const line = lines[0] || {};
      const value = Number(newValue);
      let quantity = rec.quantity;
      let price = line.unit_price != null ? line.unit_price : rec.price;

      if (fieldKey === "quantity") {
        quantity = value;
      } else if (fieldKey === "unit_price") {
        price = value;
      } else if (fieldKey === "total_amount") {
        if (rec.discount_value > 0) {
          throw new ApiError(0, null, "This sale has a discount. Adjust the quantity or unit price instead.");
        }
        if (!quantity) {
          throw new ApiError(0, null, "The quantity is zero, so the total can't be adjusted.");
        }
        price = value / quantity;
      } else {
        throw new ApiError(0, null, "That field can't be adjusted on a sale.");
      }

      return AgroAPI.updateSale(farmId, rec.id, {
        date: rec.date,
        party_id: hasParty ? rec.party : undefined,
        customer: rec.customer,
        product: line.item,
        quantity: quantity,
        price: price,
        unit: line.unit || rec.unit || "",
        flock: line.flock,
        discount_type: rec.discount_type || "FIXED",
        discount_value: rec.discount_value || 0,
        amount_paid: rec.amount_paid || 0,
        payment_method: "CASH",
        notes: rec.notes || ""
      });
    },

    // Update an existing purchase. The backend reverses the old stock and applies the new one.
    // v: the same form values createRecord("purchase", ...) takes (plus party_id to keep the supplier by id).
    updatePurchase: async function (farmId, purchaseId, v) {
      if (isMock) { await wait(300); return { id: purchaseId }; }
      const body = await recordBody("purchase", farmId, v);
      return request("PUT", farmUrl("purchases", farmId) + encodeURIComponent(purchaseId) + "/", body);
    },

    // Correct ONE field of an existing purchase (used by the Adjust window).
    // rec      : the purchase row as the UI holds it (state.data.purchase item, shaped by normPurchase)
    // fieldKey : "quantity" | "unit_price" | "total_amount"
    // newValue : the corrected number
    // It rebuilds the full purchase from rec, changes only that field, and calls updatePurchase.
    updatePurchaseField: async function (farmId, rec, fieldKey, newValue) {
      const lines = Array.isArray(rec.lines) ? rec.lines : [];
      if (lines.length > 1) {
        throw new ApiError(0, null, "This purchase has several lines, so it can't be adjusted here.");
      }
      const hasParty = rec.party != null && rec.party !== "";
      if (!hasParty && !rec.supplier) {
        throw new ApiError(0, null, "This purchase has no supplier on record, so it can't be adjusted here.");
      }
      const line = lines[0] || {};
      if (line.item == null || line.item === "") {
        throw new ApiError(0, null, "This purchase has no item on file, so it can't be adjusted here.");
      }
      const value = Number(newValue);
      let quantity = line.quantity != null ? line.quantity : rec.quantity;
      let price = line.unit_price != null ? line.unit_price : rec.unit_cost;
      let total;

      if (fieldKey === "quantity") {
        quantity = value;
        total = quantity * price;
      } else if (fieldKey === "unit_price") {
        price = value;
        total = quantity * price;
      } else if (fieldKey === "total_amount") {
        if (!quantity) {
          throw new ApiError(0, null, "The quantity is zero, so the total can't be adjusted.");
        }
        total = value;
        price = value / quantity;
      } else {
        throw new ApiError(0, null, "That field can't be adjusted on a purchase.");
      }

      return AgroAPI.updatePurchase(farmId, rec.id, {
        date: rec.date,
        party_id: hasParty ? rec.party : undefined,
        supplier: rec.supplier,
        receipt_status: String(rec.status || "").toUpperCase() === "ORDERED" ? "ORDERED" : "RECEIVED",
        amount_paid: rec.amount_paid || 0,
        payment_method: "CASH",
        // recordBody reads the purchase notes from "stock_received".
        stock_received: rec.notes || "",
        item: line.item,
        quantity: quantity,
        unit: line.unit || rec.unit || "",
        unit_cost: price,
        total_cost: total
      });
    },

    // Update an existing production record. The backend reverses the old stock and applies the new one.
    // v: the same form values createRecord("production", ...) takes.
    updateProduction: async function (farmId, productionId, v) {
      if (isMock) { await wait(300); return { id: productionId }; }
      const body = await recordBody("production", farmId, v);
      return request("PUT", farmUrl("production", farmId) + encodeURIComponent(productionId) + "/", body);
    },

    // Correct ONE field of an existing production record (used by the Adjust window).
    // rec      : the production row as the UI holds it (state.data.production item, shaped by normProduction)
    // fieldKey : "quantity_collected" | "quantity_damaged"
    // newValue : the corrected number
    updateProductionField: async function (farmId, rec, fieldKey, newValue) {
      if (rec.item == null || rec.item === "") {
        throw new ApiError(0, null, "This production record has no item on file, so it can't be adjusted here.");
      }
      const value = Number(newValue);
      let collected = rec.collected;
      let damaged = rec.damaged;

      if (fieldKey === "quantity_collected") {
        collected = value;
      } else if (fieldKey === "quantity_damaged") {
        damaged = value;
      } else if (fieldKey === "quantity_saleable") {
        // The backend works out the saleable quantity itself, so it can't be sent.
        throw new ApiError(0, null, "The saleable quantity is calculated from collected minus damaged. Adjust the eggs collected or the damaged eggs instead.");
      } else {
        throw new ApiError(0, null, "That field can't be adjusted on a production record.");
      }

      return AgroAPI.updateProduction(farmId, rec.id, {
        date: rec.date,
        flock: rec.flock,
        item: rec.item,
        collected: collected,
        unit_collected: rec.unit_collected || "Egg",
        damaged: damaged,
        unit_damaged: rec.unit_damaged || rec.unit_collected || "Egg",
        notes: rec.notes || ""
      });
    },

    // Archive a record (soft-delete). Reverses stock if needed.
    // type: "purchase" | "sale" | "expense"
    archiveRecord: async function (farmId, type, recordId) {
      const endpoints = { purchase: 'purchases', sale: 'sales', expense: 'expenses' };
      const endpoint = endpoints[type];
      if (!endpoint) throw new Error('Unsupported archive type: ' + type);
      return request('POST', farmUrl(endpoint, farmId) + encodeURIComponent(recordId) + '/archive/');
    },

    // Update a single field on a purchase, sale, or expense.
    // fieldKey: "quantity" | "unit_price" | "total_amount" | "date" | "receipt_status"
    updateRecordField: async function (farmId, type, rec, fieldKey, newValue) {
      const lines = Array.isArray(rec.lines) ? rec.lines : [];
      if (lines.length > 1) {
        throw new ApiError(0, null, "This record has several lines, so it can't be adjusted here.");
      }
      const hasParty = rec.party != null && rec.party !== "";
      if (!hasParty && !rec.customer && !rec.supplier) {
        throw new ApiError(0, null, "This record has no party on file, so it can't be adjusted here.");
      }
      const line = lines[0] || {};
      const value = fieldKey === 'date' ? newValue : Number(newValue);

      if (type === 'purchase') {
        let quantity = line.quantity != null ? line.quantity : rec.quantity;
        let price = line.unit_price != null ? line.unit_price : rec.unit_cost;
        let total = line.total != null ? line.total : rec.total_cost;

        if (fieldKey === 'quantity') {
          quantity = value;
          total = quantity * price;
        } else if (fieldKey === 'unit_price') {
          price = value;
          total = quantity * price;
        } else if (fieldKey === 'total_amount') {
          if (!quantity) throw new ApiError(0, null, "The quantity is zero, so the total can't be adjusted.");
          total = value;
          price = value / quantity;
        } else if (fieldKey === 'date') {
          // Just update the date, keep everything else
        } else if (fieldKey === 'receipt_status') {
          // Just update the status, keep everything else
        } else {
          throw new ApiError(0, null, "That field can't be adjusted on a purchase.");
        }

        const body = {
          date: rec.date,
          party_id: hasParty ? rec.party : undefined,
          supplier: rec.supplier,
          receipt_status: fieldKey === 'receipt_status' ? value : (String(rec.status || '').toUpperCase() === 'ORDERED' ? 'ORDERED' : 'RECEIVED'),
          amount_paid: rec.amount_paid || 0,
          payment_method: 'CASH',
          stock_received: rec.notes || '',
          item: line.item,
          quantity: quantity,
          unit: line.unit || rec.unit || '',
          unit_cost: price,
          total_cost: total
        };
        if (fieldKey === 'date') body.date = value;
        return AgroAPI.updatePurchase(farmId, rec.id, body);

      } else if (type === 'sale') {
        let quantity = rec.quantity;
        let price = line.unit_price != null ? line.unit_price : rec.price;

        if (fieldKey === 'quantity') {
          quantity = value;
        } else if (fieldKey === 'unit_price') {
          price = value;
        } else if (fieldKey === 'total_amount') {
          if (rec.discount_value > 0) throw new ApiError(0, null, "This sale has a discount. Adjust the quantity or unit price instead.");
          if (!quantity) throw new ApiError(0, null, "The quantity is zero, so the total can't be adjusted.");
          price = value / quantity;
        } else if (fieldKey === 'date') {
          // Just update the date
        } else {
          throw new ApiError(0, null, "That field can't be adjusted on a sale.");
        }

        const body = {
          date: rec.date,
          party_id: hasParty ? rec.party : undefined,
          customer: rec.customer,
          product: line.item,
          quantity: quantity,
          price: price,
          unit: line.unit || rec.unit || '',
          flock: line.flock,
          discount_type: rec.discount_type || 'FIXED',
          discount_value: rec.discount_value || 0,
          amount_paid: rec.amount_paid || 0,
          payment_method: 'CASH',
          notes: rec.notes || ''
        };
        if (fieldKey === 'date') body.date = value;
        return AgroAPI.updateSale(farmId, rec.id, body);

      } else if (type === 'expense') {
        if (fieldKey === 'amount') {
          return request('PATCH', farmUrl('expenses', farmId) + encodeURIComponent(rec.id) + '/', { amount: value });
        } else if (fieldKey === 'date') {
          return request('PATCH', farmUrl('expenses', farmId) + encodeURIComponent(rec.id) + '/', { event_date: value });
        } else if (fieldKey === 'category') {
          return request('PATCH', farmUrl('expenses', farmId) + encodeURIComponent(rec.id) + '/', { category: value });
        } else {
          throw new ApiError(0, null, "That field can't be adjusted on an expense.");
        }
      }

      throw new ApiError(0, null, "Unsupported record type for field update.");
    },

    // Dashboard summary: financial totals, cash flow, operations, recent sales and expenses, low stock alerts.
    // days: how many days back to look (default 30). The numbers come back already parsed (see normDashboard).
    getDashboardStats: async function (farmId, days) {
      const d = Math.max(1, parseInt(days, 10) || 30);
      if (isMock) { await wait(300); return normDashboard({ period: { days: d } }); }
      return normDashboard(await request("GET", farmUrl("dashboard", farmId) + "?days=" + d));
    },

    // ---------- Reports hub + 12 document-style reports ----------
    // Catalog of all reports for the hub page.
    getReportIndex: async function (farmId) {
      if (isMock) { await wait(200); return []; }
      return numDeep(await request("GET", farmUrl("reports", farmId) + "index/"));
    },
    // reportKey: pl | cash-flow | inventory-valuation | audit | fcr | hhep | cost-per-crate | flock-roi |
    //            feed-forecast | customer-lifecycle | traceability | period-comparison
    // params: { days: 30 } or { date: "2026-11-13" }
    getReport: async function (farmId, reportKey, params) {
      if (isMock) { await wait(200); return { insights: [] }; }
      const qs = new URLSearchParams(params || {}).toString();
      return numDeep(await request("GET", farmUrl("reports", farmId) + encodeURIComponent(reportKey) + "/" + (qs ? "?" + qs : "")));
    },

    // ---------- Records page: summary cards, trend chart and breakdown chart ----------
    // Turns the date-range dropdown value ("7d", "30d", "90d", "year") into { days } or { start_date, end_date }.
    // For a custom range the view passes { start_date, end_date } (YYYY-MM-DD) straight in.
    dateRange: presetRange,

    // One call for a whole tab. The three requests run in parallel and fail independently, so a tab whose
    // backend endpoint is missing still shows its other parts. Returns:
    //   stats     : the stats object with numbers parsed (includes the backend's "trends" object), or null
    //   trend     : array of points for the main chart ([] when none)
    //   breakdown : array of slices for the donut / bar chart ([] when none)
    //   errors    : { stats?, trend?, breakdown? } with the ApiError of any request that failed
    // type: "production" | "sales" | "purchase" | "expense" | "flock" | "activity" | "inventory"
    // range: { days } or { start_date, end_date }  (see AgroAPI.dateRange)
    //        plus an optional activity_type (Farm Activities): sent to stats and trend only.
    getRecordsReport: async function (farmId, type, range) {
      const ep = REPORT_ENDPOINTS[type];
      if (!ep) throw new Error("No report endpoints for record type: " + type);
      if (isMock) { await wait(300); return { stats: null, trend: [], breakdown: [], errors: {} }; }

      // --- SPECIAL HANDLING FOR UNIFIED EXPENSE TAB ---
      // The Expense tab shows purchases and expenses together, so its summary cards add up the stats
      // of both endpoints. The chart and breakdown still come from the expenses endpoints.
      if (type === 'expense') {
        const q = reportQuery(range);

        // Fetch stats from both endpoints
        const [expStatsRes, purStatsRes] = await Promise.allSettled([
          request("GET", farmUrl("expenses", farmId) + "stats/" + q),
          request("GET", farmUrl("purchases", farmId) + "stats/" + q)
        ]);

        const expStats = expStatsRes.status === 'fulfilled' ? numDeep(expStatsRes.value) : null;
        const purStats = purStatsRes.status === 'fulfilled' ? numDeep(purStatsRes.value) : null;

        // Helpers to read a value safely
        const getVal = (obj, key) => (obj && obj.summary && obj.summary[key] != null) ? Number(obj.summary[key]) : 0;
        const getTrend = (obj, key) => (obj && obj.trends && obj.trends[key] != null) ? Number(obj.trends[key]) : 0;

        // Merge stats for the summary cards
        const mergedStats = {
          summary: {
            total_amount: getVal(expStats, 'total_amount') + getVal(purStats, 'total_amount'),
            amount_paid: getVal(expStats, 'amount_paid') + getVal(purStats, 'amount_paid'),
            outstanding: getVal(expStats, 'outstanding') + getVal(purStats, 'outstanding'),
            transaction_count: getVal(expStats, 'transaction_count') + getVal(purStats, 'transaction_count'),
          },
          trends: {
            amount: getTrend(expStats, 'amount'),
            paid: getTrend(expStats, 'paid'),
            outstanding: getTrend(expStats, 'outstanding'),
            count: getTrend(expStats, 'count')
          },
          period: (expStats && expStats.period) || (purStats && purStats.period) || {}
        };

        // For the chart, use the expense trend (simpler than merging two time series)
        const trendRes = await request("GET", farmUrl("expenses", farmId) + "trend/" + q).catch(() => null);
        const trend = trendRes ? numDeep(unwrapList(trendRes)) : [];

        const breakdownRes = await request("GET", farmUrl("expenses", farmId) + "by-category/" + q).catch(() => null);
        const breakdown = breakdownRes ? numDeep(unwrapList(breakdownRes)) : [];

        return {
          stats: mergedStats,
          trend: trend,
          breakdown: breakdown,
          errors: {}
        };
      }
      // --- END EXPENSE HANDLING ---

      const base = farmUrl(ep.base, farmId);
      const q = reportQuery(range);            // dates only
      const qt = reportQuery(range, true);     // dates + activity_type, for stats and trend
      const get = function (suffix, dated, typed) {
        return suffix ? request("GET", base + suffix + (dated ? (typed ? qt : q) : "")) : Promise.resolve(null);
      };
      const r = await Promise.allSettled([
        get(ep.stats, true, true),
        get(ep.trend, true, true),
        get(ep.breakdown, ep.breakdownDated !== false)
      ]);

      const out = { stats: null, trend: [], breakdown: [], errors: {} };
      if (r[0].status === "fulfilled" && r[0].value) {
        const s = numDeep(r[0].value);
        s.trends = s.trends && typeof s.trends === "object" ? s.trends : {};
        out.stats = s;
      } else if (r[0].status === "rejected") out.errors.stats = r[0].reason;
      if (r[1].status === "fulfilled") out.trend = numDeep(unwrapList(r[1].value));
      else out.errors.trend = r[1].reason;
      if (r[2].status === "fulfilled") out.breakdown = numDeep(unwrapList(r[2].value));
      else out.errors.breakdown = r[2].reason;
      return out;
    },

    // Single-purpose versions, for when only one part needs refreshing.
    getRecordStats: async function (farmId, type, range) { return (await AgroAPI.getRecordsReport(farmId, type, range)).stats; },
    getRecordTrend: async function (farmId, type, range) { return (await AgroAPI.getRecordsReport(farmId, type, range)).trend; },
    getRecordBreakdown: async function (farmId, type, range) { return (await AgroAPI.getRecordsReport(farmId, type, range)).breakdown; },

    // Loads every page of every record type for a farm.
    // opts.skipAdjustments: leave the audit log out. It is only read inside the View windows, so the app
    // can show the farm without waiting for it (state.load fetches it in the background).
    loadFarmData: async function (farmId, opts) {
      const skipAdj = !!(opts && opts.skipAdjustments);
      const r = await Promise.all([
        AgroAPI.listFlocks(farmId),
        AgroAPI.listProduction(farmId),
        AgroAPI.listActivities(farmId),
        AgroAPI.listSales(farmId),
        AgroAPI.listPurchases(farmId),
        AgroAPI.listExpenses(farmId),
        // The audit log must never stop the app from loading, so a failed list becomes an empty one.
        skipAdj ? Promise.resolve(null) : AgroAPI.listAdjustments(farmId).catch(function (err) { console.warn("Could not load adjustments:", err.status, err.data); return []; }),
      ]);
      const out = { flock: r[0], production: r[1], activity: r[2], sales: r[3], purchase: r[4], expense: r[5] };
      if (!skipAdj) out.adjustment = r[6];
      return out;
    },

    // ---------- Adjustments and corrections ----------
    listAdjustments: async function (farmId) {
      return (await listAll(farmUrl("adjustments", farmId))).map(normAdjustment);
    },
    // payload: { target_model, target_id, reason, notes, changes: [{ field, old_value, new_value }] }
    createAdjustment: async function (farmId, payload) {
      if (isMock) { await wait(300); return { id: "m" + Date.now().toString(36) }; }
      const body = Object.assign({}, payload, { target_id: toId(payload.target_id) });
      return request("POST", farmUrl("adjustmentsCreate", farmId), body);
    },

    // Records a direct stock adjustment (Loss, Theft, Discrepancy) without editing the original transaction.
    // The backend converts the unit and writes the Adjustment log entry itself, in one atomic step,
    // so the caller must NOT also call createAdjustment.
    // payload: { target_model, target_id, item_id, quantity, unit, reason, notes, event_date, direction }
    // direction is "OUT" (stock goes down) or "IN" (stock goes up).
    recordStockAdjustment: async function (farmId, payload) {
      if (isMock) { await wait(300); return { id: "m" + Date.now().toString(36) }; }
      const body = Object.assign({}, payload, { item_id: toId(payload.item_id) });
      if (body.target_id != null) body.target_id = toId(body.target_id);
      return request("POST", farmUrl("stockAdjust", farmId), body);
    },

    // A later payment against an existing sale, purchase or expense. It never creates a new record:
    // the server links it to the original one and lowers that record's outstanding balance.
    // payload: { transaction_type: "SALE" | "PURCHASE" | "EXPENSE", transaction_id, amount, payment_method, event_date, reference? }
    recordPayment: async function (farmId, payload) {
      if (isMock) { await wait(300); return { id: "m" + Date.now().toString(36) }; }
      const body = {
        transaction_type: payload.transaction_type,
        transaction_id: toId(payload.transaction_id),
        amount: (Math.round(Number(payload.amount) * 100) / 100).toFixed(2),
        payment_method: payload.payment_method,
        event_date: payload.event_date
      };
      if (payload.reference && String(payload.reference).trim() !== "") body.reference = String(payload.reference).trim();
      return request("POST", farmUrl("payments", farmId), body);
    },

    // The backend creates the real Flock records for every flock line, atomically.
    createOpeningPosition: async function (farmId, v) {
      return request("POST", farmUrl("openingPosition", farmId), {
        event_date: v.event_date,
        status: "CONFIRMED",
        flock_lines: v.flock_lines,
        stock_lines: [],
      });
    },

    createFarm: async function (v) {
      if (isMock) return normFarm(await mock.createFarm(v));

      const payload = {
        name: String(v.name).trim(),
        location: String(v.location || "").trim(),
        contact_info: String(v.contact_info || "").trim(),
        // the backend validates these (ISO currency, IANA timezone, metric/imperial)
        currency: v.currency,
        timezone: v.timezone,
        unit_system: v.unit_system,
        farm_type: v.farm_type || "layers"
      };

      const d = await request("POST", E.farms, payload);
      const created = (d && d.farm) || d || {};

      const farm = normFarm({
        ...created,
        role: (d && d.role) || "OWNER",
        farm_type: created.farm_type || (d && d.farm_type) || v.farm_type || "layers",
        // trust what the server saved; fall back to what the user picked,
        // never to hardcoded defaults
        settings: created.settings || (d && d.settings) || {
          currency: v.currency || "NGN",
          timezone: v.timezone || "Africa/Lagos",
          unit_system: v.unit_system || "metric"
        }
      });

      const cache = LS.get(K_FARM_CACHE + currentEmail, []).filter(function (x) {
        return String(x.id) !== farm.id;
      });
      cache.push(farm);
      LS.set(K_FARM_CACHE + currentEmail, cache);

      return farm;
    },

    // --- Notifications ---
    listNotifications: async function (farmId, params) {
      const qs = params ? '?' + new URLSearchParams(params).toString() : '';
      return await request("GET", farmUrl("notifications", farmId) + qs);
    },
    getUnreadNotificationCount: async function (farmId) {
      return await request("GET", farmUrl("notifications", farmId) + "unread-count/");
    },
    markNotificationRead: async function (farmId, id) {
      return request("POST", farmUrl("notifications", farmId) + encodeURIComponent(id) + "/mark-read/");
    },
    markAllNotificationsRead: async function (farmId) {
      return request("POST", farmUrl("notifications", farmId) + "mark-all-read/");
    },
    getNotificationPreferences: async function (farmId) {
      return await request("GET", farmUrl("notifications", farmId) + "preferences/");
    },
    updateNotificationPreferences: async function (farmId, preferences) {
      return await request("PUT", farmUrl("notifications", farmId) + "preferences/", { preferences });
    },

    // --- Targets & Forecasts ---
    listTargets: async function (farmId, month) {
      const qs = month ? `?month=${month}` : '';
      return await request("GET", farmUrl("targets", farmId) + qs);
    },
    createTarget: async function (farmId, data) {
      return await request("POST", farmUrl("targets", farmId), data);
    },
    updateTarget: async function (farmId, id, data) {
      return await request("PUT", farmUrl("targets", farmId) + id + "/", data);
    },
    deleteTarget: async function (farmId, id) {
      return await request("DELETE", farmUrl("targets", farmId) + id + "/");
    },
    getTargetProgress: async function (farmId, month) {
      const qs = month ? `?month=${month}` : '';
      return await request("GET", farmUrl("targets", farmId) + "progress/" + qs);
    },
    getForecasts: async function (farmId, metric, days) {
      const params = new URLSearchParams();
      if (metric) params.append('metric', metric);
      if (days) params.append('days', days);
      return await request("GET", farmUrl("forecasts", farmId) + '?' + params.toString());
    },

    // --- Users & Permissions ---
    // List the members of a farm (the farmUrl for "members" already ends with a slash).
    listFarmMembers: async function (farmId) {
      const d = await request("GET", farmUrl("members", farmId));
      return Array.isArray(d) ? d : (d && (d.results || d.members || d.items)) || [];
    },
    // data = { email, farm_id, role }
    inviteUser: function (data) {
      return request("POST", "/api/invitations/", Object.assign({}, data, { farm_id: toId(data.farm_id) }));
    },
    listPendingInvites: async function (farmId) {
      const d = await request("GET", "/api/invitations/manage/?farm_id=" + encodeURIComponent(farmId));
      return Array.isArray(d) ? d : (d && (d.results || d.invitations || d.items)) || [];
    },
    // data = { invitation_id, farm_id }
    revokeInvitation: function (data) {
      return request("DELETE", "/api/invitations/manage/", { invitation_id: toId(data.invitation_id), farm_id: toId(data.farm_id) });
    },
    // --- Marketplace ---
    // Every open bulk offer (all pages). Farmers only read these.
    listMarketOffers: function () { return listAll("/api/marketplace/offers/"); },
    // Products carry supplier_name, category, base_unit_name and a nested "listings" array (with location).
    listMarketProducts: function () { return listAll("/api/marketplace/products/"); },
     // Unified marketplace feed: direct listings + group offers, in one call.
    listMarketBrowse: function () { return listAll("/api/marketplace/browse/"); },
    // Direct "Buy Now" on a listing (no group). data = { listing_id, farm_id, quantity }.
    buyListing: function (data) {
      return request("POST", "/api/group-orders/buy/", { listing_id: toId(data.listing_id), farm_id: toId(data.farm_id), quantity: data.quantity });
    },

    // --- Marketplace: location helpers for the listing form ---
    // Nigerian state names, as a list of strings.
    listNigerianStates: async function () {
      return nameList(await request("GET", "/api/marketplace/states/"));
    },
    // City names matching what the user typed, as a list of strings. An empty query makes no request.
    listCitySuggestions: async function (q) {
      const term = String(q == null ? "" : q).trim();
      if (!term) return [];
      return nameList(await request("GET", "/api/marketplace/city-suggestions/?q=" + encodeURIComponent(term)));
    },

    // --- Marketplace: supplier management (products, listings, bulk offers) ---
    // Paths follow the Phase 2 API doc. Create calls end in /create/; list, view, PATCH and DELETE use /{id}/.
    listSupplierProducts: function () { return listAll("/api/marketplace/supplier/products/"); },
    // The backend takes ONE image per product, in the "image" field, as multipart form data (not JSON).
    // If several files are chosen, the first one is sent.
    createSupplierProduct: function (body, images) {
      if (!images || !images.length) return request("POST", "/api/marketplace/supplier/products/create/", body);
      const fd = new FormData();
      Object.keys(body).forEach(function (k) { if (body[k] !== "" && body[k] != null) fd.append(k, body[k]); });
      fd.append("image", images[0]);
      return request("POST", "/api/marketplace/supplier/products/create/", fd);
    },
    updateSupplierProduct: function (id, body) { return request("PATCH", "/api/marketplace/supplier/products/" + encodeURIComponent(id) + "/", body); },
    deleteSupplierProduct: function (id) { return request("DELETE", "/api/marketplace/supplier/products/" + encodeURIComponent(id) + "/"); },

    listSupplierListings: function () { return listAll("/api/marketplace/supplier/listings/"); },
    createSupplierListing: function (body) { return request("POST", "/api/marketplace/supplier/listings/create/", body); },
    updateSupplierListing: function (id, body) { return request("PATCH", "/api/marketplace/supplier/listings/" + encodeURIComponent(id) + "/", body); },
    deleteSupplierListing: function (id) { return request("DELETE", "/api/marketplace/supplier/listings/" + encodeURIComponent(id) + "/"); },

    listSupplierOffers: function () { return listAll("/api/marketplace/supplier/offers/"); },
    createSupplierOffer: function (body) { return request("POST", "/api/marketplace/supplier/offers/create/", body); },
    updateSupplierOffer: function (id, body) { return request("PATCH", "/api/marketplace/supplier/offers/" + encodeURIComponent(id) + "/", body); },
    deleteSupplierOffer: function (id) { return request("DELETE", "/api/marketplace/supplier/offers/" + encodeURIComponent(id) + "/"); },

    // --- AI Farm Adviser ---
    // data = { farm_id, message, conversation_id? }. Returns the assistant's message (content, sources_used, is_safe, messages_remaining).
    // A 429 means the monthly message limit is used up; its message is ready to show.
    aiChat: function (data) {
      const body = { farm_id: toId(data.farm_id), message: data.message };
      if (data.conversation_id != null && data.conversation_id !== "" && !/^demo-/.test(String(data.conversation_id))) body.conversation_id = toId(data.conversation_id);
      return request("POST", "/api/ai/chat/", body);
    },
    // Every conversation of this farm, each with its messages.
    aiHistory: function (farmId) { return listAll("/api/ai/history/?farm_id=" + encodeURIComponent(farmId)); },
    // feedback: "HELPFUL" or "NOT_HELPFUL"
    aiFeedback: function (messageId, feedback) { return request("POST", "/api/ai/messages/" + encodeURIComponent(messageId) + "/feedback/", { feedback: feedback }); },
    // --- Supplier workspace ---
    // Apply to be a supplier. body: { business_name, business_type, registration_number, address, tax_id?, phone?, website? }.
    // Returns the new profile (onboarding_status PENDING until the AgroFlow team reviews it).
    onboardSupplier: async function (body) {
      return normSupplier(await request("POST", "/api/suppliers/onboard/", body));
    },
    // The signed-in user's supplier profile, or null when they have not applied to be a supplier yet (404 / 403).
    getSupplierProfile: async function () {
      try {
        return normSupplier(await request("GET", "/api/suppliers/profile/"));
      } catch (err) {
        if (err && (err.status === 404 || err.status === 403)) return null;
        throw err;
      }
    },
    // data = { offer_id, farm_id, quantity }. Joining is free and only creates a RESERVED order.
    joinGroupOrder: function (data) {
      return request("POST", "/api/group-orders/join/", { offer_id: toId(data.offer_id), farm_id: toId(data.farm_id), quantity: data.quantity });
    },
    // --- Supplier dashboard and orders (approved suppliers only; others get 403) ---
    // Returns { active_products, live_offers, total_units_reserved, pending_revenue, live_offers_list: [...] }.
    supplierDashboard: function () { return request("GET", "/api/marketplace/supplier/dashboard/"); },
    // Reservations made on this supplier's offers. offerId is optional.
    listSupplierOrders: function (offerId) {
      return listAll("/api/marketplace/supplier/orders/" + (offerId != null && offerId !== "" ? "?offer_id=" + encodeURIComponent(offerId) : ""));
    },

    // --- Group orders: a farmer's reservations ---
    // status is optional: RESERVED, PAID, RECEIVED or CANCELLED.
    listMyReservations: function (status) {
      return listAll("/api/group-orders/my-reservations/" + (status ? "?status=" + encodeURIComponent(status) : ""));
    },
    // Payment is simulated on the backend for now: it returns { message, reservation_id, payment_reference, amount, status: "PAID" }.
    payReservation: function (id) { return request("POST", "/api/group-orders/reservations/" + encodeURIComponent(id) + "/pay/", {}); },
    // Only allowed while the reservation is still RESERVED (unpaid).
    cancelReservation: function (id) { return request("POST", "/api/group-orders/reservations/" + encodeURIComponent(id) + "/cancel/", {}); },
    getGroupOrder: function (id) { return request("GET", "/api/group-orders/" + encodeURIComponent(id) + "/"); },
    // Supplier marks goods delivered. data = { quantity_delivered, notes? }.
    receiveGroupOrder: function (id, data) { return request("POST", "/api/group-orders/" + encodeURIComponent(id) + "/receive/", data || {}); },

    // --- Credit profile ---
    // Returns { score (null for now), completeness_percentage, evidence: [{ category, status }] }.
    // status is "Verified", "Self-reported" or "Missing".
    getCreditProfile: function (farmId) { return request("GET", "/api/farms/" + encodeURIComponent(farmId) + "/credit/"); },
    // Fetch the Financial Health Report. Optional params: {days} or {a_start,a_end,b_start,b_end}
    // days is one of 7, 30, 90, 180, 365. Custom dates are YYYY-MM-DD.
    // Returns { trend, cashflow, comparison: { period_a, period_b, label_a, label_b, days, custom } }.
    getCreditReport: async function (farmId, params) {
      var qs = "";
      if (params) {
        var parts = [];
        Object.keys(params).forEach(function (k) {
          if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
            parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(params[k]));
          }
        });
        if (parts.length) qs = "?" + parts.join("&");
      }
      return numDeep(await request("GET", "/api/farms/" + encodeURIComponent(farmId) + "/credit/report/" + qs));
    },

    // --- Banking ---
    listBankConnections: function (farmId) { return listAll("/api/banking/connections/?farm_id=" + encodeURIComponent(farmId)); },
    // data = { farm_id, provider }. Returns { connection_id, auth_url }: send the farmer to auth_url.
    connectBank: function (data) { return request("POST", "/api/banking/connect/", { farm_id: toId(data.farm_id), provider: data.provider }); },
    listBankTransactions: function (connectionId) { return listAll("/api/banking/transactions/?connection_id=" + encodeURIComponent(connectionId)); },
    revokeBankConnection: function (id) { return request("POST", "/api/banking/connections/" + encodeURIComponent(id) + "/revoke/", {}); },
    updateMemberRole: function (farmId, membershipId, role) {
      return request("PATCH", farmUrl("members", farmId) + encodeURIComponent(membershipId) + "/role/", { role: role });
    },
    removeMember: function (farmId, membershipId) {
      return request("DELETE", farmUrl("members", farmId) + encodeURIComponent(membershipId) + "/remove/");
    },
  };

  global.AgroAPI = AgroAPI;
})(window);