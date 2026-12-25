"use client";

import { useRef, useState } from "react";

/**
 * Smile Saathi — instant AI teeth Q&A (English / Hindi / Assamese).
 *
 * Self-contained: drop <SmileSaathi /> anywhere (homepage Ask section today;
 * the /teeth page can mount it the same way). Talks only to the server route
 * /api/smile-saathi, which holds the Groq key and falls back to built-in
 * trilingual guidance when AI is off. Book CTA uses "/#book" so it also
 * works from pages other than the homepage.
 */

type Lang = "en" | "hi" | "as";
type LangChoice = "auto" | Lang;
type Urgency = "routine" | "soon" | "urgent" | "emergency";

type SmileSaathiResult = {
  mode: "ai" | "fallback";
  language: Lang;
  urgency: Urgency;
  summary: string;
  possibleCauses: string[];
  urgencyNote: string;
  homeCare: string[];
  seeDentist: string;
  redFlags: string[];
  disclaimer: string;
};

const MAX_CHARS = 800;
const WHATSAPP_NUMBER = "919387601866";

const UI: Record<
  Lang,
  {
    title: string;
    subtitle: string;
    languageLabel: string;
    auto: string;
    placeholder: string;
    ask: string;
    asking: string;
    examplesLabel: string;
    examples: string[];
    possibleCauses: string;
    homeCare: string;
    seeDentist: string;
    redFlags: string;
    urgency: Record<Urgency, string>;
    book: string;
    whatsapp: string;
    askAnother: string;
    tooShort: string;
    failed: string;
    privacy: string;
    fallbackBadge: string;
    aiBadge: string;
    charsLeft: (n: number) => string;
  }
> = {
  en: {
    title: "Smile Saathi — instant teeth guidance",
    subtitle:
      "Describe your symptom or doubt and get possible causes, how urgent it sounds, safe home care, and when to see the dentist — in English, Hindi, or Assamese.",
    languageLabel: "Language",
    auto: "Auto-detect",
    placeholder:
      "e.g. My back tooth hurts when I drink cold water and at night. What could it be?",
    ask: "Ask Smile Saathi",
    asking: "Thinking…",
    examplesLabel: "Try an example:",
    examples: [
      "My gums bleed when I brush. Is it serious?",
      "Wisdom tooth pain and slight swelling since 2 days",
      "My tooth feels sensitive to cold and sweet things",
    ],
    possibleCauses: "Possible causes",
    homeCare: "Safe home care for now",
    seeDentist: "When to see the dentist",
    redFlags: "Get urgent care if you notice",
    urgency: {
      routine: "Routine — check at your next visit",
      soon: "See a dentist within a few days",
      urgent: "Urgent — be seen today",
      emergency: "Emergency — seek care now",
    },
    book: "Book appointment",
    whatsapp: "WhatsApp clinic · +91 93876 01866",
    askAnother: "Ask another question",
    tooShort: "Please describe your symptom or doubt in a few words.",
    failed:
      "Smile Saathi could not answer just now. Please try again, or WhatsApp the clinic on +91 93876 01866.",
    privacy:
      "General information only, not a diagnosis. Please don't share personal details like your full name or address here.",
    fallbackBadge: "Clinic guidance",
    aiBadge: "AI guidance",
    charsLeft: (n) => `${n} characters left`,
  },
  hi: {
    title: "Smile Saathi — तुरंत दाँत सलाह",
    subtitle:
      "अपना लक्षण या सवाल लिखें और संभावित कारण, कितनी जल्दी दिखाना चाहिए, सुरक्षित घरेलू देखभाल और दंत चिकित्सक को कब दिखाएँ — यह सब जानें।",
    languageLabel: "भाषा",
    auto: "अपने आप पहचानें",
    placeholder: "जैसे: ठंडा पानी पीने और रात में मेरे पीछे वाले दाँत में दर्द होता है। क्या हो सकता है?",
    ask: "Smile Saathi से पूछें",
    asking: "सोच रहे हैं…",
    examplesLabel: "उदाहरण आज़माएँ:",
    examples: [
      "brush करते समय मसूड़ों से खून आता है। क्या यह गंभीर है?",
      "2 दिन से अकल दाँत में दर्द और हल्की सूजन है",
      "ठंडा और मीठा खाने पर दाँत में झनझनाहट होती है",
    ],
    possibleCauses: "संभावित कारण",
    homeCare: "अभी के लिए सुरक्षित घरेलू देखभाल",
    seeDentist: "दंत चिकित्सक को कब दिखाएँ",
    redFlags: "ये लक्षण दिखें तो तुरंत इलाज के लिए जाएँ",
    urgency: {
      routine: "सामान्य — अगली जाँच में दिखाएँ",
      soon: "कुछ दिनों में दंत चिकित्सक को दिखाएँ",
      urgent: "ज़रूरी — आज ही दिखाएँ",
      emergency: "आपातकाल — तुरंत इलाज के लिए जाएँ",
    },
    book: "Appointment बुक करें",
    whatsapp: "क्लीनिक को WhatsApp करें · +91 93876 01866",
    askAnother: "एक और सवाल पूछें",
    tooShort: "कृपया अपना लक्षण या सवाल कुछ शब्दों में लिखें।",
    failed:
      "Smile Saathi अभी जवाब नहीं दे सका। कृपया फिर कोशिश करें, या क्लीनिक को +91 93876 01866 पर WhatsApp करें।",
    privacy:
      "केवल सामान्य जानकारी, निदान नहीं। कृपया यहाँ अपना पूरा नाम या पता जैसी निजी जानकारी न लिखें।",
    fallbackBadge: "क्लीनिक सलाह",
    aiBadge: "AI सलाह",
    charsLeft: (n) => `${n} अक्षर बचे हैं`,
  },
  as: {
    title: "Smile Saathi — তৎক্ষণাত দাঁতৰ পৰামৰ্শ",
    subtitle:
      "আপোনাৰ লক্ষণ বা প্ৰশ্ন লিখক আৰু সম্ভাৱ্য কাৰণ, কিমান সোনকালে দেখুৱাব লাগে, নিৰাপদ ঘৰুৱা যত্ন আৰু দন্ত চিকিৎসকক কেতিয়া দেখুৱাব লাগে জানক।",
    languageLabel: "ভাষা",
    auto: "নিজে চিনাক্ত কৰক",
    placeholder: "যেনে: ঠাণ্ডা পানী খালে আৰু ৰাতি মোৰ পিছৰ দাঁতত বিষ হয়। কি হ’ব পাৰে?",
    ask: "Smile Saathi-ক সোধক",
    asking: "ভাবি আছে…",
    examplesLabel: "উদাহৰণ চেষ্টা কৰক:",
    examples: [
      "brush কৰোঁতে আলুৰ পৰা তেজ ওলায়। ই গুৰুতৰ নেকি?",
      "2 দিনৰ পৰা আকল দাঁতত বিষ আৰু অলপ ফুলা আছে",
      "ঠাণ্ডা আৰু মিঠা খালে দাঁতত শিৰশিৰনি হয়",
    ],
    possibleCauses: "সম্ভাৱ্য কাৰণ",
    homeCare: "এতিয়াৰ বাবে নিৰাপদ ঘৰুৱা যত্ন",
    seeDentist: "দন্ত চিকিৎসকক কেতিয়া দেখুৱাব",
    redFlags: "এই লক্ষণ দেখিলে তৎক্ষণাত চিকিৎসা লওক",
    urgency: {
      routine: "সাধাৰণ — পৰৱৰ্তী পৰীক্ষাত দেখুৱাওক",
      soon: "কেইদিনমানৰ ভিতৰত দন্ত চিকিৎসকক দেখুৱাওক",
      urgent: "জৰুৰী — আজিয়েই দেখুৱাওক",
      emergency: "জৰুৰীকালীন — তৎক্ষণাত চিকিৎসা লওক",
    },
    book: "Appointment বুক কৰক",
    whatsapp: "ক্লিনিকলৈ WhatsApp কৰক · +91 93876 01866",
    askAnother: "আন এটা প্ৰশ্ন সোধক",
    tooShort: "অনুগ্ৰহ কৰি আপোনাৰ লক্ষণ বা প্ৰশ্ন কেইটামান শব্দত লিখক।",
    failed:
      "Smile Saathi-য়ে এতিয়া উত্তৰ দিব নোৱাৰিলে। অনুগ্ৰহ কৰি আকৌ চেষ্টা কৰক, বা ক্লিনিকলৈ +91 93876 01866 নম্বৰত WhatsApp কৰক।",
    privacy:
      "কেৱল সাধাৰণ তথ্য, ৰোগ নিৰ্ণয় নহয়। অনুগ্ৰহ কৰি ইয়াত আপোনাৰ সম্পূৰ্ণ নাম বা ঠিকনাৰ দৰে ব্যক্তিগত তথ্য নিলিখিব।",
    fallbackBadge: "ক্লিনিক পৰামৰ্শ",
    aiBadge: "AI পৰামৰ্শ",
    charsLeft: (n) => `${n} আখৰ বাকী আছে`,
  },
};

const URGENCY_STYLES: Record<Urgency, string> = {
  routine: "border-emerald-700/30 bg-emerald-50 text-emerald-900",
  soon: "border-amber-600/40 bg-amber-50 text-amber-900",
  urgent: "border-orange-600/50 bg-orange-50 text-orange-900",
  emergency: "border-red-600/60 bg-red-50 text-red-900",
};

const LANG_OPTIONS: { value: LangChoice; label: (ui: (typeof UI)[Lang]) => string }[] = [
  { value: "auto", label: (ui) => ui.auto },
  { value: "en", label: () => "English" },
  { value: "hi", label: () => "हिन्दी" },
  { value: "as", label: () => "অসমীয়া" },
];

export function SmileSaathi() {
  const [choice, setChoice] = useState<LangChoice>("auto");
  const [question, setQuestion] = useState("");
  const [askedQuestion, setAskedQuestion] = useState("");
  const [result, setResult] = useState<SmileSaathiResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);

  // UI follows the chosen language; in auto mode it follows the answer's.
  const uiLang: Lang = choice === "auto" ? result?.language ?? "en" : choice;
  const ui = UI[uiLang];

  async function ask(e?: React.FormEvent) {
    e?.preventDefault();
    const q = question.trim();
    if (q.length < 3) {
      setError(ui.tooShort);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/smile-saathi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, language: choice }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data.summary !== "string") {
        setError(typeof data?.error === "string" ? data.error : ui.failed);
        return;
      }
      setResult(data as SmileSaathiResult);
      setAskedQuestion(q);
      // Move focus to the answer for screen-reader / keyboard users.
      requestAnimationFrame(() => resultHeadingRef.current?.focus());
    } catch {
      setError(ui.failed);
    } finally {
      setBusy(false);
    }
  }

  function askAnother() {
    setQuestion("");
    setAskedQuestion("");
    setResult(null);
    setError("");
  }

  const whatsappHref = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
    askedQuestion
      ? `Hello Khetan Dental Care, I asked Smile Saathi: "${askedQuestion}" — I would like your advice / an appointment.`
      : "Hello Khetan Dental Care, I have a question about my teeth."
  )}`;

  return (
    <div className="card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h3 className="font-display text-2xl font-semibold">{ui.title}</h3>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-brass/40 bg-cream px-3 py-1 text-[11px] font-medium text-brass-dark">
          {result ? (result.mode === "ai" ? ui.aiBadge : ui.fallbackBadge) : ui.aiBadge}
          {" · EN / हिन्दी / অসমীয়া"}
        </span>
      </div>
      <p className="text-sm opacity-80 mt-1.5">{ui.subtitle}</p>

      <form onSubmit={ask} noValidate className="grid gap-3.5 mt-4">
        <fieldset>
          <legend className="text-xs font-medium text-ink/80 mb-1.5">
            {ui.languageLabel}
          </legend>
          <div className="flex gap-2 flex-wrap" role="group" aria-label={ui.languageLabel}>
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={choice === opt.value}
                onClick={() => setChoice(opt.value)}
                className="pill !min-h-[40px] !px-3.5 !py-1.5 !text-xs"
              >
                {opt.label(ui)}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="smile-saathi-question" className="sr-only">
            {ui.placeholder}
          </label>
          <textarea
            id="smile-saathi-question"
            className="inp"
            rows={3}
            maxLength={MAX_CHARS}
            placeholder={ui.placeholder}
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              if (error) setError("");
            }}
          />
          <div className="flex items-center justify-between gap-2 mt-1">
            <p className="text-[11px] text-ink/60">{ui.privacy}</p>
            <p className="text-[11px] text-ink/60 shrink-0" aria-hidden>
              {ui.charsLeft(MAX_CHARS - question.length)}
            </p>
          </div>
        </div>

        <div className="flex gap-2 flex-wrap items-center">
          <span className="text-[11px] font-medium text-ink/70">{ui.examplesLabel}</span>
          {ui.examples.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setQuestion(ex);
                setError("");
              }}
              className="rounded-full border border-line bg-cream px-3 py-1.5 text-[11px] text-ink/85 text-left transition hover:border-brass hover:text-brass-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass"
            >
              {ex}
            </button>
          ))}
        </div>

        <div className="flex gap-3 flex-wrap items-center">
          <button type="submit" className="cta" disabled={busy}>
            {busy ? ui.asking : ui.ask}
          </button>
          {result && (
            <button type="button" className="pill" onClick={askAnother}>
              {ui.askAnother}
            </button>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-red-900">
            {error}
          </p>
        )}
      </form>

      {result && (
        <div aria-live="polite" className="mt-5 grid gap-4">
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-sm font-medium ${URGENCY_STYLES[result.urgency]}`}
            role={result.urgency === "emergency" ? "alert" : "status"}
          >
            {ui.urgency[result.urgency]}
            {result.urgencyNote ? <span className="font-normal"> — {result.urgencyNote}</span> : null}
          </div>

          <div>
            <h4
              ref={resultHeadingRef}
              tabIndex={-1}
              className="sr-only"
            >
              {ui.title}
            </h4>
            <p className="text-sm leading-relaxed">{result.summary}</p>
          </div>

          {result.possibleCauses.length > 0 && (
            <section>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-brass-dark mb-1.5">
                {ui.possibleCauses}
              </h4>
              <ul className="list-disc pl-5 text-sm space-y-1">
                {result.possibleCauses.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </section>
          )}

          {result.homeCare.length > 0 && (
            <section>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-brass-dark mb-1.5">
                {ui.homeCare}
              </h4>
              <ul className="list-disc pl-5 text-sm space-y-1">
                {result.homeCare.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-brass-dark mb-1.5">
              {ui.seeDentist}
            </h4>
            <p className="text-sm leading-relaxed">{result.seeDentist}</p>
          </section>

          {result.redFlags.length > 0 && (
            <section className="rounded-xl border border-red-300/70 bg-red-50/60 px-3.5 py-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-red-900 mb-1.5">
                {ui.redFlags}
              </h4>
              <ul className="list-disc pl-5 text-sm space-y-1 text-red-950">
                {result.redFlags.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </section>
          )}

          <p className="text-xs text-ink/70 leading-relaxed">{result.disclaimer}</p>

          <div className="flex gap-3 flex-wrap">
            <a href="/#book" className="cta">
              {ui.book}
            </a>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="pill"
            >
              {ui.whatsapp}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export default SmileSaathi;
