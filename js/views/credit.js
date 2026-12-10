/* js/views/credit.js - Credit Profile
   Overview: the farm's overall health score (where you stand today) + the 5 Cs metrics list.
   Financial Report: everything is about the SELECTED period (presets or custom Period A vs Period B).
   Backend contract: v3.7-cash (rating_status, requirements incl. cogs_coverage, confidence, flags, metrics, score_at_end). */
"use strict";

  const CREDIT_STATUS = {
    recorded: ["Recorded", "recorded"],
    insufficient: ["Insufficient Data", "insufficient"],
    no_activity: ["No Activity", "no_activity"]
  };

  // Inline badge colours so the badges look right even without matching CSS classes.
  const CR_BADGE_STYLE = {
    recorded: "background:#dcfce7;color:#166534;",
    insufficient: "background:#f3f4f6;color:#6b7280;",
    no_activity: "background:#f3f4f6;color:#6b7280;"
  };
  const CR_BADGE_BASE = "display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;";

  const CREDIT_DEMO = {
    score: null,
    health_score: null,
    completeness_percentage: 50,
    rating_status: "NOT_RATED",
    requirements: {
      active_months: { have: 1, need: 3 },
      total_sales: { have: 18, need: 10 },
      active_weeks: { have: 2, need: 4 },
      cogs_coverage: { have: 0, need: 60 }
    },
    confidence: "low",
    flags: ["suspicious_margin", "cogs_coverage_low", "low_collection_rate"],
    metrics: [
      {
        key: "capacity", label: "Capacity (Cashflow)", score: null, status: "INSUFFICIENT_DATA", state: "insufficient_data",
        reason: "Only 0% of sales have cost data",
        sub_scores: { margin: null, collection_rate: 0, stability: 0 },
        collection_rate: 0,
        cogs_coverage: 0
      },
      { key: "character", label: "Character (Consistency)", score: null, status: "INSUFFICIENT_DATA", state: "insufficient_data", reason: "Need 4+ active weeks, have 2" },
      { key: "conditions", label: "Conditions (Mortality)", score: null, status: "NO_ACTIVITY", state: "insufficient_data", reason: "Record mortality or production data" },
      { key: "capital", label: "Capital (Assets)", score: 38, status: "RECORDED", state: "scored", reason: "" }
    ],
    evidence: [],
    history: []
  };

  const CREDIT_REPORT_DEMO = {
    trend: [],
    cashflow: [
      { label: "03 Dec", month: "03 Dec", revenue: 0, expense: 0, profit: 0 }
    ],
    current_score: null,
    current_band: "Building",
    current_completeness: 50,
    rating_status: "NOT_RATED",
    requirements: {
      active_months: { have: 1, need: 3 },
      total_sales: { have: 18, need: 10 },
      active_weeks: { have: 2, need: 4 },
      cogs_coverage: { have: 0, need: 60 }
    },
    confidence: "low",
    flags: ["suspicious_margin", "cogs_coverage_low", "low_collection_rate"],
    metrics: [],
    comparison: {
      period_a: { revenue: 0, expense: 0, profit: 0, score_at_end: null, has_data: false },
      period_b: { revenue: 0, expense: 0, profit: 0, score_at_end: null, has_data: false },
      label_a: "Last 7 days", label_b: "Previous 7 days", days: 7, custom: false
    }
  };

  const CR_PRESETS = [
    { days: 7, label: "Last 7 days" },
    { days: 30, label: "Last 30 days" },
    { days: 90, label: "Last 90 days" },
    { days: 180, label: "Last 6 months" },
    { days: 365, label: "Last year" },
    { days: "custom", label: "Custom range" },
  ];

  const crState = {
    status: "idle", farmId: null, data: null, error: "", errStatus: 0,
    reportData: null,
    activeTab: "overview",
    charts: {},
    period: { days: 180, custom: false, aStart: "", aEnd: "", bStart: "", bEnd: "" },
    reportLoading: false,
  };

  // RECORDED -> recorded, INSUFFICIENT_DATA -> insufficient, NO_ACTIVITY -> no_activity
  function creditStatusKey(s) {
    const v = String(s || "").toUpperCase().replace(/\s+/g, "_");
    if (v === "RECORDED") return "recorded";
    if (v === "INSUFFICIENT_DATA") return "insufficient";
    if (v === "NO_ACTIVITY") return "no_activity";
    return "no_activity";
  }

  // Accepts the metric key first (capacity, character, ...), falls back to the label text.
  function creditIcon(key, label) {
    const k = String(key || "").toLowerCase();
    if (k === "capacity") return "wallet";
    if (k === "character") return "clock";
    if (k === "conditions") return "alert";
    if (k === "capital") return "inventory";
    const c = String(label || "").toLowerCase();
    if (c.indexOf("capacity") > -1 || c.indexOf("cash") > -1 || c.indexOf("margin") > -1) return "wallet";
    if (c.indexOf("character") > -1 || c.indexOf("consist") > -1) return "clock";
    if (c.indexOf("conditions") > -1 || c.indexOf("mortal") > -1) return "alert";
    if (c.indexOf("capital") > -1 || c.indexOf("asset") > -1) return "inventory";
    return "records";
  }

  // ---------- Overall score (Overview) ----------
  // The report endpoint is the source of truth; the profile endpoint is the fallback.
  function crCurrent() {
    const r = crState.reportData || {}, d = crState.data || {};
    const rawScore = r.current_score != null ? r.current_score : d.health_score;
    const rawComp = r.current_completeness != null ? r.current_completeness : d.completeness_percentage;
    let rating = String(r.rating_status || d.rating_status || "").toUpperCase();
    // Older responses without rating_status: a score means rated, no score means not rated.
    if (!rating) rating = rawScore == null ? "NOT_RATED" : "RATED";
    // A not-rated farm never shows a score, whatever the number says.
    const score = rating === "NOT_RATED" || rawScore == null ? null : Math.round(num(rawScore));
    return {
      score: score,
      rating: rating,
      band: r.current_band || d.band || "Building",
      completeness: Math.max(0, Math.min(100, Math.round(num(rawComp)))),
      requirements: r.requirements || d.requirements || null,
      confidence: String(r.confidence || d.confidence || "").toLowerCase(),
      flags: Array.isArray(r.flags) ? r.flags : (Array.isArray(d.flags) ? d.flags : [])
    };
  }

  function crBandColor(band) {
    const b = String(band || "").toLowerCase();
    if (b === "strong" || b === "good") return "#16a34a";
    if (b === "fair") return "#d97706";
    if (b === "weak") return "#dc2626";
    return "#6b7280";
  }

  // ---------- Charts ----------
  // The backend buckets cashflow to the selected period (days, weeks or months), so every bucket is kept.
  // The chart is only skipped when there is no money at all in the whole window.
  function crCashRows(report) {
    const c = report && Array.isArray(report.cashflow) ? report.cashflow : [];
    const any = c.some(x => (Number(x.revenue) || 0) > 0 || (Number(x.expense) || 0) > 0);
    return any ? c : [];
  }
  // One point is just a dot, so a trend needs at least two. A NOT_RATED farm has no trend at all.
  function crTrendRows(report) {
    if (!report) return [];
    if (String(report.rating_status || "").toUpperCase() === "NOT_RATED") return [];
    const t = Array.isArray(report.trend) ? report.trend : [];
    return t.length >= 2 ? t : [];
  }

  function crDestroyCharts() {
    Object.keys(crState.charts).forEach(function (k) {
      try { crState.charts[k].destroy(); } catch (e) { /* gone */ }
    });
    crState.charts = {};
  }

  function crRenderCharts(report) {
    crDestroyCharts();
    if (!report || typeof Chart === "undefined") return;
    const trend = crTrendRows(report);
    const cash = crCashRows(report);

    const trendEl = document.getElementById("cr-chart-trend");
    if (trendEl && trend.length) {
      crState.charts.trend = new Chart(trendEl, {
        type: "line",
        data: {
          labels: trend.map(t => t.date),
          datasets: [{
            label: "Farm health score",
            data: trend.map(t => t.score == null ? null : Number(t.score)),
            borderColor: "#16a34a", backgroundColor: "rgba(22,163,74,0.12)",
            fill: true, tension: 0.35, pointRadius: 4, pointBackgroundColor: "#16a34a",
            spanGaps: true
          }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          scales: { y: { min: 0, max: 100, ticks: { stepSize: 20 } } },
          plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: ctx => { const p = trend[ctx.dataIndex]; return p && p.band ? "Band: " + p.band : ""; } } } }
        }
      });
    }

    const cashEl = document.getElementById("cr-chart-cashflow");
    if (cashEl && cash.length) {
      crState.charts.cashflow = new Chart(cashEl, {
        type: "bar",
        data: {
          // label is the backend's ready-made x-axis text; month is only a fallback for older responses.
          labels: cash.map(c => c.label || c.month),
          datasets: [
            { label: "Revenue", data: cash.map(c => Number(c.revenue) || 0), backgroundColor: "#16a34a", borderRadius: 4 },
            { label: "Expenses", data: cash.map(c => Number(c.expense) || 0), backgroundColor: "#dc2626", borderRadius: 4 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, ticks: { callback: v => crCompact(v) } } },
          plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: ctx => ctx.dataset.label + ": " + crMoney(ctx.parsed.y) } } }
        }
      });
    }
  }

  // ---------- Formatting ----------
  function crCurrency() {
    try {
      const f = state && (state.farm || (Array.isArray(state.farms) && state.farms.find(x => String(x.id) === String(state.farmId))));
      return (f && f.settings && f.settings.currency) || "NGN";
    } catch (e) { return "NGN"; }
  }
  function crMoney(v) {
    const n = Number(v) || 0;
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: crCurrency(), maximumFractionDigits: 0 }).format(n); }
    catch (e) { return String(Math.round(n)); }
  }
  function crCompact(v) {
    try { return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(v); }
    catch (e) { return String(v); }
  }

  // ---------- Period params ----------
  function crReportParams() {
    const p = crState.period;
    if (p.custom && p.aStart && p.aEnd && p.bStart && p.bEnd) {
      return { a_start: p.aStart, a_end: p.aEnd, b_start: p.bStart, b_end: p.bEnd };
    }
    return { days: p.days === "custom" ? 180 : p.days };
  }

  async function crFetchReport() {
    crState.reportLoading = true;
    paintCredit();
    try {
      crState.reportData = DEV ? CREDIT_REPORT_DEMO : await AgroAPI.getCreditReport(state.farmId, crReportParams());
    } catch (e) {
      console.warn("Credit report failed:", e && e.status, e && e.data);
      crState.reportData = null;
    }
    crState.reportLoading = false;
    paintCredit();
  }

  window.setCreditPeriod = function (val) {
    if (val === "custom") {
      crState.period.custom = true;
      const today = new Date().toISOString().slice(0, 10);
      const ago = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
      if (!crState.period.aEnd) crState.period.aEnd = today;
      if (!crState.period.aStart) crState.period.aStart = ago;
      if (!crState.period.bEnd) crState.period.bEnd = ago;
      if (!crState.period.bStart) crState.period.bStart = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
      paintCredit();
    } else {
      crState.period.custom = false;
      crState.period.days = Number(val);
      crFetchReport();
    }
  };

  window.setCustomPeriodField = function (key, val) {
    crState.period[key] = val;
  };

  window.applyCustomPeriod = function () {
    const p = crState.period;
    if (p.aStart && p.aEnd && p.bStart && p.bEnd) crFetchReport();
  };

  // ---------- Data loading ----------
  async function loadCredit() {
    if (crState.status === "loading") return;
    const farmId = state.farmId;
    if (crState.farmId !== farmId) { crState.data = null; crState.reportData = null; crState.farmId = farmId; }
    if (!crState.data) { crState.status = "loading"; paintCredit(); }
    try {
      if (DEV) {
        await delay(300);
        crState.data = CREDIT_DEMO;
        crState.reportData = CREDIT_REPORT_DEMO;
      } else {
        const profileData = await AgroAPI.getCreditProfile(farmId);
        crState.data = profileData;
        await crFetchReport();
        crState.status = "ready"; crState.error = ""; crState.errStatus = 0;
        if (farmId !== state.farmId) return;
        paintCredit();
        return;
      }
      crState.status = "ready"; crState.error = ""; crState.errStatus = 0;
    } catch (err) {
      crState.status = "error"; crState.errStatus = (err && err.status) || 0;
      crState.error = crState.errStatus === 403
        ? "You do not have access to the credit profile on this farm. Ask the farm owner."
        : (err && err.message) || "We could not load your credit profile.";
    }
    if (farmId !== state.farmId) return;
    paintCredit();
  }

  function paintCredit() {
    const b = $("#cr-body"); if (!b) return;
    crDestroyCharts();
    b.innerHTML = creditBodyHTML();
    b.setAttribute("aria-busy", String(crState.status === "loading" || crState.reportLoading));
    if (crState.status === "ready" && crState.activeTab === "report" && crState.reportData) {
      setTimeout(() => crRenderCharts(crState.reportData), 0);
    }
  }

  window.setCreditTab = function (tabName) {
    crState.activeTab = tabName === "report" ? "report" : "overview";
    paintCredit();
  };

  // ---------- Banners ----------
  // Shown for NOT_RATED and PROVISIONAL: what is still needed for a full rating.
  function requirementsBanner(reqs) {
    if (!reqs) return "";
    const items = [];
    if (reqs.active_months && reqs.active_months.have < reqs.active_months.need) {
      items.push(`${reqs.active_months.need - reqs.active_months.have} more active month(s)`);
    }
    if (reqs.total_sales && reqs.total_sales.have < reqs.total_sales.need) {
      items.push(`${reqs.total_sales.need - reqs.total_sales.have} more sale(s)`);
    }
    if (reqs.active_weeks && reqs.active_weeks.have < reqs.active_weeks.need) {
      items.push(`${reqs.active_weeks.need - reqs.active_weeks.have} more active week(s)`);
    }
    if (reqs.cogs_coverage && reqs.cogs_coverage.have < reqs.cogs_coverage.need) {
      items.push(`${reqs.cogs_coverage.need - reqs.cogs_coverage.have}% more COGS coverage`);
    }
    if (items.length === 0) return "";
    return `<div style="background:#fef3c7;border:1px solid #fbbf24;border-radius:8px;padding:12px;margin-bottom:16px">
    <p style="margin:0;font-size:14px;color:#92400e"><b>Progress to Rated:</b> You need ${esc(items.join(", "))} to receive a full credit rating.</p>
  </div>`;
  }

  function flagsBanner(flags) {
    if (!flags || flags.length === 0) return "";
    const flagMessages = {
      "suspicious_margin": "Unusually high profit margin detected",
      "high_customer_concentration": "Revenue heavily dependent on one customer",
      "zero_mortality_multi_cycle": "No mortality recorded across multiple cycles",
      "high_archive_or_void_ratio": "High percentage of archived/voided records",
      "late_entries": "Many records entered long after their event date",
      "cogs_coverage_low": "Low COGS coverage in sales records",
      "low_collection_rate": "Low collection rate on sales"
    };
    return `<div style="background:#fee2e2;border:1px solid #ef4444;border-radius:8px;padding:12px;margin-bottom:16px">
    <p style="margin:0 0 8px;font-size:14px;color:#991b1b"><b>\u26a0 Flags:</b></p>
    <ul style="margin:0;padding-left:20px;font-size:13px;color:#991b1b">
      ${flags.map(f => `<li>${esc(flagMessages[f] || f)}</li>`).join("")}
    </ul>
  </div>`;
  }

  // ---------- Overview ----------
  // The score sits inside the ring, in the colour of its band.
  function creditRing(score, band) {
    const has = score != null;
    const pct = has ? Math.max(0, Math.min(100, score)) : 0;
    const color = has ? crBandColor(band) : "#9ca3af";
    const r = 70, c = 2 * Math.PI * r, off = c * (1 - pct / 100);
    return `<div class="cr-ring" role="img" aria-label="${has ? "Farm health score " + score + ", " + esc(band) : "Farm health score not yet available"}">
      <svg viewBox="0 0 180 180" aria-hidden="true"><circle class="t" cx="90" cy="90" r="${r}"/><circle class="v" cx="90" cy="90" r="${r}" style="stroke:${color}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>
      <div><b style="color:${color}">${has ? esc(String(score)) : "\u2014"}</b><span>${has ? esc(band) : "Not yet available"}</span></div>
    </div>`;
  }

  // One metric row. Score shows only when the metric is actually scored.
  function creditRow(e) {
    const key = creditStatusKey(e.status);
    const [label, cls] = CREDIT_STATUS[key];
    const name = e.label || e.category || "";
    const scored = e.state === "scored" && e.score != null;
    const scoreHTML = scored
      ? `<span class="cr-score" style="font-weight:700;color:#111827;margin-right:10px;white-space:nowrap">${esc(String(Math.round(Number(e.score) || 0)))}</span>`
      : `<span class="cr-score" style="color:#9ca3af;font-size:13px;margin-right:10px;white-space:nowrap">Not enough data</span>`;
    const reasonHTML = e.reason
      ? `<small style="display:block;margin-top:2px;color:#6b7280;font-size:12px;font-weight:400">${esc(e.reason)}</small>`
      : "";
    let subInfo = "";
    if (e.key === "capacity" && e.collection_rate != null) {
      subInfo = `<small style="display:block;margin-top:4px;color:#6b7280;font-size:11px;font-weight:400">Collection rate: ${esc(String(e.collection_rate))}%${e.cogs_coverage != null ? ` \u00b7 COGS coverage: ${esc(String(e.cogs_coverage))}%` : ""}</small>`;
    }
    return `<li><span class="cr-ico" aria-hidden="true">${icon(creditIcon(e.key, name), 20)}</span><span class="cr-name">${esc(name)}${reasonHTML}${subInfo}</span>${scoreHTML}<span class="cr-badge ${cls}" style="${CR_BADGE_BASE}${CR_BADGE_STYLE[key]}">${key === "recorded" ? icon("verified", 14) : ""}${esc(label)}</span></li>`;
  }

  function creditOverviewHTML() {
    const d = crState.data || {};
    const cur = crCurrent();
    const rows = Array.isArray(d.metrics) ? d.metrics : [];
    const hasGaps = rows.some(e => creditStatusKey(e.status) !== "recorded");
    const muted = "margin:0;color:#6b7280;font-size:13px;";

    const showReqs = cur.rating === "NOT_RATED" || cur.rating === "PROVISIONAL";
    const banners = (showReqs ? requirementsBanner(cur.requirements) : "") + flagsBanner(cur.flags);

    const provisionalBadge = cur.rating === "PROVISIONAL"
      ? `<span style="display:inline-block;margin:8px 0 0;padding:3px 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:600">Limited Data</span>`
      : "";
    const confidenceLine = cur.score != null && cur.confidence
      ? `<p style="${muted}margin-top:6px">Confidence: ${esc(cur.confidence.charAt(0).toUpperCase() + cur.confidence.slice(1))}</p>`
      : "";

    // No score yet: a plain message instead of an empty ring.
    const scoreBlock = cur.score == null
      ? `<div style="text-align:center;padding:24px 8px">
          <p style="margin:0;font-size:36px;font-weight:800;color:#9ca3af;line-height:1">\u2014</p>
          <p style="margin:8px 0 0;font-size:15px;font-weight:600;color:#6b7280">Not yet available</p>
        </div>`
      : creditRing(cur.score, cur.band) + provisionalBadge + confidenceLine;

    return `${banners}<div class="cr-grid">
        <div class="cr-card cr-side">
          <h2>Farm health score</h2>
          ${scoreBlock}
          <p style="${muted}">${cur.completeness}% of your farm data recorded</p>
          <a class="btn ghost" href="#/records?tab=activity">Add farm records${icon("arrowRight", 16)}</a>
        </div>
        <div class="cr-card cr-list">
          <h2>Your farm evidence</h2>
          ${rows.length ? `<ul>${rows.map(creditRow).join("")}</ul>` : `<p>No evidence has been recorded yet.</p>`}
          ${hasGaps ? `<p style="${muted}margin-top:12px">Items marked Insufficient Data or No Activity hold your score back. Record them to build your evidence.</p>` : ""}
        </div>
      </div>
      <p style="${muted}margin-top:14px">${d.score != null ? `<b>Credit score: ${esc(String(d.score))}</b> \u2014 approved for lenders. ` : ""}This is evidence you can choose to share with a lender. It is not a loan approval.</p>`;
  }

  // ---------- Financial Report ----------
  const CR_CARD = "background:#fff;border:1px solid rgba(0,0,0,.08);border-radius:16px;box-shadow:0 1px 3px rgba(0,0,0,.05);padding:20px;box-sizing:border-box;";

  function crPctChange(a, b) {
    a = Number(a) || 0; b = Number(b) || 0;
    if (b === 0) return a === 0 ? 0 : null;
    return ((a - b) / Math.abs(b)) * 100;
  }

  // Green or red arrow with the percentage. higherIsBetter=false flips the colours (spending more is bad).
  function crDeltaHTML(a, b, higherIsBetter, size) {
    const pct = crPctChange(a, b);
    const fs = size || 13;
    if (pct === null) return `<span style="color:#6b7280;font-size:${fs}px">new</span>`;
    if (Math.abs(pct) < 0.05) return `<span style="color:#6b7280;font-size:${fs}px">\u2014 0%</span>`;
    const up = pct > 0;
    const good = higherIsBetter ? up : !up;
    return `<span style="color:${good ? "#16a34a" : "#dc2626"};font-weight:600;font-size:${fs}px">${up ? "\u25b2" : "\u25bc"} ${Math.abs(pct).toFixed(1)}%</span>`;
  }

  function crFmtVal(v, isMoney) {
    return isMoney ? crMoney(v) : String(Math.round((Number(v) || 0) * 10) / 10);
  }

  // A period only counts when the backend says it has data. A missing or zero score_at_end means "not rated".
  // If the backend does not send has_data (older response), the period is treated as having data.
  function crHas(period, key) {
    const p = period || {};
    if (p.has_data === false) return false;
    if (key === "score_at_end") return p.score_at_end != null && (Number(p.score_at_end) || 0) > 0;
    return true;
  }

  const CR_NODATA = `<span style="color:#9ca3af;font-weight:500">No data</span>`;
  const CR_NOTRATED = `<span style="color:#9ca3af;font-weight:500">Not rated</span>`;

  // What to show when a value is missing: "No data" if the whole period is empty, "Not rated" if only the score is missing.
  function crMissing(period, key) {
    const p = period || {};
    if (key === "score_at_end" && p.has_data !== false) return CR_NOTRATED;
    return CR_NODATA;
  }

  function crCompareRow(label, pa, pb, key, isMoney, higherIsBetter) {
    const okA = crHas(pa, key), okB = crHas(pb, key);
    // No arrow unless both sides have data: a change against an empty period means nothing.
    const change = okA && okB ? crDeltaHTML(pa[key], pb[key], higherIsBetter) : `<span style="color:#9ca3af">\u2014</span>`;
    return `<tr>
      <td style="padding:10px 8px 10px 0;color:#374151;font-weight:500">${esc(label)}</td>
      <td style="padding:10px 8px;text-align:right;font-weight:600">${okA ? esc(crFmtVal(pa[key], isMoney)) : crMissing(pa, key)}</td>
      <td style="padding:10px 8px;text-align:right;color:#6b7280">${okB ? esc(crFmtVal(pb[key], isMoney)) : crMissing(pb, key)}</td>
      <td style="padding:10px 0 10px 8px;text-align:right;white-space:nowrap">${change}</td>
    </tr>`;
  }

  function crPeriodToolbar() {
    const p = crState.period;
    const opts = CR_PRESETS.map(o => {
      const val = o.days === "custom" ? "custom" : String(o.days);
      const on = p.custom ? val === "custom" : String(p.days) === val;
      return `<option value="${val}" ${on ? "selected" : ""}>${o.label}</option>`;
    }).join("");
    const selStyle = "padding:8px 12px;border:1px solid rgba(0,0,0,.15);border-radius:8px;background:#fff;font:inherit;cursor:pointer;";
    const inputStyle = "padding:6px 8px;border:1px solid rgba(0,0,0,.15);border-radius:8px;font:inherit;";
    const custom = p.custom ? `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;padding-top:12px;border-top:1px solid rgba(0,0,0,.06)">
        <span style="font-size:13px;color:#6b7280;font-weight:600">Period A</span>
        <input type="date" style="${inputStyle}" value="${esc(p.aStart)}" onchange="window.setCustomPeriodField('aStart', this.value)">
        <span style="color:#6b7280">to</span>
        <input type="date" style="${inputStyle}" value="${esc(p.aEnd)}" onchange="window.setCustomPeriodField('aEnd', this.value)">
        <span style="font-size:13px;color:#6b7280;font-weight:600;margin-left:8px">Period B</span>
        <input type="date" style="${inputStyle}" value="${esc(p.bStart)}" onchange="window.setCustomPeriodField('bStart', this.value)">
        <span style="color:#6b7280">to</span>
        <input type="date" style="${inputStyle}" value="${esc(p.bEnd)}" onchange="window.setCustomPeriodField('bEnd', this.value)">
        <button class="btn primary" type="button" style="margin-left:8px" onclick="window.applyCustomPeriod()">Compare</button>
      </div>` : "";
    return `<div style="${CR_CARD}padding:14px 20px">
      <label style="font-size:13px;color:#6b7280;margin-right:8px">Period:</label>
      <select style="${selStyle}" onchange="window.setCreditPeriod(this.value)">${opts}</select>
      ${crState.reportLoading ? `<span style="margin-left:12px;font-size:13px;color:#6b7280">Updating\u2026</span>` : ""}
      ${custom}
    </div>`;
  }

  // One tile: the selected period's number, with its change against the other period.
  function crTileHTML(label, pa, pb, key, isMoney, higherIsBetter, labB) {
    const okA = crHas(pa, key), okB = crHas(pb, key);
    const value = okA
      ? `<div style="font-size:26px;font-weight:800;line-height:1.1;color:#111827">${esc(crFmtVal(pa[key], isMoney))}</div>`
      : `<div style="font-size:20px;font-weight:600;line-height:1.4;color:#9ca3af">${key === "score_at_end" && (pa || {}).has_data !== false ? "Not rated" : "No data"}</div>`;
    let foot = "";
    if (okA && okB) foot = `${crDeltaHTML(pa[key], pb[key], higherIsBetter)} <span style="font-size:12px;color:#9ca3af">vs ${esc(labB)}</span>`;
    else if (okA) foot = `<span style="font-size:12px;color:#9ca3af">${key === "score_at_end" && (pb || {}).has_data !== false ? "Not rated" : "No data"} for ${esc(labB)}</span>`;
    return `<div style="${CR_CARD}padding:16px">
      <p style="margin:0 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#6b7280;font-weight:600">${esc(label)}</p>
      ${value}
      <div style="margin-top:6px;min-height:18px">${foot}</div>
    </div>`;
  }

  function crTilesHTML(cmp) {
    const a = (cmp && cmp.period_a) || {};
    const b = (cmp && cmp.period_b) || {};
    const labB = (cmp && cmp.label_b) || "previous period";
    return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">
      ${crTileHTML("Score at end", a, b, "score_at_end", false, true, labB)}
      ${crTileHTML("Revenue", a, b, "revenue", true, true, labB)}
      ${crTileHTML("Expenses", a, b, "expense", true, false, labB)}
      ${crTileHTML("Profit", a, b, "profit", true, true, labB)}
    </div>`;
  }

  function crComparisonHTML(cmp) {
    const a = (cmp && cmp.period_a) || {};
    const b = (cmp && cmp.period_b) || {};
    const labA = (cmp && cmp.label_a) || "Last 6 months";
    const labB = (cmp && cmp.label_b) || "Previous 6 months";
    return `<div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <thead>
          <tr style="color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:.04em">
            <th style="text-align:left;padding:0 8px 8px 0;font-weight:600">Metric</th>
            <th style="text-align:right;padding:0 8px 8px;font-weight:600">${esc(labA)}</th>
            <th style="text-align:right;padding:0 8px 8px;font-weight:600">${esc(labB)}</th>
            <th style="text-align:right;padding:0 0 8px 8px;font-weight:600">Change</th>
          </tr>
        </thead>
        <tbody style="border-top:1px solid rgba(0,0,0,.08)">
          ${crCompareRow("Score at end", a, b, "score_at_end", false, true)}
          ${crCompareRow("Revenue", a, b, "revenue", true, true)}
          ${crCompareRow("Expenses", a, b, "expense", true, false)}
          ${crCompareRow("Profit", a, b, "profit", true, true)}
        </tbody>
      </table>
    </div>`;
  }

  function creditReportHTML() {
    const r = crState.reportData;
    const toolbar = crPeriodToolbar();
    if (!r) {
      const loading = crState.reportLoading;
      return `<div style="display:grid;gap:16px">${toolbar}
        <div style="${CR_CARD}text-align:center;color:#6b7280">
          <h2 style="margin:0 0 8px">${loading ? "Loading report" : "Financial report not available"}</h2>
          <p style="margin:0">${loading ? "Loading the report\u2026" : "We could not load the report right now. Pick a period again or reload to try again."}</p>
        </div></div>`;
    }

    const cmp = r.comparison || {};
    const trend = crTrendRows(r);
    const cash = crCashRows(r);
    const notRated = String(r.rating_status || "").toUpperCase() === "NOT_RATED";
    const empty = msg => `<p style="color:#6b7280;margin:40px 0;text-align:center">${esc(msg)}</p>`;
    const labA = cmp.label_a || "Selected period", labB = cmp.label_b || "previous period";
    const trendEmptyMsg = notRated
      ? "Your trend appears once your farm has a credit rating."
      : "Your trend appears after a few more records.";

    return `<div style="display:grid;gap:16px">
      ${toolbar}
      <p style="margin:0;font-size:14px;color:#374151"><b>${esc(labA)}</b> <span style="color:#6b7280">compared with</span> <b>${esc(labB)}</b></p>
      ${crTilesHTML(cmp)}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:16px">
        <div style="${CR_CARD}">
          <h2 style="margin:0 0 4px;font-size:18px">Score trend</h2>
          <p style="margin:0 0 12px;color:#6b7280;font-size:13px">How your score moved over time.</p>
          ${trend.length ? `<div style="position:relative;height:260px"><canvas id="cr-chart-trend"></canvas></div>` : empty(trendEmptyMsg)}
        </div>
        <div style="${CR_CARD}">
          <h2 style="margin:0 0 4px;font-size:18px">Cashflow</h2>
          <p style="margin:0 0 12px;color:#6b7280;font-size:13px">Revenue and expenses over the selected period.</p>
          ${cash.length ? `<div style="position:relative;height:260px"><canvas id="cr-chart-cashflow"></canvas></div>` : empty("No sales or expenses recorded yet.")}
        </div>
      </div>
      <div style="${CR_CARD}">
        <h2 style="margin:0 0 12px;font-size:18px">Period details</h2>
        ${crComparisonHTML(cmp)}
      </div>
    </div>`;
  }

  // ---------- Tabs + body ----------
  function crTabsHTML() {
    const tab = (key, label) => {
      const on = crState.activeTab === key;
      const style = "padding:10px 18px;border:0;background:none;cursor:pointer;font:inherit;font-weight:600;font-size:15px;"
        + "border-bottom:3px solid " + (on ? "#16a34a" : "transparent") + ";"
        + "color:" + (on ? "#16a34a" : "#6b7280") + ";margin-bottom:-1px;";
      return `<button type="button" role="tab" aria-selected="${on}" style="${style}" onclick="window.setCreditTab('${key}')">${label}</button>`;
    };
    return `<div role="tablist" style="display:flex;gap:4px;border-bottom:1px solid rgba(0,0,0,.1);margin-bottom:20px">
      ${tab("overview", "Overview")}${tab("report", "Financial Report")}
    </div>`;
  }

  function creditBodyHTML() {
    if (crState.status === "loading" || crState.status === "idle") return loadingView();
    if (crState.status === "error") {
      return `<div class="state-card err" role="alert">${icon("alert", 28)}<h2>We could not load your credit profile</h2><p>${esc(crState.error)}</p>${crState.errStatus === 403 ? "" : `<button class="btn pill" type="button" data-action="credit-retry">Try again</button>`}</div>`;
    }
    return crTabsHTML() + (crState.activeTab === "report" ? creditReportHTML() : creditOverviewHTML());
  }

  function creditView() {
    if (crState.farmId !== state.farmId || crState.status === "idle") setTimeout(loadCredit, 0);
    else if (crState.status === "ready" && crState.activeTab === "report" && crState.reportData) {
      setTimeout(() => crRenderCharts(crState.reportData), 0);
    }
    return `<section class="cr">
      <div class="cr-head">
        <p class="cr-eyebrow">Grow your farm</p>
        <h1>Credit Profile</h1>
        <p class="cr-sub">Your farm records, brought together. Always yours to share.</p>
      </div>
      <div id="cr-body" aria-live="polite" aria-busy="${crState.status !== "ready"}">${crState.farmId === state.farmId ? creditBodyHTML() : loadingView()}</div>
    </section>`;
  }