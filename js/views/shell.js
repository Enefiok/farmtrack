/* js/views/shell.js - renderShell, renderNav, route, renderView */
"use strict";

  /* =====================================================================
     SHELL RENDERING + ROUTER
     ===================================================================== */
  let lastTab = "flock";
  // A tab that is hidden for this farm type (e.g. Production on a meat-bird farm) falls back to Flock.
  // An unknown tab (for example an old #/records/adjustment link) also falls back to Flock.
  const pickTab = (sub) => {
    const ok = visibleTabs().map(([k]) => k);
    return ok.includes(sub) ? sub : ok.includes(lastTab) ? lastTab : "flock";
  };
  function route() {
    const [, page = "dashboard", sub] = location.hash.split("/");
    // In the supplier workspace only the supplier pages exist; anything else opens the supplier dashboard.
    if (state.workspace === "supplier") return { page: SUPPLIER_NAV.some((n) => n[0] === page) ? page : "sup-dashboard", sub };
    if (page === "notifications") return { page: window.AgroNotif ? AgroNotif.originPage() : "dashboard", sub, notifications: true }; // sidebar keeps highlighting the page you came from
    let p = NAV.some((n) => n[0] === page) ? page : "dashboard";
    // A typed #/users by someone who is not an Owner or Administrator goes to the dashboard.
    // The farm() check matters: before farms load there is no role yet, and we must not bounce on refresh.
    if (farm() && !canAccessPage(p)) p = "dashboard";
    return { page: p, sub };
  }

  function renderShell() {
    const f = farm();
    const sup = state.workspace === "supplier";
    // No farm yet: no search bar and no green farm button, only the "No farms yet" box in the page.
    $(".farm-wrap").hidden = !f && !sup;
    $("#search-box").hidden = !f || sup;
    document.body.classList.toggle("no-farm", !f && !sup);
    const btn = $("#farm-btn");
    btn.classList.toggle("ws-static", sup);
    if (sup) {
      // In the supplier workspace this box shows the business instead of a farm, and is not a menu.
      btn.removeAttribute("data-menu");
      btn.innerHTML = `<div><b>${esc(spName())}</b><small>${esc(spSubline())}</small></div>${spVerified() ? icon("verified", 18) : ""}`;
    } else if (f) {
      btn.setAttribute("data-menu", "farm-menu");
      btn.innerHTML = `<div><b>${esc(f.name)}</b>${f.location ? `<small>${esc(f.location)}</small>` : ""}</div>${icon("chevronDown", 16)}`;
    }
    // Farm switcher: every farm the user belongs to, plus "Add new farm"
    $("#farm-menu").innerHTML =
      `<div class="menu-label">Your farms</div>` +
      state.farms.map((x) => {
        const on = x.id === state.farmId;
        return `<button class="menu-item${on ? " on" : ""}" data-action="switch-farm" data-id="${esc(x.id)}" role="menuitemradio" aria-checked="${on}"><span class="mi-txt"><b>${esc(x.name)}</b>${x.location ? `<small>${esc(x.location)}</small>` : ""}</span>${on ? icon("check", 16) : ""}</button>`;
      }).join("") +
      `<div class="menu-sep"></div><button class="menu-item menu-add" data-action="create-farm">${icon("plus", 16)}<span>Add new farm</span></button>`;
    renderWorkspaceSwitcher();
    $("#menu-btn").innerHTML = icon("menu", 20);
    $("#search-box").innerHTML = `${icon("search", 18)}<input id="search" type="search" placeholder="Search" aria-label="Search" autocomplete="off">`;
    $("#bell-btn").innerHTML = icon("bell", 18);
    $("#bell-btn").parentElement.hidden = sup; // notifications belong to a farm
    if (window.AgroNotif) AgroNotif.sync(); // unread badge + bell dropdown
    $("#user-btn").innerHTML = `<span class="avatar" aria-hidden="true">${esc(initials(state.user.name))}</span><div><b>${esc(state.user.name)}</b><small>${esc(state.user.email)}</small></div>${icon("chevronDown", 18)}`;
    $("#user-menu").innerHTML = `<div class="head"><b>${esc(state.user.name)}</b><span>${esc(state.user.email)}</span></div><button data-action="signout">Sign out ${icon("logout", 16)}</button>`;
  }

  function renderNav() {
    const { page } = route();
    $("#nav").innerHTML = navList().filter(([k]) => canAccessPage(k)).map(([k, l]) =>
      `<a class="nav-link" href="#/${k}" ${k === page ? 'aria-current="page"' : ""}>${icon(NAV_ICON[k], 18)}<span>${esc(l)}</span></a>`).join("");
  }

  function renderView() {
    renderNav();
    const view = $("#view");
    const { page, sub } = route();
    document.body.classList.toggle("no-topsearch", state.workspace === "supplier" || page === "marketplace" || page === "ai" || page === "bank" || page === "credit"); // these pages have their own search or nothing to search
    const names = Object.fromEntries([...NAV, ...SUPPLIER_NAV]);
    document.title = `${names[page]} | AgroFlow`;
    // The supplier workspace has its own loading and error states (state.supplier), so a slow or failed
    // farm load must not hide it behind the farm's "Something went wrong" card.
    if (state.workspace === "supplier") { view.innerHTML = supplierView(page); return; }
    if (state.status === "loading") { view.innerHTML = loadingView(); return; }
    if (state.status === "error") { view.innerHTML = errorView(); return; }
    if (state.status === "forbidden") { view.innerHTML = restrictedView(); return; }
    if (!state.farms.length) { view.innerHTML = noFarmView(); return; }
    if (params.has("restricted") && page === "dashboard") { view.innerHTML = restrictedView(); return; } // preview of the design
    if (route().notifications) { view.innerHTML = notificationsView(sub); document.title = "Notifications | AgroFlow"; return; }
    if (page === "dashboard") {
      if (state.inventory.farmId !== state.farmId) state.inventory = { items: [], units: [], status: "idle", farmId: state.farmId };
      if (state.inventory.status === "idle") loadInventory();
      view.innerHTML = dashboardView();
      bindChart();
    } else if (page === "records") {
      const type = pickTab(sub);
      lastTab = type;
      view.innerHTML = recordsView(type);
    } else if (page === "inventory") {
      if (state.inventory.farmId !== state.farmId) state.inventory = { items: [], units: [], status: "idle", farmId: state.farmId };
      if (state.inventory.status === "idle") loadInventory();
      view.innerHTML = inventoryView();
    } else if (page === "credit") {
      view.innerHTML = creditView();
    } else if (page === "bank") {
      view.innerHTML = bankView();
    } else if (page === "marketplace") {
      view.innerHTML = marketplaceView();
    } else if (page === "ai") {
      view.innerHTML = aiView();
      setTimeout(aiScroll, 0);
    } else if (page === "reports") {
      view.innerHTML = reportsView(sub);
    } else if (page === "users") {
      // Only Owners and Administrators can reach this page (see canAccessPage in permissions.js).
      if (!state.users || state.users.farmId !== state.farmId) state.users = { farmId: state.farmId, members: [], invites: [], status: "idle" };
      if (state.users.status === "idle") loadUsers();
      view.innerHTML = usersView();
    } else {
      view.innerHTML = comingSoon(names[page]);
    }
  }

  /* =====================================================================
     WORKSPACE SWITCHER
     One user can be a farmer and a supplier. The top bar button switches between
     "My Farm" and "My Supplier Business"; the sidebar, the pages and the data all follow it.
     ===================================================================== */
  const navList = () => (state.workspace === "supplier" ? SUPPLIER_NAV : NAV);

  function renderWorkspaceSwitcher() {
    const sup = state.workspace === "supplier", f = farm();
    $("#ws-btn").innerHTML = `${icon(sup ? "market" : "bird", 18)}<span class="ws-label">${sup ? "My Supplier Business" : "My Farm"}</span>${icon("chevronDown", 16)}`;
    $("#ws-btn").setAttribute("aria-label", `Workspace: ${sup ? "My Supplier Business" : "My Farm"}. Switch workspace`);
    const item = (ws, title, sub, on) =>
      `<button class="menu-item${on ? " on" : ""}" type="button" data-action="switch-workspace" data-ws="${ws}" role="menuitemradio" aria-checked="${on}"><span class="mi-txt"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${on ? icon("check", 16) : ""}</button>`;
    $("#ws-menu").innerHTML = `<div class="menu-label">Workspace</div>` +
      item("farm", "My Farm", f ? f.name : "No farm yet", !sup) +
      item("supplier", "My Supplier Business", spMenuSub(), sup);
  }

  function setWorkspace(ws) {
    closeMenus();
    if ((ws !== "farm" && ws !== "supplier") || ws === state.workspace) return;
    state.workspace = ws;
    try { localStorage.setItem("agroflow:v1:workspace", ws); } catch (e) { /* storage unavailable */ }
    document.body.classList.remove("nav-open");
    const target = ws === "supplier" ? "#/sup-dashboard" : "#/dashboard";
    if (location.hash !== target) location.hash = target;
    renderShell();
    renderView();
    window.scrollTo(0, 0);
    if (ws === "supplier" && state.supplier.status !== "ready") loadSupplier();
  }