import { CLINIC } from "@/lib/clinic";

/** Real patient reviews only. Add entries here ONLY with the reviewer's
 *  permission (or quote a public Google review with attribution + date).
 *  While this list is empty the site honestly links out to Google instead
 *  of showing invented testimonials. */
export type PatientReview = {
  name: string;
  text: string;
  /** e.g. "Google review, Dec 2026" */
  source: string;
  rating?: number;
};

export const PATIENT_REVIEWS: PatientReview[] = [];

export const GOOGLE_REVIEW_URL = CLINIC.googleMapsUrl;
