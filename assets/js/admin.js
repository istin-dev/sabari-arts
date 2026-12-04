/* ============ SABARI ARTS — admin panel logic ============ */
(function () {
  "use strict";
  const CFG = window.SABARI_CONFIG || {};
  const DEF = window.SABARI_DEFAULTS;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const IDLE_LIMIT = 30 * 60 * 1000; // auto sign-out after 30 min idle
  const MAX_FAILS = 5, LOCK_MS = 5 * 60 * 1000;
  const BUCKET = "works";

  /* ---------- helpers ---------- */
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "value") n.value = v;
      else if (k === "checked") n.checked = !!v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((c) => c != null && c !== false && n.append(c));
    return n;
  }
  function toast(msg, err) {
    const t = el("div", { class: "toast" + (err ? " err" : ""), text: msg });
    $("#toasts").append(t); setTimeout(() => t.remove(), err ? 6000 : 3000);
  }
  async function q(promise, okMsg) {
    const { data, error } = await promise;
    if (error) { toast(friendly(error), true); throw error; }
    if (okMsg) toast(okMsg);
    return data;
  }
  function friendly(e) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/JWT|expired|not authenticated/i.test(m)) return "Session expired — please sign in again.";
    if (/row-level security|permission denied/i.test(m)) return "Permission denied. Is this account an admin?";
    return m;
  }
  const fmtDate = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
  const digits = (s) => String(s || "").replace(/[^0-9]/g, "");
  const slugify = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const titleFromFile = (n) => n.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Untitled";
  const isHttps = (u) => !u || /^https:\/\/[^\s<>"']+$/i.test(u);

  /* ---------- boot ---------- */
  if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY || !window.supabase) { $("#setupView").hidden = false; return; }
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  const S = { user: null, works: [], categories: [], enquiries: [], services: [], testimonials: [], settings: {}, tab: "dashboard" };

  async function isAdmin() { const { data, error } = await sb.rpc("is_admin"); return !error && data === true; }

  function showLogin(msg) {
    $("#appView").hidden = true; $("#loginView").hidden = false;
    $("#loginMsg").textContent = msg || "";
    $("#l-pass").value = "";
    stopIdle();
  }

  async function enterApp(user) {
    S.user = user;
    $("#loginView").hidden = true; $("#appView").hidden = false;
    $("#who").textContent = user.email;
    startIdle();
    await loadAll();
    setTab(location.hash.slice(1) || "dashboard");
    if (!pollTimer) pollTimer = setInterval(() => { if (!$("#appView").hidden) refreshNewCount(); }, 60000);
  }
  let pollTimer = null;

  /* ---------- login + lockout ---------- */
  function lockInfo() { try { return JSON.parse(localStorage.getItem("sa_lock") || "{}"); } catch (_) { return {}; } }
  function setLock(o) { try { localStorage.setItem("sa_lock", JSON.stringify(o)); } catch (_) {} }

  $("#togglePass").addEventListener("click", () => { const p = $("#l-pass"); p.type = p.type === "password" ? "text" : "password"; });
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#loginMsg"), btn = $("#loginBtn");
    const L = lockInfo();
    if (L.until && Date.now() < L.until) { msg.textContent = `Too many attempts. Try again in ${Math.ceil((L.until - Date.now()) / 60000)} min.`; return; }
    btn.disabled = true; btn.textContent = "Signing in…"; msg.textContent = "";
    const email = $("#l-email").value.trim(), password = $("#l-pass").value;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      const fails = (L.fails || 0) + 1;
      setLock(fails >= MAX_FAILS ? { fails: 0, until: Date.now() + LOCK_MS } : { fails });
      msg.textContent = fails >= MAX_FAILS ? "Too many attempts. Locked for 5 minutes." : "Invalid email or password.";
      btn.disabled = false; btn.textContent = "Sign in"; return;
    }
    if (!(await isAdmin())) {
      await sb.auth.signOut();
      msg.textContent = "This account does not have admin access.";
      btn.disabled = false; btn.textContent = "Sign in"; return;
    }
    setLock({});
    btn.disabled = false; btn.textContent = "Sign in";
    enterApp(data.user);
  });

  async function logout(scope) { await sb.auth.signOut(scope ? { scope } : undefined); sessionStorage.clear(); location.hash = ""; showLogin("Signed out."); }
  $("#logoutBtn").addEventListener("click", () => logout());
  $("#logoutAll").addEventListener("click", () => { if (confirm("Sign out from every device (phones, other browsers)?")) logout("global"); });
  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT" && !$("#appView").hidden) showLogin("Session ended. Please sign in again."); });

  /* ---------- idle auto-logout ---------- */
  let idleTimer = null;
  const bump = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => { logout(); $("#loginMsg").textContent = "Signed out after 30 minutes of inactivity."; }, IDLE_LIMIT); };
  function startIdle() { ["click", "keydown", "mousemove", "touchstart", "scroll"].forEach((e) => addEventListener(e, bump, { passive: true })); bump(); }
  function stopIdle() { clearTimeout(idleTimer); }

  /* ---------- navigation ---------- */
  const TITLES = { dashboard: "Dashboard", works: "Works / Gallery", enquiries: "Enquiries", services: "Services", testimonials: "Testimonials", categories: "Categories", settings: "Site Settings", account: "Account & Security" };
  function setTab(name, action) {
    if (!TITLES[name]) name = "dashboard";
    S.tab = name;
    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== name));
    $$("#sideNav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    $("#pageTitle").textContent = TITLES[name];
    history.replaceState(null, "", "#" + name);
    closeSide();
    render(name);
    if (action === "upload") $("#fileInput").click();
    if (action === "announce") setTimeout(() => { const f = $("#s-announcement"); f && (f.focus(), f.scrollIntoView({ block: "center" })); }, 50);
    if (action === "new") openListModal("testimonials");
    scrollTo(0, 0);
  }
  $("#sideNav").addEventListener("click", (e) => { const b = e.target.closest("button[data-tab]"); if (b) setTab(b.dataset.tab); });
  document.addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) setTab(g.dataset.goto, g.dataset.action); });
  const closeSide = () => { $("#side").classList.remove("open"); $("#scrim").classList.remove("open"); };
  $("#burger").addEventListener("click", () => { $("#side").classList.add("open"); $("#scrim").classList.add("open"); });
  $("#scrim").addEventListener("click", closeSide);

  /* ---------- data ---------- */
  async function loadAll() {
    const [w, c, e, s, t, st] = await Promise.all([
      sb.from("works").select("*").order("sort_order").order("created_at", { ascending: false }),
      sb.from("categories").select("*").order("sort_order"),
      sb.from("enquiries").select("*").order("created_at", { ascending: false }).limit(1000),
      sb.from("services").select("*").order("sort_order"),
      sb.from("testimonials").select("*").order("sort_order"),
      sb.from("site_settings").select("data").eq("id", 1).maybeSingle(),
    ]);
    const err = [w, c, e, s, t, st].find((r) => r.error);
    if (err) toast(friendly(err.error), true);
    S.works = w.data || []; S.categories = c.data || []; S.enquiries = e.data || [];
    S.services = s.data || []; S.testimonials = t.data || []; S.settings = (st.data && st.data.data) || {};
    updateNewBadge();
  }
  function updateNewBadge() {
    const n = S.enquiries.filter((x) => x.status === "new").length;
    $("#newCount").hidden = !n; $("#newCount").textContent = n;
  }
  async function refreshNewCount() {
    const { data } = await sb.from("enquiries").select("*").order("created_at", { ascending: false }).limit(1000);
    if (!data) return;
    const before = S.enquiries.length;
    S.enquiries = data; updateNewBadge();
    if (data.length > before) { toast("📩 New enquiry received!"); if (S.tab === "enquiries" || S.tab === "dashboard") render(S.tab); }
  }

  function render(tab) {
    ({ dashboard: renderDashboard, works: renderWorks, enquiries: renderEnquiries, services: () => renderList("services"), testimonials: () => renderList("testimonials"), categories: () => renderList("categories"), settings: renderSettings, account: renderAccount })[tab]();
  }

  /* ================= DASHBOARD ================= */
  function renderDashboard() {
    const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
    const k = [
      ["Total works", S.works.length], ["Published", S.works.filter((w) => w.published).length],
      ["New enquiries", S.enquiries.filter((x) => x.status === "new").length], ["Enquiries this month", S.enquiries.filter((x) => new Date(x.created_at) >= month).length],
      ["Completed orders", S.enquiries.filter((x) => x.status === "done").length], ["Services", S.services.length], ["Testimonials", S.testimonials.length],
    ];
    $("#kpis").replaceChildren(...k.map(([l, v]) => el("div", { class: "kpi" }, el("small", { text: l }), el("b", { text: String(v) }))));
    const d = $("#dashEnq"); d.replaceChildren();
    const recent = S.enquiries.slice(0, 6);
    if (!recent.length) d.append(el("p", { class: "empty", text: "No enquiries yet." }));
    recent.forEach((x) => d.append(el("div", { class: "mini" }, el("span", {}, el("b", { text: x.name }), el("br"), el("small", { class: "muted", text: (x.service || "General") + " · " + fmtDate(x.created_at) })), el("span", { class: "status " + x.status, text: x.status }))));
    const h = $("#setupHint"); h.replaceChildren();
    if (!S.works.length) h.append(el("div", { class: "hint" }, "Your gallery is empty — the website is showing the starter designs. ", el("button", { class: "link", text: "Import them into the admin panel", onclick: () => setTab("works") }), " so you can edit or remove them."));
  }

  /* ================= WORKS ================= */
  function catOptions(sel, withAll) {
    sel.replaceChildren(...(withAll ? [el("option", { value: "", text: "All categories" })] : []), ...S.categories.map((c) => el("option", { value: c.slug, text: c.name })));
  }
  function renderWorks() {
    const uc = $("#uploadCat"), prev = uc.value; catOptions(uc); if (prev) uc.value = prev;
    const wf = $("#workFilter"), pf = wf.value; catOptions(wf, true); wf.value = pf;
    $("#importStarter").hidden = S.works.length > 0;
    drawWorks();
  }
  function visibleWorks() {
    const qs = $("#workSearch").value.toLowerCase(), cat = $("#workFilter").value, vis = $("#workVis").value;
    return S.works.filter((w) => (!qs || w.title.toLowerCase().includes(qs)) && (!cat || w.category === cat) && (!vis || (vis === "pub" ? w.published : vis === "hid" ? !w.published : w.featured)));
  }
  function drawWorks() {
    const g = $("#worksGrid"); g.replaceChildren();
    const list = visibleWorks();
    const catName = Object.fromEntries(S.categories.map((c) => [c.slug, c.name]));
    $("#workCount").textContent = `${list.length} of ${S.works.length}`;
    if (!list.length) g.append(el("p", { class: "empty", text: S.works.length ? "No works match your filters." : "No works yet — upload your first designs above." }));
    list.forEach((w, i) => {
      g.append(el("article", { class: "wcard" + (w.published ? "" : " hidden-item") },
        el("div", { class: "wthumb", title: "Edit", onclick: () => editWork(w) },
          el("img", { src: w.image_url, alt: w.title, loading: "lazy" }),
          el("div", { class: "wtags" }, w.featured ? el("span", { class: "tag gold", text: "★ Featured" }) : null, !w.published ? el("span", { class: "tag off", text: "Hidden" }) : null)),
        el("div", { class: "wbody" }, el("b", { text: w.title }), el("small", { text: catName[w.category] || w.category })),
        el("div", { class: "wactions" },
          el("button", { title: "Move earlier", "aria-label": "Move earlier", text: "◀", disabled: i === 0, onclick: () => moveItem("works", w, list, -1) }),
          el("button", { title: "Move later", "aria-label": "Move later", text: "▶", disabled: i === list.length - 1, onclick: () => moveItem("works", w, list, 1) }),
          el("button", { title: w.featured ? "Unfeature" : "Feature on homepage", text: w.featured ? "★" : "☆", onclick: () => patchWork(w, { featured: !w.featured }) }),
          el("button", { title: w.published ? "Hide from website" : "Show on website", text: w.published ? "👁" : "🚫", onclick: () => patchWork(w, { published: !w.published }) }),
          el("button", { title: "Edit", text: "✏️", onclick: () => editWork(w) }),
          el("button", { class: "del", title: "Delete", text: "🗑", onclick: () => deleteWork(w) }))));
    });
  }
  ["#workSearch", "#workFilter", "#workVis"].forEach((s) => $(s).addEventListener("input", drawWorks));

  async function patchWork(w, patch) {
    await q(sb.from("works").update(patch).eq("id", w.id), "Saved");
    Object.assign(w, patch); drawWorks();
  }

  async function moveItem(table, item, visible, dir) {
    const all = table === "works" ? S.works : S[table];
    const idx = visible.indexOf(item), nb = visible[idx + dir];
    if (!nb) return;
    const from = all.indexOf(item), to = all.indexOf(nb);
    all.splice(from, 1); all.splice(to, 0, item);
    const changed = [];
    all.forEach((x, i) => { if (x.sort_order !== i) { x.sort_order = i; changed.push(x); } });
    table === "works" ? drawWorks() : renderList(table);
    const res = await Promise.all(changed.map((x) => sb.from(table).update({ sort_order: x.sort_order }).eq("id", x.id)));
    const bad = res.find((r) => r.error);
    bad ? toast(friendly(bad.error), true) : toast("Order saved");
  }

  /* --- image compression (saves free storage + faster site) --- */
  async function compress(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(file.name + ": only JPG, PNG or WebP allowed");
    if (file.size > 25 * 1024 * 1024) throw new Error(file.name + ": file is larger than 25 MB");
    if (file.type === "image/webp" && file.size < 500 * 1024) return file;
    const bmp = await createImageBitmap(file);
    const MAX = 1800, s = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close && bmp.close();
    let blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.85));
    if (!blob || blob.type !== "image/webp") blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
    if (blob.size > 5 * 1024 * 1024) blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.7));
    return blob;
  }
  async function uploadImage(blob) {
    const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
    const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;
    await q(sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false }));
    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
    return { image_path: path, image_url: data.publicUrl };
  }
  function progress(done, total, label) {
    const p = $("#uploadProgress"); p.hidden = total === 0 || done >= total && !label;
    p.firstElementChild.style.width = (total ? (done / total) * 100 : 0) + "%";
    p.lastElementChild.textContent = label || `${done} / ${total}`;
  }
  async function handleFiles(files) {
    files = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    const cat = $("#uploadCat").value || "other", featured = $("#uploadFeatured").checked;
    let minOrder = Math.min(0, ...S.works.map((w) => w.sort_order));
    let ok = 0;
    progress(0, files.length, `Uploading 0 / ${files.length}…`);
    for (let i = 0; i < files.length; i++) {
      try {
        const blob = await compress(files[i]);
        const img = await uploadImage(blob);
        const row = await q(sb.from("works").insert({ title: titleFromFile(files[i].name), category: cat, featured, published: true, sort_order: --minOrder, ...img }).select().single());
        S.works.unshift(row); ok++;
      } catch (e) { toast(e.message || String(e), true); }
      progress(i + 1, files.length, `Uploading ${i + 1} / ${files.length}…`);
    }
    progress(1, 1, `✓ ${ok} uploaded`); setTimeout(() => ($("#uploadProgress").hidden = true), 2500);
    $("#fileInput").value = "";
    if (ok) toast(`${ok} design(s) uploaded. Click a card to edit its title.`);
    renderWorks();
  }
  $("#pickFiles").addEventListener("click", () => $("#fileInput").click());
  $("#fileInput").addEventListener("change", (e) => handleFiles(e.target.files));
  const dz = $("#dropZone");
  ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("drag"); }));
  dz.addEventListener("drop", (e) => handleFiles(e.dataTransfer.files));

  $("#importStarter").addEventListener("click", async () => {
    if (!confirm("Upload the 15 starter designs into your gallery? You can edit or delete them afterwards.")) return;
    const btn = $("#importStarter"); btn.disabled = true;
    let ok = 0;
    for (let i = 0; i < DEF.works.length; i++) {
      const w = DEF.works[i];
      try {
        const res = await fetch("../" + w.image_url); if (!res.ok) throw new Error("Missing " + w.image_url);
        const img = await uploadImage(await res.blob());
        const row = await q(sb.from("works").insert({ title: w.title, category: w.category, featured: !!w.featured, published: true, sort_order: i, ...img }).select().single());
        S.works.push(row); ok++;
      } catch (e) { toast(e.message || String(e), true); }
      progress(i + 1, DEF.works.length, `Importing ${i + 1} / ${DEF.works.length}…`);
    }
    btn.disabled = false; setTimeout(() => ($("#uploadProgress").hidden = true), 1500);
    toast(`${ok} starter designs imported`); renderWorks();
  });

  function editWork(w) {
    const file = el("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });
    const preview = el("img", { class: "preview", src: w.image_url, alt: "" });
    file.addEventListener("change", () => { if (file.files[0]) preview.src = URL.createObjectURL(file.files[0]); });
    const f = {
      title: el("input", { value: w.title, maxlength: 120, required: true }),
      description: el("textarea", { maxlength: 600, value: w.description || "" }),
      category: el("select"),
      featured: el("input", { type: "checkbox", checked: w.featured }),
      published: el("input", { type: "checkbox", checked: w.published }),
    };
    catOptions(f.category); f.category.value = w.category;
    openModal("Edit work", [
      preview,
      field("Title *", f.title), field("Description (optional)", f.description), field("Category", f.category),
      el("label", { class: "chk field" }, f.featured, "Featured (shown in homepage hero)"),
      el("label", { class: "chk field" }, f.published, "Published (visible on website)"),
      field("Replace image (optional)", file),
    ], async () => {
      const patch = { title: f.title.value.trim(), description: f.description.value.trim() || null, category: f.category.value, featured: f.featured.checked, published: f.published.checked };
      if (!patch.title) { toast("Title is required", true); return false; }
      let oldPath = null;
      if (file.files[0]) { Object.assign(patch, await uploadImage(await compress(file.files[0]))); oldPath = w.image_path; }
      await q(sb.from("works").update(patch).eq("id", w.id), "Work updated");
      if (oldPath) await sb.storage.from(BUCKET).remove([oldPath]);
      Object.assign(w, patch); drawWorks();
    });
  }
  async function deleteWork(w) {
    if (!confirm(`Delete "${w.title}" permanently?`)) return;
    await q(sb.from("works").delete().eq("id", w.id));
    if (w.image_path) await sb.storage.from(BUCKET).remove([w.image_path]);
    S.works = S.works.filter((x) => x !== w); toast("Deleted"); renderWorks();
  }

  /* ================= ENQUIRIES ================= */
  const STATUSES = ["new", "contacted", "in-progress", "done", "spam"];
  function filteredEnq() {
    const qs = $("#enqSearch").value.toLowerCase(), st = $("#enqFilter").value;
    return S.enquiries.filter((x) => (!st || x.status === st) && (!qs || [x.name, x.phone, x.message, x.service, x.notes].join(" ").toLowerCase().includes(qs)));
  }
  function renderEnquiries() {
    const box = $("#enqList"); box.replaceChildren();
    const list = filteredEnq();
    if (!list.length) box.append(el("p", { class: "empty", text: S.enquiries.length ? "No enquiries match." : "No enquiries yet. They will appear here when customers use the website form." }));
    list.forEach((x) => {
      const status = el("select", { "aria-label": "Status", onchange: async (e) => { await q(sb.from("enquiries").update({ status: e.target.value }).eq("id", x.id), "Status updated"); x.status = e.target.value; updateNewBadge(); renderEnquiries(); } },
        ...STATUSES.map((s) => el("option", { value: s, text: s, selected: x.status === s })));
      const notes = el("textarea", { placeholder: "Private notes (price quoted, size, delivery…)", maxlength: 1000, value: x.notes || "", onchange: async (e) => { await q(sb.from("enquiries").update({ notes: e.target.value || null }).eq("id", x.id), "Notes saved"); x.notes = e.target.value; } });
      const phone10 = digits(x.phone).slice(-10);
      const wa = "https://wa.me/91" + phone10 + "?text=" + encodeURIComponent(`Hi ${x.name}, this is ${S.settings.business_name || "Sabari Arts"}. Thank you for your enquiry${x.service ? " about " + x.service : ""}!`);
      box.append(el("article", { class: "enq st-" + x.status },
        el("div", {}, el("h4", { text: x.name }),
          el("div", { class: "meta" }, el("span", { text: "📞 " + x.phone }), x.service ? el("span", { text: "🎨 " + x.service }) : null, x.event_date ? el("span", { text: "📅 " + x.event_date }) : null, el("span", { text: "🕒 " + fmtDate(x.created_at) }), el("span", { class: "status " + x.status, text: x.status }))),
        el("div", { class: "acts" }, status,
          el("a", { class: "icon-btn", href: "tel:+91" + phone10, title: "Call", text: "📞" }),
          el("a", { class: "icon-btn", href: wa, target: "_blank", rel: "noopener noreferrer", title: "WhatsApp", text: "💬" }),
          el("button", { class: "icon-btn del", title: "Delete", text: "🗑", onclick: async () => { if (!confirm("Delete this enquiry?")) return; await q(sb.from("enquiries").delete().eq("id", x.id), "Deleted"); S.enquiries = S.enquiries.filter((y) => y !== x); updateNewBadge(); renderEnquiries(); } })),
        x.message ? el("p", { class: "msg", text: x.message }) : null,
        el("div", { class: "notes" }, notes)));
    });
  }
  ["#enqSearch", "#enqFilter"].forEach((s) => $(s).addEventListener("input", renderEnquiries));
  $("#exportCsv").addEventListener("click", () => {
    const cols = ["created_at", "name", "phone", "service", "event_date", "status", "message", "notes"];
    const cell = (v) => { let s = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }; // blocks CSV formula injection
    const csv = [cols.join(","), ...filteredEnq().map((x) => cols.map((c) => cell(x[c])).join(","))].join("\r\n");
    const a = el("a", { href: URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })), download: `enquiries-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); a.remove();
  });

  /* ================= GENERIC LISTS ================= */
  const LISTS = {
    services: {
      label: "service",
      fields: [
        { k: "icon", label: "Icon (an emoji, e.g. 🎉)", max: 8 },
        { k: "title", label: "Title *", max: 80, req: true },
        { k: "description", label: "Description", type: "textarea", max: 400 },
        { k: "price_from", label: "Starting price (optional, e.g. ₹299)", max: 40 },
        { k: "published", label: "Show on website", type: "check", def: true },
      ],
      row: (x) => ({ ico: x.icon || "✦", title: x.title, sub: [x.price_from && "From " + x.price_from, x.description].filter(Boolean).join(" · "), hidden: !x.published }),
    },
    testimonials: {
      label: "testimonial",
      fields: [
        { k: "name", label: "Customer name *", max: 80, req: true },
        { k: "message", label: "Review *", type: "textarea", max: 500, req: true },
        { k: "rating", label: "Rating", type: "select", opts: [5, 4, 3, 2, 1], def: 5 },
        { k: "published", label: "Show on website", type: "check", def: true },
      ],
      row: (x) => ({ ico: x.rating + "★", title: x.name, sub: x.message, hidden: !x.published }),
    },
    categories: {
      label: "category",
      fields: [
        { k: "name", label: "Name *", max: 60, req: true },
        { k: "slug", label: "Short code (auto from name; lowercase letters, numbers, dashes)", max: 40, lockOnEdit: true },
      ],
      row: (x) => ({ ico: "🏷️", title: x.name, sub: `code: ${x.slug} · ${S.works.filter((w) => w.category === x.slug).length} works` }),
    },
  };
  function field(label, input) { return el("div", { class: "field" }, el("label", { text: label }), input); }

  function renderList(table) {
    const cfg = LISTS[table], box = $("#list-" + table), items = S[table];
    box.replaceChildren();
    if (!items.length) box.append(el("p", { class: "empty", text: `No ${cfg.label}s yet.` }));
    items.forEach((x, i) => {
      const r = cfg.row(x);
      box.append(el("div", { class: "row" },
        el("div", { class: "ico", text: r.ico }),
        el("div", { class: "txt" }, el("b", { text: r.title + (r.hidden ? "  (hidden)" : "") }), r.sub ? el("p", { text: r.sub }) : null),
        el("div", { class: "btns" },
          el("button", { class: "icon-btn", title: "Move up", text: "▲", disabled: i === 0, onclick: () => moveItem(table, x, items.slice(), -1) }),
          el("button", { class: "icon-btn", title: "Move down", text: "▼", disabled: i === items.length - 1, onclick: () => moveItem(table, x, items.slice(), 1) }),
          el("button", { class: "icon-btn", title: "Edit", text: "✏️", onclick: () => openListModal(table, x) }),
          el("button", { class: "icon-btn del", title: "Delete", text: "🗑", onclick: () => deleteListItem(table, x) }))));
    });
  }
  $$("[data-new]").forEach((b) => b.addEventListener("click", () => openListModal(b.dataset.new)));

  function openListModal(table, item) {
    const cfg = LISTS[table], inputs = {};
    const nodes = cfg.fields.map((f) => {
      const v = item ? item[f.k] : f.def;
      let inp;
      if (f.type === "textarea") inp = el("textarea", { maxlength: f.max, value: v || "" });
      else if (f.type === "select") { inp = el("select", {}, ...f.opts.map((o) => el("option", { value: o, text: "★".repeat(o) + " (" + o + ")" }))); inp.value = v; }
      else if (f.type === "check") { inp = el("input", { type: "checkbox", checked: v !== false }); inputs[f.k] = inp; return el("label", { class: "chk field" }, inp, f.label); }
      else inp = el("input", { maxlength: f.max, value: v || "", disabled: item && f.lockOnEdit });
      inputs[f.k] = inp;
      return field(f.label, inp);
    });
    openModal((item ? "Edit " : "Add ") + cfg.label, nodes, async () => {
      const row = {};
      for (const f of cfg.fields) {
        if (item && f.lockOnEdit) continue;
        const inp = inputs[f.k];
        let v = f.type === "check" ? inp.checked : f.type === "select" ? +inp.value : inp.value.trim();
        if (f.req && !v) { toast(f.label.replace(" *", "") + " is required", true); return false; }
        row[f.k] = v === "" ? null : v;
      }
      if (table === "categories" && !item) {
        row.slug = slugify(row.slug || row.name);
        if (!row.slug) { toast("Please enter a valid name", true); return false; }
        if (S.categories.some((c) => c.slug === row.slug)) { toast("That category already exists", true); return false; }
      }
      if (item) {
        await q(sb.from(table).update(row).eq("id", item.id), "Saved");
        Object.assign(item, row);
      } else {
        row.sort_order = S[table].length;
        S[table].push(await q(sb.from(table).insert(row).select().single(), "Added"));
      }
      renderList(table);
    });
  }
  async function deleteListItem(table, x) {
    if (table === "categories") {
      const n = S.works.filter((w) => w.category === x.slug).length;
      if (n) { toast(`Can't delete — ${n} works use this category. Move them first.`, true); return; }
    }
    if (!confirm("Delete this " + LISTS[table].label + "?")) return;
    await q(sb.from(table).delete().eq("id", x.id), "Deleted");
    S[table] = S[table].filter((y) => y !== x); renderList(table);
  }

  /* ================= SETTINGS ================= */
  const SETTINGS = [
    ["Business details", [
      ["business_name", "Business name"], ["tagline", "Tagline"],
      ["phone", "Phone number"], ["whatsapp", "WhatsApp number (with country code, digits only — e.g. 919360994759)"],
      ["email", "Email (optional)"], ["hours", "Working hours"],
      ["address", "Address", "textarea", "full"], ["map_url", "Google Maps link (optional, https://…)", "url", "full"],
    ]],
    ["Homepage", [
      ["announcement", "Announcement bar (leave empty to hide) — e.g. Diwali offer: 20% off flex banners!", "text", "full"],
      ["hero_title", "Main heading", "text", "full"], ["hero_subtitle", "Sub heading", "textarea", "full"],
      ["stat_designs", "Stat: designs"], ["stat_customers", "Stat: customers"], ["stat_years", "Stat: years"],
    ]],
    ["About section", [["about_title", "About heading", "text", "full"], ["about_text", "About text", "textarea", "full"]]],
    ["Social links (https://…)", [["instagram", "Instagram URL", "url"], ["facebook", "Facebook URL", "url"], ["youtube", "YouTube URL", "url"]]],
    ["Appearance", [["accent", "Accent colour", "color"], ["show_testimonials", "Show testimonials section", "check"]]],
  ];
  function renderSettings() {
    const form = $("#settingsForm"); form.replaceChildren();
    const D = DEF.settings, cur = S.settings;
    SETTINGS.forEach(([legend, fields]) => {
      const grid = el("div", { class: "fgrid" });
      fields.forEach(([k, label, type, full]) => {
        const v = cur[k] != null ? cur[k] : D[k];
        let inp;
        if (type === "textarea") inp = el("textarea", { id: "s-" + k, name: k, maxlength: 1500, value: v || "" });
        else if (type === "check") { inp = el("input", { type: "checkbox", id: "s-" + k, name: k, checked: v !== false }); grid.append(el("label", { class: "chk field full" }, inp, label)); return; }
        else inp = el("input", { id: "s-" + k, name: k, type: type === "color" ? "color" : type === "url" ? "url" : "text", maxlength: 300, value: v || (type === "color" ? "#d4a537" : ""), placeholder: D[k] || "" });
        grid.append(el("div", { class: "field" + (full ? " full" : "") }, el("label", { for: "s-" + k, text: label }), inp));
      });
      form.append(el("fieldset", {}, el("legend", { text: legend }), grid));
    });
    form.append(el("div", { class: "save-bar" }, el("a", { class: "btn btn-ghost btn-sm", href: "../", target: "_blank", rel: "noopener", text: "Preview site ↗" }), el("button", { class: "btn btn-gold btn-sm", type: "submit", text: "Save settings" })));
  }
  $("#settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = {};
    SETTINGS.forEach(([, fields]) => fields.forEach(([k, , type]) => {
      const inp = $("#s-" + k);
      data[k] = type === "check" ? inp.checked : inp.value.trim();
    }));
    for (const k of ["map_url", "instagram", "facebook", "youtube"]) if (!isHttps(data[k])) { toast(`"${k}" must start with https://`, true); $("#s-" + k).focus(); return; }
    data.whatsapp = digits(data.whatsapp); data.phone = data.phone.replace(/[^0-9+ ]/g, "");
    if (data.email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(data.email)) { toast("Invalid email", true); return; }
    if (!/^#[0-9a-f]{6}$/i.test(data.accent)) data.accent = "#d4a537";
    await q(sb.from("site_settings").update({ data, updated_at: new Date().toISOString() }).eq("id", 1), "Settings saved — refresh the website to see changes");
    S.settings = data;
  });

  /* ================= ACCOUNT ================= */
  function scorePass(p) { let s = 0; if (p.length >= 10) s++; if (p.length >= 14) s++; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++; return s; }
  $("#p-new").addEventListener("input", (e) => { const s = scorePass(e.target.value), m = $("#passMeter").firstElementChild; m.style.width = s * 20 + "%"; m.style.background = s < 3 ? "#e46464" : s < 4 ? "#e9b44c" : "#5cc98a"; });
  $("#passForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("#p-new").value, b = $("#p-new2").value;
    if (a !== b) { toast("Passwords do not match", true); return; }
    if (a.length < 10 || scorePass(a) < 3) { toast("Password too weak — use 10+ chars with letters, numbers & symbols", true); return; }
    await q(sb.auth.updateUser({ password: a }), "Password updated");
    e.target.reset(); $("#passMeter").firstElementChild.style.width = "0";
  });
  function renderAccount() {
    const u = S.user || {};
    $("#secList").replaceChildren(
      el("li", {}, "👤", el("span", { text: "Signed in as " + (u.email || "") })),
      el("li", {}, "🕒", el("span", { text: "Last sign-in: " + fmtDate(u.last_sign_in_at) })),
      el("li", {}, "⏱️", el("span", { text: "Auto sign-out after 30 minutes of inactivity" })),
      el("li", {}, "🔒", el("span", { text: "Session ends when this browser tab/window is closed" })),
      el("li", {}, "🛡️", el("span", { text: "Login locks for 5 minutes after 5 wrong passwords" })),
      el("li", {}, "🧱", el("span", { text: "Database rules allow changes only from admin accounts" })));
  }

  /* ---------- modal ---------- */
  let modalSave = null;
  function openModal(title, nodes, onSave) {
    $("#modalTitle").textContent = title;
    $("#modalBody").replaceChildren(...nodes);
    modalSave = onSave;
    $("#modal").showModal();
    const first = $("#modalBody").querySelector("input:not([type=checkbox]):not([disabled]),textarea,select"); first && first.focus();
  }
  const closeModal = () => $("#modal").close();
  $("#modalClose").addEventListener("click", closeModal);
  $("#modalCancel").addEventListener("click", closeModal);
  $("#modalForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#modalSave"); btn.disabled = true; btn.textContent = "Saving…";
    try { const r = modalSave && (await modalSave()); if (r !== false) closeModal(); }
    catch (err) { /* toast already shown */ }
    finally { btn.disabled = false; btn.textContent = "Save"; }
  });

  /* ---------- start ---------- */
  (async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (session && (await isAdmin())) enterApp(session.user);
    else { if (session) await sb.auth.signOut(); showLogin(); }
  })();
})();
