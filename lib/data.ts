export const SERVICES: [string, string][] = [
  ["Dental Consultation & Check-up", "₹300"],
  ["Scaling & Polishing (Cleaning)", "₹1,500 – ₹2,000"],
  ["Tooth Filling (GIC / Composite)", "₹500 – ₹1,000"],
  ["Root Canal Treatment (Molar RCT)", "₹3,000"],
  ["Simple Tooth Extraction", "₹500 – ₹800"],
  ["Surgical Extraction", "₹1,200"],
  ["Impacted Wisdom Tooth Removal", "₹5,000 – ₹6,000"],
  ["Teeth Whitening", "₹2,000"],
  ["Crowns & Bridges (PFM / Zirconia)", "Varies by case"],
  ["Dental Implants & Orthodontics", "Varies by case"],
];

export const SKILLS =
  "Implantology, Impacted Tooth Surgery, Endodontics (RCT), Aesthetic Restorations, Scaling & Preventive Care, Patient Counselling & Oral Health Education";

/** Indicative fees above are the clinic's published figures (owner-editable
 *  here or via Doctor Portal services). Final fee is confirmed after
 *  clinical examination — the UI must always say so. Generic one-line
 *  descriptions only; no durations are promised. */
export const SERVICE_DESCRIPTIONS: Record<string, string> = {
  "Dental Consultation & Check-up": "Examination, diagnosis and a treatment plan with fees explained before you decide.",
  "Scaling & Polishing (Cleaning)": "Removal of tartar and stains to help gums stay healthy.",
  "Tooth Filling (GIC / Composite)": "Tooth-coloured filling for cavities and small breaks.",
  "Root Canal Treatment (Molar RCT)": "Treatment for infected or deeply decayed teeth to relieve pain and save the tooth.",
  "Simple Tooth Extraction": "Removal of a tooth that cannot be saved, with aftercare guidance.",
  "Surgical Extraction": "Removal of broken or difficult teeth that need a surgical approach.",
  "Impacted Wisdom Tooth Removal": "Surgical removal of wisdom teeth stuck in the jaw or gum.",
  "Teeth Whitening": "Professional whitening for a brighter smile; suitability checked first.",
  "Crowns & Bridges (PFM / Zirconia)": "Caps and bridges to restore strength and appearance; material options explained.",
  "Dental Implants & Orthodontics": "Implant and braces/aligner options assessed case by case.",
};
