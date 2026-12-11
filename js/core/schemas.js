/* js/core/schemas.js - form schemas, farm catalog, Sell Birds */
"use strict";

  /* =====================================================================
     FORM SCHEMAS (one per record type)
     ===================================================================== */
  const flockOptions = () => state.data.flock.map((f) => [f.id, f.identifier]);
  const findFlock = (id) => state.data.flock.find((f) => String(f.id) === String(id));
  const flockName = (id) => (findFlock(id) || {}).identifier || "—";
  const list = (...a) => a;
  const UNITS = list("Egg", "Tray", "Crate", "Bird", "Bag", "Kg", "Litre", "Piece");
  const MED_UNITS = list("Bottle", "Vial", "Sachet", "ml", "Litre", "Piece");
  const SALE_UNITS = [["Crate", "Crate"], ["Tray", "Tray"], ["Egg", "Egg"], ["Bag", "Bag"], ["Kg", "Kg"]];
  const PURCHASE_UNITS = [["Bag", "Bag"], ["Bottle", "Bottle"], ["Kg", "Kg"], ["Litre", "Litre"], ["Crate", "Crate"], ["Tray", "Tray"], ["Piece", "Piece"]];
  const PRODUCTION_UNITS = [["Egg", "Egg"], ["Tray", "Tray"], ["Crate", "Crate"]];
  // UPDATED: Added "Livestock Purchase" for flock acquisition costs
  const EXPENSE_CATEGORIES = list("Labor", "Transport", "Utilities", "Rent/Lease", "Maintenance", "Veterinary Services", "Feed Purchase", "Medicine Purchase", "Livestock Purchase", "Miscellaneous", "General");
  const fieldOf = (s, name) => allFields(s).find((f) => f.name === name);
  const unitQty = (r) => `${fmtInt(r.quantity)}${r.unit ? " " + r.unit : ""}`;

  // ----- Discounts and payments -----
  const saleSubtotal = (v) => num(v.quantity) * num(v.price);
  const saleDiscount = (v) => {
    const sub = saleSubtotal(v);
    const raw = v.discount_type === "PERCENT" ? sub * (num(v.discount_value) / 100) : num(v.discount_value);
    return Math.min(sub, Math.max(0, raw));
  };
  const saleTotal = (v) => Math.max(0, saleSubtotal(v) - saleDiscount(v));
  const discountText = (r) => (num(r.discount_value) > 0 ? (r.discount_type === "PERCENT" ? `${num(r.discount_value)}%` : fmtMoney(r.discount_value)) : "None");
  const owedTone = (v) => (num(v) > 0 ? "red" : "green");
  const PAYMENT_KIND = { sales: "SALE", purchase: "PURCHASE", expense: "EXPENSE" };
  const PAYMENT_METHODS = [["CASH", "Cash"], ["BANK_TRANSFER", "Bank Transfer"], ["CARD", "Card/POS"], ["MOBILE_MONEY", "Mobile Money"]];
  const methodLabel = (m) => (PAYMENT_METHODS.find((x) => x[0] === String(m).toUpperCase()) || [0, m || "—"])[1];

  // ----- Adjust field options -----
  // UPDATED: Removed purchase (merged into expense). Expense adjust now includes stockable fields.
  const ADJUST_FIELDS = {
    expense: [
      ["date", "Date"],
      ["amount", "Amount"],
      ["category", "Category"],
      ["quantity", "Quantity"],
      ["unit_price", "Unit price"]
    ],
    sales: [
      ["date", "Date"],
      ["quantity", "Quantity"],
      ["unit_price", "Unit price"],
      ["total_amount", "Total amount"]
    ]
  };

  // Delivery states for supplier listings: the 36 states plus FCT, alphabetical.
  const NIGERIAN_STATES = list("Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta",
    "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos",
    "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara");

  // Countries for supplier listings. Nigeria first (the default), then the rest alphabetically.
  // The backend stores the name as plain text (no fixed choices), so a saved country that is not in this
  // list still opens correctly: the country field is marked keepUnknown.
  const COUNTRIES = list("Nigeria", "Benin", "Botswana", "Burkina Faso", "Cameroon", "Côte d'Ivoire", "Egypt", "Ethiopia", "Gambia",
    "Ghana", "Kenya", "Liberia", "Malawi", "Mali", "Morocco", "Niger", "Rwanda", "Senegal", "Sierra Leone", "South Africa", "Tanzania",
    "Togo", "Uganda", "United Kingdom", "United States", "Zambia", "Zimbabwe");

  // The country of a listing form's values. An empty value counts as Nigeria, matching the backend default.
  const listingCountry = (v) => String((v && v.country) || "").trim() || "Nigeria";

  const FARM_CATALOG = [
    { value: "layers", group: "Poultry", title: "Egg production", desc: "Flocks, daily egg collection and egg sales.", keywords: "poultry chicken eggs layers hens", ready: true },
    { value: "broilers", group: "Poultry", title: "Meat birds", desc: "Broiler flocks raised for meat.", keywords: "poultry chicken broilers meat", ready: false },
    { value: "both", group: "Poultry", title: "Egg and meat birds", desc: "Layers and broilers on the same farm.", keywords: "poultry chicken eggs meat both mixed", ready: false },
    { value: "corn", group: "Crops", title: "Corn (maize)", desc: "Planting, harvest and yield tracking.", keywords: "crop maize corn grain", ready: false },
    { value: "cocoa", group: "Crops", title: "Cocoa", desc: "Plantation, harvest and drying records.", keywords: "crop cocoa cacao plantation", ready: false },
    { value: "cassava", group: "Crops", title: "Cassava", desc: "Planting, harvest and processing records.", keywords: "crop cassava tuber root", ready: false },
    { value: "fish", group: "Fish and livestock", title: "Fish farming", desc: "Ponds, feeding and harvest records.", keywords: "fish catfish tilapia pond aquaculture", ready: false },
    { value: "cattle", group: "Fish and livestock", title: "Cattle and goats", desc: "Herd, health and sales records.", keywords: "livestock cattle cow goat sheep herd", ready: false },
  ];

  const SCHEMAS = {
    farm: {
      title: "Farm Setup", sub: "Tell us about your farm", saved: "Farm created successfully.", button: "Save",
      fields: [
        { name: "name", label: "Farm name", type: "text", placeholder: "Enter name", required: true, max: 100 },
        { name: "location", label: "Farm location", type: "text", placeholder: "Enter location" },
        { name: "currency", label: "Currency", type: "select", placeholder: "Enter currency", required: true, default: "NGN",
          options: [["NGN", "Nigerian Naira (₦)"], ["GHS", "Ghanaian Cedi (GH₵)"], ["KES", "Kenyan Shilling (KSh)"], ["ZAR", "South African Rand (R)"], ["USD", "US Dollar ($)"], ["GBP", "British Pound (£)"], ["EUR", "Euro (€)"]] },
        { name: "contact_info", label: "Farm contact", type: "text", placeholder: "Enter contact", phone: true },
        { name: "timezone", label: "Timezone", type: "select", placeholder: "Enter timezone", required: true, default: "Africa/Lagos",
          options: [["Africa/Lagos", "Africa/Lagos (WAT)"], ["Africa/Accra", "Africa/Accra (GMT)"], ["Africa/Nairobi", "Africa/Nairobi (EAT)"], ["Africa/Johannesburg", "Africa/Johannesburg (SAST)"], ["Europe/London", "Europe/London"], ["America/New_York", "America/New_York"], ["UTC", "UTC"]] },
        { name: "unit_system", label: "Unit preference", type: "select", placeholder: "Enter unit", required: true, default: "metric",
          options: [["metric", "Metric (kg, litres)"], ["imperial", "Imperial (lb, gallons)"]] },
      ],
    },
    opening: {
      title: "Add existing birds", sub: "Enter every group of birds already on your farm so your numbers start correct.", saved: "Existing birds added.", button: "Save flocks",
      fields: [
        { name: "date", label: "Date of Count", type: "date", required: true },
      ],
      // UPDATED: Added 'cost' field for flock acquisition cost (money: true shows commas while typing)
      rowFields: [
        { name: "identifier", label: "Flock Name", type: "text", placeholder: "Enter flock name", required: true },
        { name: "breed", label: "Breed/Type", type: "select", placeholder: "Enter breed", required: true, options: list("Isa Brown", "Lohmann Brown", "Hy-Line", "Bovans", "Noiler", "Other") },
        { name: "stage", label: "Production Stage", type: "select", placeholder: "Enter production stage", required: true, options: list("Chick", "Grower", "Pullet", "Layer", "Spent hen") },
        { name: "count", label: "Number of birds", type: "number", placeholder: "Enter number of birds", required: true, min: 1, integer: true },
        { name: "arrival_date", label: "Arrival Date", type: "date", placeholder: "When did you get this flock?", required: true },
        { name: "cost", label: "Acquisition Cost (₦)", type: "number", money: true, placeholder: "Optional: cost of this flock", min: 0, step: "0.01" },
      ],
    },
    flock: {
      title: "Flock Records", sub: "Add a new flock to your farm", saved: "Flock record saved.",
      errorMap: { initial_count: "starting_count" },
      fields: [
        { name: "identifier", label: "Flock Identifier", type: "text", placeholder: "Enter identifier", required: true },
        { name: "breed", label: "Breed/Type", type: "select", placeholder: "Enter breed", required: true, options: list("Isa Brown", "Lohmann Brown", "Hy-Line", "Bovans", "Noiler", "Other") },
        { name: "arrival_date", label: "Arrival Date", type: "date", placeholder: "Enter date", required: true },
        { name: "age_at_arrival", label: "Age at Arrival", type: "number", placeholder: "Enter age", min: 0, integer: true },
        { name: "starting_count", label: "Starting Bird Count", type: "number", placeholder: "Enter starting", required: true, min: 1, integer: true },
        // NEW: Acquisition cost field
        { name: "acquisition_cost", label: "Acquisition Cost (₦)", type: "number", money: true, placeholder: "Optional: total cost to acquire this flock", min: 0, step: "0.01" },
        { name: "current_count", label: "Current Bird Count", type: "computed", fmt: (v) => fmtInt(v) },
        { name: "stage", label: "Production Stage", type: "select", placeholder: "Enter production stage", required: true, options: list("Chick", "Grower", "Pullet", "Layer", "Spent hen") },
        { name: "mortality_rate", label: "Mortality Rate", type: "computed", fmt: (v) => v.toFixed(1) + "%" },
        { name: "status", label: "Flock Status", type: "select", placeholder: "Enter status", required: true, options: list("Active", "Sold out", "Closed") },
      ],
      calc: (v) => ({ current_count: num(v.starting_count), mortality_rate: 0 }),
    },
    production: {
      title: "Production Records", sub: "Record eggs collected from a flock", saved: "Production record saved.",
      errorMap: { quantity_collected: "collected", quantity_damaged: "damaged", event_date: "date" },
      unitFor: [
        { item: "item", unit: "unit_collected" },
        { item: "item", unit: "unit_damaged" },
      ],
      fields: [
        { name: "date", label: "Egg Collection Date", type: "date", required: true },
        { name: "flock", label: "Flock", type: "select", placeholder: "Enter flock", emptyText: "Add a flock first", required: true, options: flockOptions },
        { name: "item", label: "Item", type: "select", placeholder: "Select item", emptyText: "No egg items yet. Add one in Inventory first.", required: true,
          options: () => {
            const items = state.lookups.items || [];
            const eggs = items.filter(isEggItem);
            return (eggs.length ? eggs : items).map((i) => [i.id, i.name]);
          } },
        { name: "collected", label: "Eggs Collected", type: "number", placeholder: "Enter amount", required: true, min: 0, joinUnit: "unit_collected" },
        { name: "unit_collected", label: "Collected unit", type: "select", placeholder: "Select unit", required: true, options: PRODUCTION_UNITS },
        { name: "damaged", label: "Damaged/Broken Eggs", type: "number", placeholder: "Enter amount", min: 0, joinUnit: "unit_damaged" },
        { name: "unit_damaged", label: "Damaged unit", type: "select", placeholder: "Select unit", options: PRODUCTION_UNITS,
          when: (v) => v.damaged !== "" && v.damaged != null },
        { name: "recorded_by", label: "Recorded by", type: "readonly", value: () => state.user.name },
        { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
      ],
      check: (v) => (v.unit_collected && v.unit_collected === v.unit_damaged && num(v.damaged) > num(v.collected)
        ? { damaged: "Damaged eggs cannot be more than eggs collected." } : {}),
    },
    sales: {
      title: "Sales Records", sub: "Record a sale", saved: "Sale record saved.",
      errorMap: { event_date: "date", party: "customer", lines: "product" },
      unitFor: { item: "product", unit: "unit" },
      fields: [
        { name: "date", label: "Sale Date", type: "date", required: true },
        { name: "customer", label: "Customer", type: "text", placeholder: "Enter or choose a customer", required: true, suggest: () => state.lookups.customers.map((c) => c.name) },
        { name: "product", label: "Product", type: "select", placeholder: "Enter product", emptyText: "No products yet. Record egg production first.", required: true, options: () => state.lookups.items.map((i) => [i.id, i.name]) },
        { name: "quantity", label: "Quantities", type: "number", placeholder: "Enter quantity", required: true, min: 0.01, joinUnit: "unit" },
        { name: "unit", label: "Unit", type: "select", placeholder: "Select unit", required: true, options: SALE_UNITS },
        { name: "price", label: "Prices", type: "number", money: true, placeholder: "Enter price", required: true, min: 0, step: "0.01" },
        { name: "discount_type", label: "Discount Type", type: "select", default: "FIXED", options: [["FIXED", "Fixed Amount"], ["PERCENT", "Percentage (%)"]] },
        { name: "discount_value", label: "Discount Value", type: "number", money: true, placeholder: "0", min: 0, step: "0.01" },
        { name: "total", label: "Total Sale Value", type: "computed", fmt: fmtMoney },
        { name: "amount_paid", label: "Amount Paid Now", type: "number", money: true, placeholder: "0.00", min: 0, step: "0.01" },
        { name: "payment_method", label: "Payment Method", type: "select", placeholder: "Select method", default: "CASH", options: PAYMENT_METHODS },
        { name: "reference", label: "Reference (Optional)", type: "text", placeholder: "e.g. Receipt #123 or Bank Ref" },
        { name: "outstanding_balance", label: "Amount Owed", type: "computed", fmt: fmtMoney },
        { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
      ],
      calc: (v) => {
        const total = saleTotal(v);
        return { total, outstanding_balance: Math.max(0, total - num(v.amount_paid)) };
      },
      check: (v) => {
        const errs = {};
        if (v.discount_type === "PERCENT" && num(v.discount_value) > 100) errs.discount_value = "A percentage discount cannot be more than 100.";
        else if (v.discount_type !== "PERCENT" && num(v.discount_value) > saleSubtotal(v)) errs.discount_value = "The discount cannot be more than the sale amount.";
        if (num(v.amount_paid) > saleTotal(v)) errs.amount_paid = "Amount paid cannot be more than the total sale value.";
        return errs;
      },
    },
    // REMOVED: purchase schema - merged into expense below

    // UNIFIED Expense schema (replaces both Purchase and Expense).
    // The "Is this a stockable item?" switch shows/hides the right field groups via each field's when(v) rule
    // (forms.js applyWhenVisibility). A stockable expense is saved as a Purchase in api.js.
    expense: {
      title: "Expense Records", sub: "Record money going out (purchases, bills, costs)", saved: "Expense record saved.",
      errorMap: { event_date: "date", party: "supplier", notes: "description" },
      unitFor: { item: "item", unit: "unit", byName: true },
      fields: [
        { name: "date", label: "Date", type: "date", required: true },
        { name: "is_stockable", label: "Is this a stockable item?", type: "select", placeholder: "Select", required: true, default: "NO",
          options: [["YES", "Yes - adds to inventory (feed, medicine, equipment)"], ["NO", "No - pure expense (labor, utilities, transport)"]] },

        // --- STOCKABLE (shown only when is_stockable === "YES") ---
        { name: "item", label: "Item Name", type: "text", placeholder: "Type or select item (e.g., Layer Mash, Broiler Starter)",
          suggest: () => (state.lookups.items || []).map((i) => i.name), when: (v) => v.is_stockable === "YES" },
        { name: "quantity", label: "Quantity", type: "number", placeholder: "Enter quantity", min: 0.01, step: "0.01",
          when: (v) => v.is_stockable === "YES" },
        { name: "unit", label: "Unit", type: "select", placeholder: "Select unit", options: PURCHASE_UNITS,
          when: (v) => v.is_stockable === "YES" },
        { name: "unit_cost", label: "Unit Cost (₦)", type: "number", money: true, placeholder: "Cost per unit", min: 0, step: "0.01",
          when: (v) => v.is_stockable === "YES" },
        { name: "total_cost", label: "Total Cost", type: "computed", fmt: fmtMoney, when: (v) => v.is_stockable === "YES" },
        { name: "receipt_status", label: "Receipt Status", type: "select", default: "RECEIVED",
          options: [["RECEIVED", "Received"], ["ORDERED", "Ordered"]], when: (v) => v.is_stockable === "YES" },

        // --- PURE EXPENSE (shown only when is_stockable !== "YES") ---
        { name: "category", label: "Category", type: "select", placeholder: "Select category", required: true, options: EXPENSE_CATEGORIES,
          when: (v) => v.is_stockable !== "YES" },
        { name: "description", label: "Description", type: "textarea", short: true, placeholder: "Describe this expense",
          when: (v) => v.is_stockable !== "YES" },
        { name: "amount", label: "Total Amount (₦)", type: "number", money: true, placeholder: "Enter amount", required: true, min: 0.01, step: "0.01",
          when: (v) => v.is_stockable !== "YES" },

        // --- COMMON (always shown) ---
        { name: "supplier", label: "Supplier", type: "text", placeholder: "Enter or choose a supplier",
          suggest: () => (state.lookups.suppliers || []).map((x) => x.name) },
        { name: "amount_paid", label: "Amount Paid Now (₦)", type: "number", money: true, placeholder: "0.00", min: 0, step: "0.01" },
        { name: "payment_method", label: "Payment Method", type: "select", placeholder: "Select method", default: "CASH", options: PAYMENT_METHODS },
        { name: "reference", label: "Reference (Optional)", type: "text", placeholder: "e.g. Receipt #123 or Bank Ref" },
        { name: "outstanding_balance", label: "Amount Owed (₦)", type: "computed", fmt: fmtMoney },
        { name: "notes", label: "Notes", type: "textarea", placeholder: "Additional details" },
      ],
      calc: (v) => {
        const yes = v.is_stockable === "YES";
        const total = yes ? Math.max(0, num(v.quantity) * num(v.unit_cost)) : num(v.amount);
        return { amount: total, total_cost: total, outstanding_balance: Math.max(0, total - num(v.amount_paid)) };
      },
      check: (v) => {
        const yes = v.is_stockable === "YES";
        const total = yes ? num(v.quantity) * num(v.unit_cost) : num(v.amount);
        const errs = {};
        if (num(v.amount_paid) > total) errs.amount_paid = "Amount paid cannot be more than the total.";
        if (yes && !String(v.item || "").trim()) errs.item = "Item name is required for stockable items.";
        if (yes && !String(v.supplier || "").trim()) errs.supplier = "A supplier is required for stockable items.";
        return errs;
      },
    },
    activity: {
      title: "Farm Activities", sub: "Track daily farm operations, treatments, and losses.", saved: "Activity saved.",
      errorMap: { event_date: "date" },
      centered: true,
      tabs: [
        { key: "feed", label: "Feed consumption", code: "FEED_CONSUMPTION",
          unitFor: { item: "feed_item", unit: "unit", byName: true },
          deductPreview: { item: "feed_item", qty: "quantity", unit: "unit", byName: true },
          fields: [
            { name: "date", label: "Date", type: "date", required: true },
            { name: "feed_item", label: "Feed item", type: "select", placeholder: "Select feed item",
              emptyText: "No feed items yet. Add one in Inventory first.", required: true,
              options: () => {
                const items = (state.lookups && state.lookups.items) || [];
                const feeds = items.filter((i) => String(i.category || "").toUpperCase() === "FEED");
                const pool = feeds.length ? feeds : items.filter((i) => !isEggItem(i));
                return pool.map((i) => [i.name, i.name]);
              } },
            { name: "quantity", label: "Quantity", type: "number", placeholder: "Enter quantity", required: true, min: 0.01, joinUnit: "unit" },
            { name: "unit", label: "Unit", type: "select", placeholder: "Enter unit", required: true, options: UNITS },
            { name: "flock", label: "Flock", type: "select", placeholder: "Enter flock", emptyText: "No flocks yet", options: flockOptions },
            { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
          ],
          summary: (v) => `${v.feed_item}: ${v.quantity} ${v.unit}` },
        { key: "mortality", label: "Mortality", code: "MORTALITY", errorMap: { event_date: "date", quantity: "birds" },
          fields: [
            { name: "date", label: "Date", type: "date", required: true },
            { name: "flock", label: "Flock", type: "select", placeholder: "Enter flock", emptyText: "Add a flock first", required: true, options: flockOptions },
            { name: "birds", label: "Number of birds", type: "number", placeholder: "Enter number of birds", required: true, min: 1, integer: true },
            { name: "reason", label: "Reason/cause", type: "text", placeholder: "Enter reason", required: true },
            { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
          ],
          summary: (v) => `${v.birds} bird${num(v.birds) === 1 ? "" : "s"}: ${v.reason}`,
          check: (v) => {
            const fl = findFlock(v.flock);
            return fl && num(v.birds) > num(fl.current_count) ? { birds: `Cannot be more than the flock's current count (${fmtInt(fl.current_count)}).` } : {};
          },
          impact: (v) => {
            const fl = findFlock(v.flock);
            return fl ? `${fl.identifier} will go from ${fmtInt(fl.current_count)} to ${fmtInt(Math.max(0, num(fl.current_count) - num(v.birds)))} birds.` : "";
          } },
        { key: "medication", label: "Medication", code: "MEDICATION",
          unitFor: { item: "med_item", unit: "unit", byName: true },
          deductPreview: { item: "med_item", qty: "quantity", unit: "unit", byName: true },
          fields: [
            { name: "date", label: "Date", type: "date", required: true },
            { name: "flock", label: "Flock", type: "select", placeholder: "Enter flock", emptyText: "Add a flock first", required: true, options: flockOptions },
            { name: "med_item", label: "Medicine", type: "text", placeholder: "Type or select medicine", required: true,
              suggest: () => {
                const items = (state.lookups && state.lookups.items) || [];
                return items.filter((i) => /MEDICINE|VACCINE|VACCINATION/i.test(String(i.category || ""))).map((i) => i.name);
              } },
            { name: "quantity", label: "Quantity", type: "number", placeholder: "Enter quantity", required: true, min: 0.01, joinUnit: "unit" },
            { name: "unit", label: "Unit", type: "select", placeholder: "Enter unit", required: true, options: MED_UNITS },
            { name: "next_due", label: "Next due date", type: "date", placeholder: "Enter date", noDefault: true },
            { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
          ],
          summary: (v) => `${v.med_item} (${v.quantity} ${v.unit})${v.next_due ? ", next due " + fmtDate(v.next_due) : ""}` },
        { key: "vaccination", label: "Vaccination", code: "VACCINATION",
          unitFor: { item: "vax_item", unit: "unit", byName: true },
          deductPreview: { item: "vax_item", qty: "quantity", unit: "unit", byName: true },
          fields: [
            { name: "date", label: "Date", type: "date", required: true },
            { name: "flock", label: "Flock", type: "select", placeholder: "Enter flock", emptyText: "Add a flock first", required: true, options: flockOptions },
            { name: "vax_item", label: "Vaccine", type: "text", placeholder: "Type or select vaccine", required: true,
              suggest: () => {
                const items = (state.lookups && state.lookups.items) || [];
                return items.filter((i) => /MEDICINE|VACCINE|VACCINATION/i.test(String(i.category || ""))).map((i) => i.name);
              } },
            { name: "quantity", label: "Quantity", type: "number", placeholder: "Enter quantity", required: true, min: 0.01, joinUnit: "unit" },
            { name: "unit", label: "Unit", type: "select", placeholder: "Enter unit", required: true, options: MED_UNITS },
            { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
          ],
          summary: (v) => `${v.vax_item}: ${v.quantity} ${v.unit}` },
        { key: "flock_change", label: "Flock change", code: "FLOCK_CHANGE",
          fields: [
            { name: "date", label: "Date", type: "date", required: true },
            { name: "change_type", label: "Change type", type: "text", placeholder: "Enter change type", required: true, suggest: list("Culled", "Sold", "Transferred out", "Transferred in", "Added") },
            { name: "quantity", label: "Quantity", type: "number", placeholder: "Enter quantity", required: true, min: 1, integer: true },
            { name: "reason", label: "Reason", type: "text", placeholder: "Enter reason" },
          ],
          summary: (v) => `${v.change_type}: ${v.quantity}${v.reason ? " (" + v.reason + ")" : ""}` },
        { key: "damage", label: "Damage", code: "LOSS",
          fields: [
            { name: "date", label: "Date", type: "date", required: true },
            { name: "affected", label: "Affected Item/Quantity", type: "text", placeholder: "Enter item and quantity", required: true },
            { name: "reason", label: "Reason", type: "text", placeholder: "Enter reason", required: true },
            { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
          ],
          summary: (v) => `${v.affected}: ${v.reason}` },
        { key: "others", label: "Others", code: "OTHER",
          fields: [
            { name: "date", label: "Date", type: "date", required: true },
            { name: "type_description", label: "Type/Description", type: "text", placeholder: "Enter type or description", required: true },
            { name: "reason", label: "Reason", type: "text", placeholder: "Enter reason" },
            { name: "notes", label: "Notes", type: "textarea", placeholder: "Write Something" },
          ],
          summary: (v) => `${v.type_description}${v.reason ? ": " + v.reason : ""}` },
      ],
    },

    // ----- Marketplace: supplier forms -----
    // The supplier workspace has no farm lookups, so state.lookups.units is loaded on entry
    // (see loadSupplier in js/views/supplier.js). Every option function is null-guarded so the
    // modal always opens, even when the lists are still empty.
    sup_product: {
      title: "Add Product", sub: "Define a product you want to sell", saved: "Product saved.",
      fields: [
        { name: "name", label: "Product Name", type: "text", placeholder: "e.g., Layer Mash 25kg", required: true, max: 255 },
        { name: "category", label: "Category", type: "select", placeholder: "Select category", required: true,
          options: [["FEED", "Feed & Nutrition"], ["VET", "Veterinary & Health"], ["EQUIPMENT", "Equipment & Housing"], ["OTHER", "Other"]] },
        // Only for "Other": the supplier's own category name. validate() skips it while it is hidden.
        { name: "custom_category", label: "Specify category", type: "text", placeholder: "What type of product is this?", required: true, max: 100,
          when: (v) => v.category === "OTHER" },
        { name: "description", label: "Description", type: "textarea", short: true, placeholder: "Describe your product" },
        { name: "base_unit", label: "Base Unit", type: "select", placeholder: "Select unit", required: true,
          emptyText: "Loading units…",
          options: () => ((state.lookups && state.lookups.units) || []).map((u) => [u.id, u.name]) },
        // NEW: product image (rendered as a file input by controlHTML in forms.js; uploaded as multipart)
        { name: "image", label: "Product image", type: "file", accept: "image/*", placeholder: "Choose or drop an image" },
      ],
    },
    sup_listing: {
      title: "Add Listing", sub: "Set price, stock, and availability for a product", saved: "Listing saved.",
      fields: [
        { name: "product", label: "Product", type: "select", placeholder: "Select product", emptyText: "Add a product first", required: true,
          options: () => ((state.supplier && state.supplier.products) || []).map((p) => [p.id, p.name]) },
        { name: "price_per_unit", label: "Price per Unit (₦)", type: "number", money: true, placeholder: "0.00", required: true, min: 0.01, step: "0.01" },
        { name: "stock_quantity", label: "Stock Quantity", type: "number", placeholder: "0", required: true, min: 0, step: "0.01" },
        // Location: country first, then the state (a dropdown for Nigeria, a text box elsewhere), then the city.
        // keepUnknown: a saved value that is not in the list is added as an option, so editing never loses it.
        { name: "country", label: "Country", type: "select", placeholder: "Select country", required: true, default: "Nigeria", options: COUNTRIES, keepUnknown: true },
        // UPDATED: single "location" field split into delivery_state + city
        { name: "delivery_state", label: "Delivery state", type: "select", placeholder: "Select state", required: true, options: NIGERIAN_STATES, keepUnknown: true,
          when: (v) => listingCountry(v) === "Nigeria" },
        // Helper for every other country. It is not a backend field: the forms.js save branch sends its value
        // as delivery_state and removes it from the body. Two fields cannot share one name, hence the separate name.
        { name: "delivery_state_other", label: "State / Region", type: "text", placeholder: "e.g., Greater Accra", required: true, max: 100,
          when: (v) => listingCountry(v) !== "Nigeria" },
        // remoteSuggest: suggestions are loaded from the server while typing (forms.js).
        { name: "city", label: "City", type: "text", placeholder: "e.g., Ikeja", max: 100, remoteSuggest: "city" },
        { name: "available_from", label: "Available From", type: "date", required: true },
        { name: "available_until", label: "Available Until", type: "date", required: true, noDefault: true },
      ],
      check: (v) => (v.available_from && v.available_until && v.available_until < v.available_from
        ? { available_until: "End date cannot be before the start date." } : {}),
    },
    sup_offer: {
      title: "Create Bulk Offer", sub: "Offer a discount for bulk purchases", saved: "Bulk offer created.",
      fields: [
        // spPlace (js/views/supplier.js) gives "City, State" plus the country when it is not Nigeria.
        { name: "listing", label: "Listing", type: "select", placeholder: "Select listing", emptyText: "Add a listing first", required: true,
          options: () => ((state.supplier && state.supplier.listings) || []).map((l) => [l.id, `${l.product_name || "Product"} - ${spPlace(l)}`]) },
        { name: "target_quantity", label: "Target Quantity", type: "number", placeholder: "Total quantity for discount", required: true, min: 1, step: "0.01" },
        { name: "min_threshold", label: "Minimum Threshold", type: "number", placeholder: "Minimum to activate offer", required: true, min: 1, step: "0.01" },
        { name: "discounted_price_per_unit", label: "Discounted Price (₦)", type: "number", money: true, placeholder: "0.00", required: true, min: 0.01, step: "0.01" },
        { name: "expiry_date", label: "Expiry Date", type: "date", required: true, noDefault: true },
        { name: "terms_and_conditions", label: "Terms & Conditions", type: "textarea", short: true, placeholder: "Optional terms" },
      ],
      check: (v) => {
        const errs = {};
        if (num(v.min_threshold) > num(v.target_quantity)) errs.min_threshold = "Minimum cannot be more than the target quantity.";
        const listing = ((state.supplier && state.supplier.listings) || []).find((l) => String(l.id) === String(v.listing));
        if (listing && num(listing.price_per_unit) > 0 && num(v.discounted_price_per_unit) >= num(listing.price_per_unit)) {
          errs.discounted_price_per_unit = `Must be lower than the listing price (${fmtMoney(listing.price_per_unit)}).`;
        }
        return errs;
      },
    },
  };

  // ----- "Sell Birds" -----
  const BIRD_UNITS = [["Bird", "Bird"], ["Crate", "Crate"], ["Kg", "Kg"]];
  let sellFlock = null;

  const isEggItem = (i) => String(i.category || "").toUpperCase() === "EGG" || /egg/i.test(i.name || "");
  const isLivestockItem = (i) => String(i.category || "").toUpperCase() === "LIVESTOCK";
  const isBirdItem = (i) => isLivestockItem(i) || /hen|bird|rooster|cock|chicken|broiler|layer|pullet|cull/i.test(i.name || "");
  const birdItems = () => {
    const all = state.lookups.items.filter((i) => !isEggItem(i));
    const stock = all.filter(isLivestockItem);
    if (stock.length) return stock;
    const birds = all.filter(isBirdItem);
    return birds.length ? birds : all;
  };

  SCHEMAS.sellbirds = {
    ...SCHEMAS.sales,
    title: "Sell Birds",
    sub: "Record a sale of birds from this flock",
    saved: "Bird sale recorded.",
    fields: SCHEMAS.sales.fields
      .filter((f) => !["discount_type", "discount_value"].includes(f.name))
      .map((f) => {
        if (f.name === "unit") return { ...f, options: BIRD_UNITS };
        if (f.name === "product") {
          return { ...f, label: "Type of Bird", placeholder: "Select type of bird", emptyText: "No bird items yet. Add an item such as Spent hens on the server first.", options: () => birdItems().map((i) => [i.id, i.name]) };
        }
        return f;
      }),
    check: (v) => {
      const errs = {};
      if (sellFlock && num(v.quantity) > num(sellFlock.current_count)) {
        errs.quantity = `Cannot be more than the flock's current count (${fmtInt(sellFlock.current_count)}).`;
      }
      if (num(v.amount_paid) > saleTotal(v)) errs.amount_paid = "Amount paid cannot be more than the total sale value.";
      return errs;
    },
  };