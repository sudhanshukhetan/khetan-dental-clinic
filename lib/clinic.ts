/** Single source of truth for clinic facts shown across the site.
 *  Only facts already published by the clinic belong here — do not add
 *  ratings, fees, credentials or timings that the owner has not confirmed. */
export const CLINIC = {
  name: "Khetan Dental Care",
  doctor: "Dr. Prachi Khetan",
  doctorTitle: "Dr. Prachi Khetan, BDS",
  // Canonical production URL (user-confirmed 2026-12-25). The older
  // khetan-dental-clinic.vercel.app address redirects here; keep every
  // canonical/OG/sitemap/absolute link on this domain.
  siteUrl: "https://khetan-dental-care.vercel.app",
  phoneDisplay: "+91 93876 01866",
  phoneHref: "tel:+919387601866",
  whatsappNumber: "919387601866",
  email: "dr.prachikhetan.bds18@gmail.com",
  addressLine:
    "Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103",
  address: {
    streetAddress: "Raha New Chariali, Near Assam Gramin Vikas Bank",
    addressLocality: "Raha, Nagaon",
    addressRegion: "Assam",
    postalCode: "782103",
    addressCountry: "IN",
  },
  hoursDisplay: "Open all days · 10:00 AM – 7:00 PM",
  opens: "10:00",
  closes: "19:00",
  // Clinic's own Google Maps listing (directions + reviews).
  googleMapsUrl: "https://maps.app.goo.gl/UmmY3MhjpGZFiqTL8",
  // Map embed/directions query targets the clinic itself at its current
  // address — not the nearby bank landmark.
  mapQuery:
    "Khetan Dental Care, Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103",
} as const;

export function whatsappUrl(message?: string): string {
  const text =
    message ??
    `Hello ${CLINIC.name}, I would like to enquire about a dental appointment.`;
  return `https://wa.me/${CLINIC.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

export const MAP_EMBED_URL = `https://maps.google.com/maps?q=${encodeURIComponent(
  CLINIC.mapQuery
)}&t=&z=16&ie=UTF8&iwloc=&output=embed`;

/** Owner-editable doctor profile extras. Leave null until the clinic
 *  confirms the value — null fields are not rendered to patients. */
export const DOCTOR_PROFILE: {
  registrationNumber: string | null;
  yearsExperience: string | null;
  qualifications: string | null;
} = {
  registrationNumber: null,
  yearsExperience: null,
  qualifications: null,
};
