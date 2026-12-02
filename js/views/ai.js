/* js/views/ai.js - AI Farm Adviser chat.
   POST /api/ai/chat/ { farm_id, message, conversation_id? } -> the assistant's message (content, sources_used, is_safe, messages_remaining).
   GET  /api/ai/history/?farm_id= -> conversations, each with its messages.
   POST /api/ai/messages/<id>/feedback/ { feedback } -> HELPFUL or NOT_HELPFUL (change AI_FEEDBACK if the backend uses other codes).
   Everything is scoped to the active farm. With ?demo=1 or ?dev=1 the answers are made up locally. */
"use strict";

  const AI_FEEDBACK = { up: "HELPFUL", down: "NOT_HELPFUL" };
  const AI_PROMPTS = ["How is my production trending?", "Which expenses are the highest this month?", "How much feed should I order?", "Is my mortality rate normal?"];

  // activeId: the open conversation (null = a new chat). pendingConv: which conversation a message in flight belongs to.
  const aiState = { farmId: null, status: "idle", error: "", convs: [], activeId: null, pending: null, failed: null, pendingConv: null, sending: false, remaining: null, limitMsg: "", draft: "", listOpen: false, demoCount: 0 };

  function aiReset() {
    Object.assign(aiState, { farmId: state.farmId, status: "idle", error: "", convs: [], activeId: null, pending: null, failed: null, pendingConv: null, sending: false, remaining: null, limitMsg: "", draft: "", listOpen: false });
  }

  const aiNormMsg = (m) => ({
    id: m.id != null ? m.id : null,
    role: String(m.role || "").toUpperCase() === "USER" ? "user" : "assistant",
    content: m.content || "",
    sources: Array.isArray(m.sources_used) ? m.sources_used : [],
    safe: m.is_safe !== false,
    feedback: m.feedback ? String(m.feedback).toUpperCase() : null,
    at: m.created_at || "",
  });
  const aiNormConv = (c) => ({ id: c.id, title: c.title || "New chat", updated: c.updated_at || c.created_at || "", messages: (Array.isArray(c.messages) ? c.messages : []).map(aiNormMsg) });
  const aiSort = () => aiState.convs.sort((a, b) => (new Date(b.updated) || 0) - (new Date(a.updated) || 0));
  const aiActive = () => aiState.convs.find((c) => String(c.id) === String(aiState.activeId)) || null;
  const aiMsgs = () => (aiActive() ? aiActive().messages : []);
  // A message in flight (or one that failed) only shows in the conversation it was sent from.
  const aiHere = () => String(aiState.pendingConv == null ? "" : aiState.pendingConv) === String(aiState.activeId == null ? "" : aiState.activeId);

  // Light formatting for answers: **bold**, "- " and "1." lists, paragraphs. Everything is escaped first.
  function aiFormat(text) {
    const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    const out = []; let list = null;
    String(text || "").split(/\r?\n/).forEach((line) => {
      const li = line.match(/^\s*(?:[-*\u2022]|\d+[.)])\s+(.*)$/);
      if (li) {
        const tag = /^\s*\d/.test(line) ? "ol" : "ul";
        if (list !== tag) { if (list) out.push(`</${list}>`); out.push(`<${tag}>`); list = tag; }
        out.push(`<li>${inline(li[1])}</li>`);
        return;
      }
      if (list) { out.push(`</${list}>`); list = null; }
      if (line.trim()) out.push(`<p>${inline(line)}</p>`);
    });
    if (list) out.push(`</${list}>`);
    return out.join("");
  }

  async function loadAI(quiet) {
    if (!state.farmId) return;
    if (aiState.farmId !== state.farmId) aiReset();
    if (aiState.status === "loading") return;
    const farmId = state.farmId;
    if (!quiet) { aiState.status = "loading"; paintAI(false); }
    try {
      if (DEV) await delay(300);
      else {
        const rows = await AgroAPI.aiHistory(farmId);
        if (farmId !== state.farmId) return; // the farm was switched while loading
        aiState.convs = rows.map(aiNormConv);
      }
      aiSort();
      aiState.status = "ready"; aiState.error = "";
    } catch (err) {
      if (quiet) return; // a quiet refresh failing changes nothing on screen
      aiState.status = "error";
      aiState.error = (err && err.message) || "We could not load your conversations.";
    }
    paintAI(false);
  }

  /* ---------- drawing ---------- */
  function aiSideHTML() {
    let list;
    if (aiState.status === "idle" || aiState.status === "loading") list = `<i class="sk sk-line" style="height:44px"></i><i class="sk sk-line" style="height:44px"></i><i class="sk sk-line" style="height:44px"></i>`;
    else if (aiState.status === "error") list = `<p class="ai-side-note">We could not load past chats.</p><button class="btn ghost" type="button" data-action="ai-retry">Try again</button>`;
    else if (!aiState.convs.length) list = `<p class="ai-side-note">Your past chats will show up here.</p>`;
    else list = aiState.convs.map((c) => `<button class="ai-conv" type="button" data-action="ai-open" data-id="${esc(c.id)}" ${String(c.id) === String(aiState.activeId) ? 'aria-current="true"' : ""}><b>${esc(c.title)}</b>${c.updated ? `<small>${esc(fmtWhen(c.updated))}</small>` : ""}</button>`).join("");
    return `<button class="btn ai-new" type="button" data-action="ai-new">${icon("plus", 16)}New chat</button><div class="ai-convs">${list}</div>`;
  }

  function aiBubble(m) {
    if (m.role === "user") return `<div class="ai-msg user"><div class="ai-bubble">${esc(m.content).replace(/\n/g, "<br>")}</div></div>`;
    const src = m.sources.length ? `<div class="ai-sources"><span>Sources</span>${m.sources.map((s) => `<em>${esc(s)}</em>`).join("")}</div>` : "";
    const flag = m.safe ? "" : `<p class="ai-flag">${icon("alert", 14)}Check this answer with a vet or adviser before acting on it.</p>`;
    const fb = m.id == null ? "" : `<div class="ai-fb" role="group" aria-label="Was this helpful?">
        <button type="button" data-action="ai-feedback" data-id="${esc(m.id)}" data-value="${AI_FEEDBACK.up}" aria-pressed="${m.feedback === AI_FEEDBACK.up}" aria-label="Helpful">${icon("thumbsUp", 15)}</button>
        <button type="button" class="down" data-action="ai-feedback" data-id="${esc(m.id)}" data-value="${AI_FEEDBACK.down}" aria-pressed="${m.feedback === AI_FEEDBACK.down}" aria-label="Not helpful">${icon("thumbsUp", 15)}</button></div>`;
    return `<div class="ai-msg bot"><span class="ai-avatar" aria-hidden="true">${icon("sparkle", 16)}</span><div class="ai-col"><div class="ai-bubble">${aiFormat(m.content)}</div>${flag}${src}${fb}</div></div>`;
  }

  function aiThreadHTML() {
    if (aiState.status === "idle" || aiState.status === "loading") {
      return `<div class="ai-msg bot"><span class="ai-avatar"><i class="sk sk-ico" style="width:32px;height:32px;border-radius:50%"></i></span><div class="ai-col" style="flex:1"><i class="sk sk-line" style="height:64px;width:70%"></i></div></div>`;
    }
    const msgs = aiMsgs(), here = aiHere();
    const hasPending = here && aiState.pending, hasFailed = here && aiState.failed;
    if (!msgs.length && !hasPending && !hasFailed) {
      const retry = aiState.status === "error" ? `<p class="ai-note-err" role="alert">${esc(aiState.error)} <button class="link" type="button" data-action="ai-retry">Try again</button></p>` : "";
      return `<div class="ai-empty">${icon("sparkle", 28)}<h2>Ask your Farm Adviser</h2><p>Get answers about your flocks, feed, costs and sales, based on your farm\u2019s own records.</p>${retry}
        <div class="ai-prompts">${AI_PROMPTS.map((p) => `<button type="button" class="ai-prompt" data-action="ai-prompt" data-text="${esc(p)}">${esc(p)}</button>`).join("")}</div></div>`;
    }
    let html = msgs.map(aiBubble).join("");
    const mine = hasPending ? aiState.pending : hasFailed ? aiState.failed : null;
    if (mine) html += `<div class="ai-msg user"><div class="ai-bubble">${esc(mine.text).replace(/\n/g, "<br>")}</div></div>`;
    if (hasPending) html += `<div class="ai-msg bot"><span class="ai-avatar" aria-hidden="true">${icon("sparkle", 16)}</span><div class="ai-col"><div class="ai-bubble ai-typing" role="status" aria-label="The adviser is typing"><i></i><i></i><i></i></div></div></div>`;
    if (hasFailed) html += `<div class="ai-msg bot"><span class="ai-avatar err" aria-hidden="true">${icon("alert", 16)}</span><div class="ai-col"><div class="ai-bubble err" role="alert">${esc(aiState.failed.message)}</div>${aiState.failed.limit ? "" : `<button class="btn ghost ai-retry" type="button" data-action="ai-retry-send">Retry</button>`}</div></div>`;
    return html;
  }

  function aiFootHTML() {
    const left = aiState.remaining != null ? `<span class="${aiState.remaining <= 5 ? "low" : ""}">${aiState.remaining} message${aiState.remaining === 1 ? "" : "s"} left this month</span> \u00b7 ` : "";
    return `${left}Advice is a guide, not a substitute for a vet.`;
  }

  function aiView() {
    if (aiState.farmId !== state.farmId) aiReset();
    if (aiState.status === "idle") setTimeout(loadAI, 0);
    return `<section class="ai${aiState.listOpen ? " list-open" : ""}">
      <aside class="ai-side" aria-label="Conversations">${aiSideHTML()}</aside>
      <div class="ai-main">
        <div class="ai-head">
          <button class="icon-btn ai-list-btn" type="button" data-action="ai-list" aria-label="Show conversations">${icon("history", 18)}</button>
          <div><h1>AI Farm Adviser</h1><p>${farm() ? esc(farm().name) : "Your farm"}</p></div>
        </div>
        <div class="ai-thread" id="ai-thread" aria-live="polite">${aiThreadHTML()}</div>
        <form class="ai-composer" id="ai-form" novalidate>
          <textarea id="ai-input" rows="1" maxlength="2000" placeholder="Ask about your flocks, feed, costs or sales\u2026" aria-label="Your message">${esc(aiState.draft)}</textarea>
          <button class="btn" id="ai-send" type="submit" aria-label="Send" ${aiState.sending ? "disabled" : ""}>${icon("send", 16)}</button>
        </form>
        <p class="ai-foot" id="ai-foot">${aiFootHTML()}</p>
      </div>
    </section>`;
  }

  function aiScroll() { const t = $("#ai-thread"); if (t) t.scrollTop = t.scrollHeight; }

  function paintAI(scroll) {
    const t = $("#ai-thread"); if (!t) return;
    t.innerHTML = aiThreadHTML();
    const side = $(".ai-side"); if (side) side.innerHTML = aiSideHTML();
    const foot = $("#ai-foot"); if (foot) foot.innerHTML = aiFootHTML();
    const send = $("#ai-send"); if (send) send.disabled = aiState.sending;
    const root = $(".ai"); if (root) root.classList.toggle("list-open", aiState.listOpen);
    if (scroll !== false) aiScroll();
  }

  /* ---------- sending ---------- */
  async function aiDemoReply(text) {
    await delay(900);
    aiState.demoCount += 1;
    return {
      id: 9000 + aiState.demoCount, conversation: aiState.activeId != null ? aiState.activeId : "demo-" + Date.now(), role: "ASSISTANT",
      content: "This is a sample answer, because the app is in demo mode.\n\n**What I would check first:**\n- Egg production over the last 30 days\n- Feed used per bird\n- Mortality in each flock\n\nConnect to the backend to get answers from your real records.",
      sources_used: ["Poultry Production Guide 2026", "Feed Optimization Manual"], is_safe: true, feedback: null, created_at: new Date().toISOString(), messages_remaining: Math.max(0, 50 - aiState.demoCount),
    };
  }

  async function aiSend(text) {
    text = String(text || "").trim();
    if (!text || aiState.sending) return;
    if (!state.farmId) { toast("Choose a farm first, then try again."); return; }
    const farmId = state.farmId;
    aiState.sending = true; aiState.pending = { text }; aiState.failed = null; aiState.pendingConv = aiState.activeId; aiState.limitMsg = "";
    aiState.draft = "";
    const input = $("#ai-input"); if (input) { input.value = ""; aiAutosize(input); }
    paintAI();
    try {
      const r = DEV ? await aiDemoReply(text) : await AgroAPI.aiChat({ farm_id: farmId, message: text, conversation_id: aiState.activeId });
      if (farmId !== state.farmId) return; // the farm was switched while waiting
      const convId = r.conversation != null ? r.conversation : aiState.activeId;
      let conv = aiState.convs.find((c) => String(c.id) === String(convId));
      if (!conv) { conv = { id: convId, title: text.length > 60 ? text.slice(0, 57) + "\u2026" : text, updated: "", messages: [] }; aiState.convs.unshift(conv); }
      conv.messages.push({ id: null, role: "user", content: text, sources: [], safe: true, feedback: null, at: new Date().toISOString() });
      conv.messages.push(aiNormMsg(r));
      conv.updated = r.created_at || new Date().toISOString();
      aiState.activeId = convId; aiState.pending = null; aiState.sending = false;
      if (r.messages_remaining != null && Number.isFinite(Number(r.messages_remaining))) aiState.remaining = Number(r.messages_remaining);
      aiSort();
      paintAI();
      if (!DEV) loadAI(true); // quietly pick up the real ids of the saved messages
    } catch (err) {
      if (farmId !== state.farmId) return;
      const limit = !!(err && err.status === 429);
      aiState.pending = null; aiState.sending = false;
      aiState.failed = { text, limit, message: (err && err.message) || "We could not get an answer. Please try again." };
      if (limit) aiState.limitMsg = aiState.failed.message;
      paintAI();
    }
  }

  async function aiFeedback(id, value) {
    const m = aiMsgs().find((x) => String(x.id) === String(id));
    if (!m || m.feedback === value) return;
    const prev = m.feedback;
    m.feedback = value; paintAI(false);
    try {
      if (!DEV) await AgroAPI.aiFeedback(id, value);
      toast("Thanks for the feedback.");
    } catch (err) {
      m.feedback = prev; paintAI(false);
      toast((err && err.message) || "We could not save your feedback.");
    }
  }

  function aiAutosize(el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 160) + "px"; }

  /* ---------- events (kept in this file) ---------- */
  document.addEventListener("click", (e) => {
    const act = e.target.closest("[data-action^='ai-']"); if (!act) return;
    switch (act.dataset.action) {
      case "ai-new": { aiState.activeId = null; aiState.listOpen = false; paintAI(false); const i = $("#ai-input"); if (i) i.focus(); break; }
      case "ai-open": aiState.activeId = act.dataset.id; aiState.listOpen = false; paintAI(); break;
      case "ai-list": aiState.listOpen = !aiState.listOpen; paintAI(false); break;
      case "ai-prompt": aiSend(act.dataset.text); break;
      case "ai-feedback": aiFeedback(act.dataset.id, act.dataset.value); break;
      case "ai-retry": aiState.status = "idle"; loadAI(); break;
      case "ai-retry-send": { const f = aiState.failed; if (f) { aiState.failed = null; aiSend(f.text); } break; }
    }
  });
  document.addEventListener("submit", (e) => {
    if (e.target && e.target.id === "ai-form") { e.preventDefault(); const i = $("#ai-input"); aiSend(i ? i.value : ""); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.target && e.target.id === "ai-input" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); aiSend(e.target.value); }
  });
  document.addEventListener("input", (e) => {
    if (e.target && e.target.id === "ai-input") { aiState.draft = e.target.value; aiAutosize(e.target); }
  });