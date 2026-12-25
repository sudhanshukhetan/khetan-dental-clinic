import { SERVICES } from "@/lib/data";

/* Single source of truth for branded/local SEO signals.
   Facts are the clinic's published details only — no ratings, reviews,
   prices or geo coordinates are claimed anywhere in structured data. */
export const SITE_URL = "https://khetan-dental-care.vercel.app";
export const CLINIC_NAME = "Khetan Dental Care";
export const CLINIC_PHONE_DISPLAY = "+91 93876 01866";
export const CLINIC_PHONE = "+91-93876-01866";
export const CLINIC_EMAIL = "dr.prachikhetan.bds18@gmail.com";
export const CLINIC_ADDRESS =
  "Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103";
export const GOOGLE_MAPS_URL = "https://maps.app.goo.gl/q45AXkT5RnoVq4KL7";
export const DOCTOR_NAME = "Dr. Prachi Khetan";

export const dentistJsonLd = {
  "@type": "Dentist",
  "@id": `${SITE_URL}/#dentist`,
  name: CLINIC_NAME,
  alternateName: "Khetan Dental Care, Raha",
  description:
    "Khetan Dental Care is a dental clinic at Raha New Chariali, Nagaon, Assam, led by Dr. Prachi Khetan, BDS. Open all days, 10:00 AM to 7:00 PM.",
  url: `${SITE_URL}/`,
  telephone: CLINIC_PHONE,
  email: CLINIC_EMAIL,
  image: `${SITE_URL}/dr-prachi.jpg`,
  logo: `${SITE_URL}/icon.svg`,
  hasMap: GOOGLE_MAPS_URL,
  sameAs: [GOOGLE_MAPS_URL],
  address: {
    "@type": "PostalAddress",
    streetAddress: "Raha New Chariali, Near Assam Gramin Vikas Bank",
    addressLocality: "Raha",
    addressRegion: "Assam",
    postalCode: "782103",
    addressCountry: "IN",
  },
  openingHoursSpecification: {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ],
    opens: "10:00",
    closes: "19:00",
  },
  medicalSpecialty: "Dentistry",
  areaServed: [
    { "@type": "City", name: "Raha" },
    { "@type": "AdministrativeArea", name: "Nagaon" },
    { "@type": "State", name: "Assam" },
  ],
  founder: {
    "@type": "Person",
    name: DOCTOR_NAME,
    jobTitle: "Dental Surgeon (BDS)",
    worksFor: { "@id": `${SITE_URL}/#dentist` },
  },
  employee: {
    "@type": "Person",
    name: DOCTOR_NAME,
    jobTitle: "Dental Surgeon (BDS)",
  },
  availableService: SERVICES.map(([name]) => ({
    "@type": "MedicalProcedure",
    name,
  })),
  potentialAction: {
    "@type": "ReserveAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${SITE_URL}/#book`,
      actionPlatform: [
        "http://schema.org/DesktopWebPlatform",
        "http://schema.org/MobileWebPlatform",
      ],
    },
    result: { "@type": "Reservation", name: "Dental appointment" },
  },
};

export const siteJsonLdGraph = {
  "@context": "https://schema.org",
  "@graph": [
    dentistJsonLd,
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: CLINIC_NAME,
      alternateName: "Khetan Dental Care, Raha, Nagaon, Assam",
      inLanguage: "en-IN",
      publisher: { "@id": `${SITE_URL}/#dentist` },
    },
    {
      "@type": "WebPage",
      "@id": `${SITE_URL}/#webpage`,
      url: `${SITE_URL}/`,
      name: "Khetan Dental Care, Raha | Dentist in Nagaon, Assam",
      isPartOf: { "@id": `${SITE_URL}/#website` },
      about: { "@id": `${SITE_URL}/#dentist` },
      inLanguage: "en-IN",
    },
  ],
};

export function breadcrumbJsonLd(name: string, path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: CLINIC_NAME, item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name, item: `${SITE_URL}${path}` },
    ],
  };
}
