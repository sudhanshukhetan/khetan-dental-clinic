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

## Canonical domain & map
- Canonical site: **https://khetan-dental-care.vercel.app** (the older
  khetan-dental-clinic.vercel.app redirects there). All canonical/OG/
  sitemap/robots/JSON-LD and absolute links use the canonical domain —
  see `lib/clinic.ts`, the single source of truth for clinic facts.
- Map embed/directions target **Khetan Dental Care, Raha New Chariali,
  Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103** (the clinic
  at its current address), not the bank landmark pin. Directions/reviews
  use the clinic's Google listing link in `lib/clinic.ts`.
- Owner-editable content: indicative fees in `lib/data.ts` (or Doctor
  Portal services), real reviews in `lib/reviews.ts` (empty = honest
  Google CTA, never invented testimonials), doctor registration/
  experience in `lib/clinic.ts` (`DOCTOR_PROFILE`, null = hidden).

## Patient privacy / OTP TODO
- Status/reschedule/cancel require Booking ID **and** mobile number
  together; phone-only lookup was removed and Firestore `list` rules no
  longer allow phone enumeration (host / signed-in owner only).
  **Deploy the updated `firestore.rules`** for this to take effect.
- Remaining gap: Firestore still allows unauthenticated `get` by ID
  (needed without patient accounts), so the Booking ID acts as a
  reference secret, and cancel/reschedule updates cannot verify phone
  in rules alone. Proper fix = OTP (e.g. Firebase Phone Auth / MSG91 /
  Twilio Verify) or a Cloud Function that verifies ID+phone server-side
  before returning/updating a record. Needs an OTP provider account
  chosen by the owner.
