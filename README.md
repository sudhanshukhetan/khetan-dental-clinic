# Khetan Dental Care

Next.js website and Doctor Portal for **Khetan Dental Care** (Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103 · Open all days, 10:00 AM – 7:00 PM).

## Quick start (local preview — no Firebase required)
1. `npm install`
2. `npm run dev`
3. Open http://localhost:3000 for the patient site and http://localhost:3000/admin for the Doctor Portal.

When `.env.local` is not configured, the app runs in **local preview mode** using browser `localStorage` (pre-seeded with sample slots, services, and medicines so you can test booking, queries, and the dashboard immediately).

## Enable AI Dental X-Ray Analysis (Groq Vision)
1. Get a free API key at https://console.groq.com/keys
2. Copy `.env.example` → `.env.local` and set:
   ```
   GROQ_API_KEY=your_groq_key_here
   GROQ_VISION_MODEL=qwen/qwen3.8-27b
   ```
3. Restart `npm run dev`. Both `/xray` (public for patients & doctors) and the **AI X-Ray** tab in `/admin` will switch automatically from Demo Preview to live Groq AI analysis.

## Connect Firebase (production setup)
1. Copy `.env.example` → `.env.local` and fill in your Firebase web config values.
2. Firebase Console → Authentication → Sign-in method → enable **Google only**; add your deploy domain under Authorized domains.
3. Firestore → create DB → `firebase deploy --only firestore:rules` (uses `firestore.rules`).
4. Optional: put Dr. Prachi's portrait at `public/dr-prachi.jpg` (a `PK` initials fallback shows otherwise).
5. Restart `npm run dev` → `/admin` → sign in as the authorized doctor Google account, add slots, and seed services.
6. Deploy on Vercel and set the same environment variables.

## Security notes
- Authorization is enforced in `firestore.rules` (email + `email_verified` + `google.com` provider). Client gating is UX only.
- Rate limiting: enable **Firebase App Check** (reCAPTCHA v3) with enforcement on Firestore; add Cloud Armor/Vercel WAF limits if abused.
- Patient data is never publicly readable; bookings are create-only. Slot `booked` can only increment by 1 within capacity.
- Optional hardening: move booking to a Cloud Function (Admin SDK `verifyIdToken` for host calls) to also require an appointment write with the slot increment.

## SEO / Google ranking checklist (Khetan Dental Care, Raha)

Canonical site: https://khetan-dental-care.vercel.app — always share/link this
exact URL (not the `khetan-dental-clinic` one) so Google consolidates signals.
Code-side SEO (titles, canonical, Dentist/FAQ structured data, sitemap,
robots, OG image) is in the repo. The steps below need the clinic owner and
are what actually move a branded/local search to #1:

1. **Google Search Console** (search.google.com/search-console)
   - Add property `https://khetan-dental-care.vercel.app` (URL-prefix).
   - Verify with the **HTML tag** method: copy only the `content="..."`
     value, set it in Vercel → Project → Settings → Environment Variables as
     `GOOGLE_SITE_VERIFICATION`, redeploy, then click Verify. (No code change.)
   - Sitemaps → submit `sitemap.xml`.
   - URL Inspection → enter the homepage URL → **Request indexing**.
     Repeat for `/teeth` and `/xray`.
2. **Google Business Profile** (google.com/business) — most important for
   local/"near me" and the map pack:
   - Claim/create **Khetan Dental Care** at Raha New Chariali, Near Assam
     Gramin Vikas Bank, Raha, Nagaon, Assam 782103. If a listing already
     exists, claim that one instead of creating a duplicate.
   - Primary category **Dentist**, secondary **Dental clinic**.
   - Phone `+91 93876 01866`, hours Mon–Sun 10:00 AM–7:00 PM,
     website `https://khetan-dental-care.vercel.app`.
   - Add real photos (clinic front, chair, Dr. Prachi), services list, and
     a short description mentioning Raha/Nagaon/Assam.
   - Ask happy patients for Google reviews and reply to every review.
     Never buy or invent reviews.
3. **Bing Webmaster Tools** (bing.com/webmasters): add the site, import from
   Search Console, submit the same sitemap.
4. **Consistency**: use the exact name/address/phone everywhere
   (Google profile, JustDial, Practo, Facebook, Instagram, WhatsApp
   Business) and link them all to the canonical URL.
5. **Custom domain (recommended)**: a `vercel.app` subdomain is harder to
   rank and looks less trustworthy. A domain like `khetandentalcare.in`
   (check availability/price at any registrar — not purchased here), pointed
   at Vercel, then updating `SITE_URL` in `lib/seo.ts`, usually helps
   branded ranking noticeably.

Expect indexing in days and ranking movement over **days to a few weeks** —
no one can guarantee #1 instantly. Branded + local ("Khetan Dental Care",
"Khetan Dental Care Raha", "dentist in Raha") is very achievable; the bare
national term is competitive with same-named clinics in other states, which
is why every signal above carries the Raha/Nagaon/Assam differentiator.
