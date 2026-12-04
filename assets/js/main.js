/* ============ SABARI ARTS — public site logic ============ */
(function () {
  "use strict";
  const CFG = window.SABARI_CONFIG || {};
  const DEF = window.SABARI_DEFAULTS;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const PAGE = 12;

  let sb = null;
  if (CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase) {
    sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  const state = { settings: { ...DEF.settings }, categories: DEF.categories, works: DEF.works, services: DEF.services, testimonials: DEF.testimonials, filter: "all", shown: PAGE, list: [] };

  /* ---------- safe helpers (never inject HTML from data) ---------- */
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((c) => c != null && n.append(c));
    return n;
  }
  const safeUrl = (u) => (typeof u === "string" && (/^https:\/\//i.test(u) || /^assets\//.test(u)) ? u : "");
  const digits = (s) => String(s || "").replace(/[^0-9]/g, "");
  const waLink = (text) => {
    const n = digits(state.settings.whatsapp) || "91" + digits(state.settings.phone);
    return "https://wa.me/" + n + (text ? "?text=" + encodeURIComponent(text) : "");
  };

  /* ---------- load data ---------- */
  async function load() {
    if (!sb) return;
    try {
      const [s, c, w, sv, t] = await Promise.all([
        sb.from("site_settings").select("data").eq("id", 1).maybeSingle(),
        sb.from("categories").select("name,slug").order("sort_order"),
        sb.from("works").select("title,description,category,image_url,featured").eq("published", true).order("sort_order").order("created_at", { ascending: false }),
        sb.from("services").select("title,description,icon,price_from").eq("published", true).order("sort_order"),
        sb.from("testimonials").select("name,message,rating").eq("published", true).order("sort_order"),
      ]);
      if (s.data && s.data.data) state.settings = { ...DEF.settings, ...clean(s.data.data) };
      if (c.data && c.data.length) state.categories = c.data;
      if (w.data && w.data.length) state.works = w.data;
      if (sv.data && sv.data.length) state.services = sv.data;
      if (t.data) state.testimonials = t.data;
    } catch (e) {
      console.warn("Using default content:", e);
    }
  }
  function clean(obj) { // drop empty strings so defaults show through
    const o = {};
    for (const [k, v] of Object.entries(obj || {})) if (v !== "" && v != null) o[k] = v;
    return o;
  }

  /* ---------- render ---------- */
  function renderSettings() {
    const S = state.settings;
    $$("[data-bind]").forEach((n) => { const v = S[n.dataset.bind]; if (v != null && v !== "") n.textContent = v; });
    $$("[data-wa]").forEach((a) => (a.href = waLink(a.dataset.waText || "")));
    $$("[data-tel]").forEach((a) => (a.href = "tel:+91" + digits(S.phone).slice(-10)));
    const map = $("#mapLink");
    const mu = safeUrl(S.map_url);
    map.href = mu || "https://www.google.com/maps/search/" + encodeURIComponent(S.business_name + " " + S.address);
    if (/^#[0-9a-f]{6}$/i.test(S.accent || "")) document.documentElement.style.setProperty("--gold", S.accent);
    const ann = $("#announce");
    if (S.announcement) { ann.textContent = S.announcement; ann.hidden = false; }
    const soc = $("#socials"); soc.replaceChildren();
    [["instagram", "Instagram"], ["facebook", "Facebook"], ["youtube", "YouTube"]].forEach(([k, label]) => {
      const u = safeUrl(S[k]); if (u) soc.append(el("a", { href: u, target: "_blank", rel: "noopener nofollow", text: label }));
    });
    if (S.email) soc.append(el("a", { href: "mailto:" + S.email, text: S.email }));
    document.title = S.business_name + " — Flex Banners, Posters, Photo Frames & Invitations";
    $("#year").textContent = new Date().getFullYear();
  }

  function renderHero() {
    const pick = state.works.filter((w) => w.featured);
    const src = (pick.length >= 3 ? pick : state.works).slice(0, 3);
    const art = $("#heroArt"); art.replaceChildren();
    src.forEach((w, i) => art.append(el("div", { class: "card c" + (i + 1) }, el("img", { src: safeUrl(w.image_url), alt: "", loading: "eager", decoding: "async" }))));
    const words = ["Flex Banners", "Birthday Posters", "Wedding Designs", "Photo Frames", "Invitation Cards", "Cutouts & Standees", "Logo Design", "Collage Frames"];
    const t = $("#ticker"); t.replaceChildren();
    [...words, ...words].forEach((w) => t.append(el("span", { text: w })));
  }

  function renderFilters() {
    const f = $("#filters"); f.replaceChildren();
    const used = new Set(state.works.map((w) => w.category));
    const cats = [{ name: "All", slug: "all" }, ...state.categories.filter((c) => used.has(c.slug))];
    cats.forEach((c) => f.append(el("button", { class: "chip", role: "tab", "aria-selected": String(state.filter === c.slug), text: c.name, onclick: () => { state.filter = c.slug; state.shown = PAGE; renderFilters(); renderGallery(); } })));
  }

  function renderGallery() {
    const g = $("#gallery"); g.replaceChildren();
    const catName = Object.fromEntries(state.categories.map((c) => [c.slug, c.name]));
    state.list = state.works.filter((w) => state.filter === "all" || w.category === state.filter);
    if (!state.list.length) { g.append(el("p", { class: "empty", text: "No designs here yet." })); }
    state.list.slice(0, state.shown).forEach((w, i) => {
      g.append(el("button", { class: "tile", type: "button", "aria-label": "View " + w.title, onclick: () => openLb(i) },
        el("img", { src: safeUrl(w.image_url), alt: w.title, loading: "lazy", decoding: "async" }),
        catName[w.category] ? el("span", { class: "badge", text: catName[w.category] }) : null,
        el("span", { class: "cap", text: w.title })));
    });
    const more = $("#loadMore");
    more.hidden = state.list.length <= state.shown;
  }

  function renderServices() {
    const g = $("#servicesGrid"); g.replaceChildren();
    const sel = $("#f-service");
    state.services.forEach((s) => {
      g.append(el("article", { class: "svc reveal" },
        el("div", { class: "ico", text: s.icon || "✦" }),
        el("h3", { text: s.title }),
        el("p", { text: s.description || "" }),
        s.price_from ? el("p", { class: "price", text: "Starting from " + s.price_from }) : null,
        el("a", { href: waLink("Hi! I'm interested in " + s.title + "."), target: "_blank", rel: "noopener", text: "Enquire →" })));
      sel.append(el("option", { value: s.title, text: s.title }));
    });
    sel.append(el("option", { value: "Other", text: "Other" }));
  }

  function renderReviews() {
    if (!state.testimonials.length || state.settings.show_testimonials === false) return;
    $("#reviews").hidden = false;
    const g = $("#reviewsGrid");
    state.testimonials.forEach((t) => g.append(el("article", { class: "review reveal" },
      el("div", { class: "stars", text: "★".repeat(Math.max(1, Math.min(5, t.rating || 5))) }),
      el("p", { text: "“" + t.message + "”" }), el("b", { text: "— " + t.name }))));
  }

  /* ---------- lightbox ---------- */
  let lbIndex = 0, lastFocus = null;
  function openLb(i) { lastFocus = document.activeElement; lbIndex = i; showLb(); $("#lightbox").hidden = false; document.body.style.overflow = "hidden"; $("#lbClose").focus(); }
  function closeLb() { $("#lightbox").hidden = true; document.body.style.overflow = ""; lastFocus && lastFocus.focus(); }
  function showLb() {
    const w = state.list[lbIndex]; if (!w) return;
    $("#lbImg").src = safeUrl(w.image_url); $("#lbImg").alt = w.title;
    $("#lbTitle").textContent = w.title;
    $("#lbOrder").href = waLink("Hi! I'd like a design similar to \"" + w.title + "\".");
  }
  const step = (d) => { lbIndex = (lbIndex + d + state.list.length) % state.list.length; showLb(); };

  /* ---------- enquiry form ---------- */
  function initForm() {
    const form = $("#enquiryForm"), note = $("#formNote");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      if (fd.get("website")) return; // bot
      const data = {
        name: String(fd.get("name") || "").trim().slice(0, 80),
        phone: String(fd.get("phone") || "").trim().slice(0, 16),
        service: String(fd.get("service") || "").slice(0, 80) || null,
        event_date: fd.get("event_date") || null,
        message: String(fd.get("message") || "").trim().slice(0, 1000) || null,
      };
      let bad = false;
      [["#f-name", data.name.length >= 2], ["#f-phone", /^[0-9+ -]{8,16}$/.test(data.phone)]].forEach(([s, ok]) => { $(s).setAttribute("aria-invalid", String(!ok)); if (!ok) bad = true; });
      if (bad) { note.className = "form-note err"; note.textContent = "Please enter your name and a valid phone number."; return; }

      const waText = `Hi Sabari Arts! I'm ${data.name} (${data.phone}).` + (data.service ? `\nService: ${data.service}` : "") + (data.event_date ? `\nEvent date: ${data.event_date}` : "") + (data.message ? `\n${data.message}` : "");
      try { const last = +localStorage.getItem("sa_last_enq") || 0; if (Date.now() - last < 60000) { note.className = "form-note err"; note.textContent = "Please wait a minute before sending again."; return; } } catch (_) {}

      const btn = form.querySelector("button[type=submit]"); btn.disabled = true; btn.textContent = "Sending…";
      try {
        if (!sb) throw new Error("offline");
        const { error } = await sb.from("enquiries").insert(data);
        if (error) throw error;
        try { localStorage.setItem("sa_last_enq", Date.now()); } catch (_) {}
        form.reset();
        note.className = "form-note ok"; note.replaceChildren("Thank you! We'll contact you soon. ", el("a", { href: waLink(waText), target: "_blank", rel: "noopener", class: "gold-text", text: "Send on WhatsApp too →" }));
      } catch (err) {
        // fallback: WhatsApp always works
        note.className = "form-note ok"; note.textContent = "Opening WhatsApp to send your enquiry…";
        window.open(waLink(waText), "_blank", "noopener");
      } finally { btn.disabled = false; btn.textContent = "Send Enquiry"; }
    });
  }

  /* ---------- ui ---------- */
  function initUi() {
    const nav = $("#nav"), burger = $("#burger"), links = $("#navLinks");
    const onScroll = () => nav.classList.toggle("scrolled", scrollY > 20);
    addEventListener("scroll", onScroll, { passive: true }); onScroll();
    burger.addEventListener("click", () => { const o = links.classList.toggle("open"); burger.setAttribute("aria-expanded", String(o)); });
    links.addEventListener("click", (e) => { if (e.target.closest("a")) { links.classList.remove("open"); burger.setAttribute("aria-expanded", "false"); } });
    $("#loadMore").addEventListener("click", () => { state.shown += PAGE; renderGallery(); });
    $("#lbClose").addEventListener("click", closeLb);
    $("#lbPrev").addEventListener("click", () => step(-1));
    $("#lbNext").addEventListener("click", () => step(1));
    $("#lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox") closeLb(); });
    addEventListener("keydown", (e) => { if ($("#lightbox").hidden) return; if (e.key === "Escape") closeLb(); if (e.key === "ArrowLeft") step(-1); if (e.key === "ArrowRight") step(1); });
    let sx = 0; $("#lightbox").addEventListener("touchstart", (e) => (sx = e.touches[0].clientX), { passive: true });
    $("#lightbox").addEventListener("touchend", (e) => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); });
  }
  function initReveal() {
    const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); } }), { threshold: 0.12 }) : null;
    $$(".reveal").forEach((n) => (io ? io.observe(n) : n.classList.add("in")));
  }

  async function start() {
    initUi(); initForm();
    if (sb) await Promise.race([load(), new Promise((r) => setTimeout(r, 5000))]);
    renderSettings(); renderHero(); renderFilters(); renderGallery(); renderServices(); renderReviews(); initReveal();
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
