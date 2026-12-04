# Sabari Arts — Website + Admin Panel

A fast, secure portfolio website for **Sabari Arts (Frames & Flex)** with a full admin panel.
**Running cost: ₹0/month** (only a custom domain, optional, costs ~₹800/year).

| Part | Free service | What it does |
|---|---|---|
| Website hosting | **Cloudflare Pages** (or Netlify) | Serves the site worldwide over HTTPS with security headers |
| Database + login + image storage | **Supabase** free plan | Gallery, enquiries, settings, admin login (500 MB DB, 1 GB images) |

---

## What's included

**Public website** (`index.html`)
- Hero with featured designs, stats, scrolling service ticker
- Portfolio gallery with category filters, full-screen viewer (swipe on mobile) and an **"Order similar"** WhatsApp button on every design
- Services, How-it-works, About, Testimonials, Contact
- Enquiry form (saved to the admin panel; falls back to WhatsApp if offline)
- Floating WhatsApp button, mobile menu, works on every phone
- Works even before the database is connected (shows the 15 starter designs)

**Admin panel** (`/admin/`)
- **Dashboard**: numbers, latest enquiries and quick actions
- **Works**: drag & drop bulk upload (images auto-compressed), edit title/category/description, replace image, feature on homepage, hide/show, reorder, delete, search & filter, one-click import of the starter gallery
- **Enquiries**: new-enquiry badge (checks every minute), status tracking (new → contacted → in progress → done), private notes, one-tap Call / WhatsApp reply, search, CSV export
- **Services / Testimonials / Categories**: add, edit, reorder, hide, delete
- **Site Settings**: business name, phone, WhatsApp, address, hours, map link, hero text, announcement bar (offers), about text, social links, accent colour
- **Account & Security**: change password (strength meter), sign out from all devices

---

## Setup (about 20 minutes, one time)

### 1. Create the database (Supabase)
1. Sign up free at <https://supabase.com> → **New project** (region: *Mumbai / ap-south-1*). Save the database password somewhere safe.
2. Open **SQL Editor → New query**, paste everything from [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
3. **Authentication → Users → Add user → Create new user**: enter the owner's email and a strong password (12+ characters) and tick *Auto confirm*.
4. Back in **SQL Editor**, run this with the owner's email:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'OWNER_EMAIL_HERE';
   ```
5. **Authentication → Sign In / Providers → Email**: turn **OFF** "Allow new users to sign up". This step matters for security.
6. **Project Settings → API**: copy the **Project URL** and the **anon public** key.

### 2. Connect the website
Open [`assets/js/config.js`](assets/js/config.js) and paste both values:
```js
SUPABASE_URL: "https://xxxx.supabase.co",
SUPABASE_ANON_KEY: "eyJhbGci...",
```
> The anon key is designed to be public. **Never** paste the `service_role` key anywhere in this project.

### 3. Put it online (Cloudflare Pages, free)
1. Create a free account at <https://pages.cloudflare.com>.
2. **Workers & Pages → Create → Pages → Upload assets**, then drag the whole `sabari_arts` folder in.
3. You get a link like `https://sabari-arts.pages.dev`. Add a custom domain later if you want one (e.g. `sabariarts.in`).

*(Netlify works the same way: go to app.netlify.com/drop and drag the folder in. The `_headers` file works on both.)*

To update the site later, upload the folder again. Day-to-day changes (photos, prices, phone, offers) are made in the **admin panel**, not in code.

### 4. First login
1. Go to `https://your-site/admin/` and sign in.
2. **Works → Import starter gallery (15)** moves the starter designs into the database so they can be edited.
3. **Site Settings**: check the phone number, WhatsApp number, address and hours.

---

## Security measures

| Layer | Protection |
|---|---|
| Database | Row Level Security on every table. Visitors can only *read* published content and *submit* enquiries; they can never read other customers' enquiries |
| Admin access | Only accounts listed in the `admins` table can change anything. This is checked by the database, not only by the page |
| Sign-ups | Disabled, so nobody can create their own account |
| Spam | Hidden honeypot field, 1-minute browser cooldown, and a server limit of 3 enquiries per phone per hour and 60 per hour overall |
| Uploads | Admin-only, images only (JPG/PNG/WebP), 5 MB limit enforced by the storage server |
| Login | Generic error messages, 5-attempt lockout in the browser (plus Supabase's own rate limits), session ends when the browser closes, auto sign-out after 30 minutes idle |
| Browser | Strict Content-Security-Policy (no third-party scripts at all, since the Supabase library is self-hosted), clickjacking protection, HSTS, nosniff |
| Code | All content is shown with `textContent`, never raw HTML, so stored data can't run scripts (XSS). CSV export blocks spreadsheet formula injection |
| Privacy | `/admin/` is hidden from Google (robots + noindex headers) |

**Owner checklist**
- Use a long, unique password for the admin account and for the email account behind it.
- Turn on 2-factor authentication for the Supabase and Cloudflare accounts.
- Supabase pauses free projects after 7 days with **zero** visits. Normal site traffic prevents this, and if it does pause you can resume it with one click in the dashboard.
- Get each customer's permission before posting their photos.

---

## File structure
```
index.html                 public website
admin/index.html           admin panel
assets/css/style.css       website styles
assets/css/admin.css       admin styles
assets/js/config.js        ← Supabase keys + default content
assets/js/main.js          website logic
assets/js/admin.js         admin logic
assets/vendor/             Supabase library (self-hosted)
assets/img/                logos, icons, starter works (WebP)
supabase/schema.sql        database, security rules, storage
_headers                   security headers (Cloudflare Pages / Netlify)
```

Test locally: `python -m http.server 8000`, then open <http://localhost:8000>.
