import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Smile Saathi — AI teeth Q&A for Khetan Dental Care.
 *
 * Server-only: GROQ_API_KEY never reaches the browser (same pattern as
 * app/api/analyze-xray/route.ts). When the key is missing, Groq errors, or
 * the model returns unusable output, a built-in trilingual (English / Hindi /
 * Assamese) triage fallback answers instead — the patient always gets safe
 * guidance, red-flag warnings, and a route to the clinic.
 *
 * This is general information only, never a diagnosis. Server-side red-flag
 * rules run on every question and can only raise the urgency the AI reports.
 */

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "qwen/qwen3.8-27b";
const MAX_QUESTION_CHARS = 800;
const MIN_QUESTION_CHARS = 3;
const MAX_BODY_BYTES = 8_192;
const RATE_LIMIT_MAX = 8; // questions per IP per window
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const GROQ_TIMEOUT_MS = 25_000;

type Lang = "en" | "hi" | "as";
type Urgency = "routine" | "soon" | "urgent" | "emergency";
type Topic =
  | "pain"
  | "swelling"
  | "bleedingGums"
  | "sensitivity"
  | "wisdom"
  | "cavity"
  | "looseBroken"
  | "badBreath"
  | "child"
  | "general";

export type SmileSaathiResult = {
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

const URGENCY_RANK: Record<Urgency, number> = {
  routine: 0,
  soon: 1,
  urgent: 2,
  emergency: 3,
};

function sanitize(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, max);
}

function sanitizeList(v: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, maxItems)
    .map((item) => sanitize(item, maxChars))
    .filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Rate limiting (in-memory; resets on redeploy / cold start)          */
/* ------------------------------------------------------------------ */

const globalStore = globalThis as typeof globalThis & {
  __smileSaathiHits?: Map<string, number[]>;
};
const hits: Map<string, number[]> =
  globalStore.__smileSaathiHits ?? (globalStore.__smileSaathiHits = new Map());

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5_000) hits.clear(); // crude memory bound
  return false;
}

/* ------------------------------------------------------------------ */
/* Language detection                                                  */
/* ------------------------------------------------------------------ */

function countMatches(text: string, words: string[]): number {
  return words.reduce((n, w) => (text.includes(w) ? n + 1 : n), 0);
}

const ROMAN_HINDI = [
  "mera", "meri", "mujhe", "daant", "dant", "dard", "masood", "soojan",
  "sujan", "khoon", "thanda", "garam", "lagta", "lagti", "hai", "hain",
  "kyun", "kya kar", "mein dard", "akkal", "keeda", "badboo", "bacch",
  "hil raha", "hil rha", "toot", "fata", "jhunjhun",
];
const ROMAN_ASSAMESE = [
  "mor ", "mur ", "daat", "bikh", "hoise", "hoi ase", "ase neki", "neki",
  "kenekoi", "kio ", "lagise", "mukhor", "gondho", "fula", "tez ulai",
  "xishu", "lorise", "bhangi", "gha ", "puuj", "akal daat",
];

/** Returns the language plus whether the patient wrote it in Roman script. */
function detectLanguage(text: string): { lang: Lang; roman: boolean } {
  const lower = ` ${text.toLowerCase()} `;
  // Assamese/Bengali script block (clinic is in Assam, so read it as Assamese).
  if (/[\u0980-\u09FF]/.test(text)) return { lang: "as", roman: false };
  // Devanagari script.
  if (/[\u0900-\u097F]/.test(text)) return { lang: "hi", roman: false };
  const asScore = countMatches(lower, ROMAN_ASSAMESE);
  const hiScore = countMatches(lower, ROMAN_HINDI);
  if (asScore >= 2 && asScore > hiScore) return { lang: "as", roman: true };
  if (hiScore >= 2) return { lang: "hi", roman: true };
  if (asScore >= 1 && hiScore === 0 && /\b(bikh|daat|neki|hoise)\b/.test(lower)) {
    return { lang: "as", roman: true };
  }
  return { lang: "en", roman: false };
}

/* ------------------------------------------------------------------ */
/* Red-flag triage — runs on every question, AI or fallback            */
/* ------------------------------------------------------------------ */

type EmergencyKind = "airway" | "bleeding" | "trauma" | "spreading" | null;

const EMERGENCY_PATTERNS: { kind: Exclude<EmergencyKind, null>; re: RegExp }[] = [
  {
    kind: "airway",
    re: /can'?t breathe|difficulty breathing|trouble breathing|breathing (problem|difficulty)|can'?t swallow|difficulty swallowing|saans (lene|mein)|sans lene|shash|শ্বাস|साँस|सांस|গিলিব|निगल/i,
  },
  {
    kind: "spreading",
    re: /swelling.{0,30}(eye|neck|face|spreading|increasing fast)|eye (is )?swell|neck swell|fever.{0,30}swell|swell.{0,30}fever|can'?t open (my )?mouth|mouth (won'?t|doesn'?t|not) open|jaw (locked|stuck)|soojan.{0,20}(aankh|gala|badh)|bukhar.{0,20}soojan|মুখ মেলিব|চকু ফুলা|ডিঙি ফুলা|ज्वर|बुखार.{0,20}सूजन|आँख.{0,15}सूजन|मुँह नहीं खुल|मुंह नहीं खुल/i,
  },
  {
    kind: "trauma",
    re: /knocked out|tooth (came|fell) out|broken jaw|jaw fracture|accident.{0,30}(tooth|jaw|face)|daant (gir|nikal) gaya|দাঁত (সৰি|ওলাই)|दाँत (गिर|निकल) गया|दांत (गिर|निकल) गया/i,
  },
  {
    kind: "bleeding",
    re: /(bleeding|khoon|blood).{0,30}(not stopping|won'?t stop|nonstop|continuous|hours|bahut)|khoon (ruk|band) nahi|তেজ বন্ধ (হোৱা নাই|নহয়)|खून (रुक|बंद) नहीं/i,
  },
];

function detectEmergency(text: string): EmergencyKind {
  for (const { kind, re } of EMERGENCY_PATTERNS) {
    if (re.test(text)) return kind;
  }
  return null;
}

const TOPIC_PATTERNS: { topic: Topic; urgency: Urgency; re: RegExp }[] = [
  {
    topic: "swelling",
    urgency: "urgent",
    re: /swell|abscess|\bpus\b|boil on gum|soojan|sujan|peep|foda|phoda|fula|puuj|ফুলা|পূঁজ|ফোঁহা|सूजन|फोड़ा|मवाद/i,
  },
  {
    topic: "wisdom",
    urgency: "soon",
    re: /wisdom|akkal|akal|আকল দাঁত|अकल दाढ़|अकल दांत/i,
  },
  {
    topic: "bleedingGums",
    urgency: "soon",
    re: /bleed|gum|masood|khoon|tez ulai|তেজ|আলু|मसूड़|खून/i,
  },
  {
    topic: "looseBroken",
    urgency: "soon",
    re: /loose|broken|chipped|cracked|hil raha|hil rha|toota|tooti|toot gaya|toot gayi|lorise|bhangi|লৰচৰ|ভাঙি|टूटा|हिल रहा|ढीला/i,
  },
  {
    topic: "cavity",
    urgency: "soon",
    re: /cavity|\bhole\b|decay|rotten|keeda|sada|gha |গাঁত|পোক|सड़|कीड़ा|खोखला/i,
  },
  {
    // Pain outranks sensitivity: "dard + thanda lagta hai" is a pain question.
    topic: "pain",
    urgency: "soon",
    re: /pain|ache|hurt|dard|bikh|বিষ|दर्द/i,
  },
  {
    topic: "sensitivity",
    urgency: "routine",
    re: /sensitiv|thanda|garam|cold|\bhot\b|sweet|jhunjhun|শিৰশিৰ|সংবেদন|झनझन|ठंडा|गरम/i,
  },
  {
    topic: "badBreath",
    urgency: "routine",
    re: /bad breath|smell|badboo|gondho|গোন্ধ|बदबू|मुँह से गंध/i,
  },
  {
    topic: "child",
    urgency: "soon",
    re: /child|baby|kid|bacch|xishu|milk tooth|শিশু|দুধ দাঁত|बच्च|दूध के दाँत/i,
  },
];

function detectTopic(text: string): { topic: Topic; urgency: Urgency } {
  for (const entry of TOPIC_PATTERNS) {
    if (entry.re.test(text)) return { topic: entry.topic, urgency: entry.urgency };
  }
  return { topic: "general", urgency: "routine" };
}

/* ------------------------------------------------------------------ */
/* Trilingual fallback content                                         */
/* ------------------------------------------------------------------ */

const STR: Record<
  Lang,
  {
    disclaimer: string;
    aiOffNote: string;
    emergencySummary: string;
    emergencyHomeCare: string[];
    traumaHomeCare: string[];
    bleedingHomeCare: string[];
    urgencyNote: Record<Urgency, string>;
    seeDentist: Record<Urgency, string>;
    homeCare: string[];
    redFlags: string[];
  }
> = {
  en: {
    disclaimer:
      "Smile Saathi gives general information only — it is not a diagnosis and cannot rule out a dental problem. Only an in-person examination (and an X-ray if needed) can confirm what is happening.",
    aiOffNote:
      "The AI helper is not switched on right now, so this is our clinic's standard guidance for questions like yours.",
    emergencySummary:
      "This sounds like it could be an emergency. Please do not wait for an online reply — go to the nearest hospital emergency department now, or call the clinic on +91 93876 01866 immediately.",
    emergencyHomeCare: [
      "Go to the nearest hospital emergency department right away, especially with trouble breathing or swallowing, swelling spreading to the eye or neck, fever with swelling, or inability to open your mouth.",
      "Do not drive yourself if you feel unwell — ask someone to take you.",
      "Do not apply heat to a swollen face and do not start antibiotics on your own.",
    ],
    traumaHomeCare: [
      "If a permanent tooth was knocked out, hold it by the crown (the white part), rinse briefly without scrubbing, and try to place it back in the socket; if that is not possible, keep it in milk.",
      "Reach a dentist or hospital emergency within 30–60 minutes — speed decides whether the tooth can be saved.",
      "Bite gently on a clean cloth to control bleeding and apply a cold pack outside the cheek.",
    ],
    bleedingHomeCare: [
      "Bite firmly on a clean folded cloth or gauze over the bleeding spot for 15–20 minutes without checking in between.",
      "Sit upright, avoid spitting, rinsing hard, hot food, and straws.",
      "If bleeding does not slow after 20 minutes of firm pressure, go to hospital emergency now.",
    ],
    urgencyNote: {
      emergency: "Treat this as an emergency — seek care immediately.",
      urgent: "This should be seen today, or within 24 hours at the latest.",
      soon: "Book a dental visit within the next few days; sooner if it worsens.",
      routine: "This is usually not an emergency, but get it checked at your next visit — sooner if symptoms change.",
    },
    seeDentist: {
      emergency:
        "Go to the nearest hospital emergency now. You can also call Khetan Dental Care on +91 93876 01866 (open all days, 10:00 AM – 7:00 PM).",
      urgent:
        "Please see a dentist today. Khetan Dental Care is open all days, 10:00 AM – 7:00 PM — call or WhatsApp +91 93876 01866, or book below.",
      soon: "Book an appointment in the next few days so Dr. Prachi Khetan can examine the tooth and take an X-ray if needed. Call or WhatsApp +91 93876 01866.",
      routine:
        "Mention it at your next check-up, or book a visit if it keeps bothering you. Call or WhatsApp +91 93876 01866.",
    },
    homeCare: [
      "Rinse gently with lukewarm salt water (half a teaspoon of salt in a glass of warm water) 2–3 times a day.",
      "Brush twice daily with a soft brush and fluoride toothpaste; be gentle, not aggressive, on the sore area.",
      "Avoid very hot, cold, sweet, sticky, or hard foods, and chew on the other side for now.",
      "Do not place aspirin, clove oil in excess, heat, or home remedies directly on the tooth or gum, and do not start antibiotics without a dentist's advice.",
    ],
    redFlags: [
      "Swelling of the face, eye, or neck, or swelling that is spreading quickly",
      "Fever along with tooth pain or swelling",
      "Trouble breathing, swallowing, or opening your mouth fully",
      "Bleeding that does not slow after 15–20 minutes of firm pressure, or pain that keeps you awake all night",
    ],
  },
  hi: {
    disclaimer:
      "Smile Saathi केवल सामान्य जानकारी देता है — यह कोई निदान (diagnosis) नहीं है और दाँत की समस्या को नकार नहीं सकता। असली कारण केवल क्लीनिक में जाँच (और ज़रूरत पड़ने पर X-ray) से ही पता चल सकता है।",
    aiOffNote:
      "AI सहायक अभी चालू नहीं है, इसलिए यह ऐसे सवालों के लिए हमारे क्लीनिक की सामान्य सलाह है।",
    emergencySummary:
      "यह आपातकाल (emergency) जैसा लग रहा है। ऑनलाइन जवाब का इंतज़ार न करें — तुरंत नज़दीकी अस्पताल के emergency विभाग में जाएँ, या क्लीनिक पर +91 93876 01866 पर तुरंत कॉल करें।",
    emergencyHomeCare: [
      "तुरंत नज़दीकी अस्पताल के emergency विभाग में जाएँ, ख़ासकर यदि साँस लेने या निगलने में तकलीफ़ हो, सूजन आँख या गर्दन तक फैल रही हो, सूजन के साथ बुखार हो, या मुँह न खुल रहा हो।",
      "यदि तबीयत ठीक न लगे तो खुद गाड़ी न चलाएँ — किसी को साथ ले जाएँ।",
      "सूजे हुए चेहरे पर गर्म सेंक न करें और अपने आप antibiotic शुरू न करें।",
    ],
    traumaHomeCare: [
      "यदि स्थायी दाँत गिर गया हो तो उसे ऊपर वाले सफ़ेद हिस्से से पकड़ें, बिना रगड़े हल्का धोएँ और वापस उसकी जगह रखने की कोशिश करें; न हो सके तो दूध में रखें।",
      "30–60 मिनट के अंदर दंत चिकित्सक या अस्पताल emergency पहुँचें — दाँत बचेगा या नहीं, यह गति पर निर्भर करता है।",
      "खून रोकने के लिए साफ़ कपड़ा हल्के से दबाकर रखें और गाल के बाहर ठंडी पट्टी लगाएँ।",
    ],
    bleedingHomeCare: [
      "खून वाली जगह पर साफ़ तह किया कपड़ा या gauze रखकर 15–20 मिनट तक मज़बूती से दबाएँ, बीच में बार-बार न देखें।",
      "सीधे बैठें; थूकने, ज़ोर से कुल्ला करने, गर्म खाने और straw से बचें।",
      "20 मिनट दबाने के बाद भी खून कम न हो तो तुरंत अस्पताल emergency जाएँ।",
    ],
    urgencyNote: {
      emergency: "इसे emergency समझें — तुरंत इलाज के लिए जाएँ।",
      urgent: "इसे आज ही, या अधिक से अधिक 24 घंटे के अंदर दिखाना चाहिए।",
      soon: "अगले कुछ दिनों में दंत चिकित्सक से समय लें; बढ़े तो और जल्दी जाएँ।",
      routine: "यह आमतौर पर emergency नहीं है, लेकिन अगली जाँच में ज़रूर दिखाएँ — लक्षण बदलें तो जल्दी जाएँ।",
    },
    seeDentist: {
      emergency:
        "तुरंत नज़दीकी अस्पताल emergency जाएँ। आप Khetan Dental Care पर +91 93876 01866 पर भी कॉल कर सकते हैं (रोज़ खुला, सुबह 10:00 – शाम 7:00)।",
      urgent:
        "कृपया आज ही दंत चिकित्सक को दिखाएँ। Khetan Dental Care रोज़ सुबह 10:00 – शाम 7:00 खुला है — +91 93876 01866 पर कॉल/WhatsApp करें या नीचे बुक करें।",
      soon: "अगले कुछ दिनों में appointment लें ताकि Dr. Prachi Khetan दाँत की जाँच कर सकें और ज़रूरत हो तो X-ray ले सकें। कॉल/WhatsApp: +91 93876 01866।",
      routine:
        "अगली जाँच में इसका ज़िक्र करें, या परेशानी बनी रहे तो appointment लें। कॉल/WhatsApp: +91 93876 01866।",
    },
    homeCare: [
      "गुनगुने नमक के पानी (एक गिलास गर्म पानी में आधा चम्मच नमक) से दिन में 2–3 बार हल्का कुल्ला करें।",
      "नरम brush और fluoride toothpaste से दिन में दो बार brush करें; दर्द वाली जगह पर ज़ोर न लगाएँ।",
      "बहुत गर्म, ठंडा, मीठा, चिपचिपा या सख्त खाना न खाएँ और अभी दूसरी तरफ़ से चबाएँ।",
      "दाँत या मसूड़े पर aspirin, ज़्यादा लौंग का तेल, गर्म सेंक या घरेलू नुस्खे सीधे न लगाएँ, और दंत चिकित्सक की सलाह बिना antibiotic शुरू न करें।",
    ],
    redFlags: [
      "चेहरे, आँख या गर्दन की सूजन, या तेज़ी से फैलती सूजन",
      "दाँत दर्द या सूजन के साथ बुखार",
      "साँस लेने, निगलने या मुँह पूरी तरह खोलने में तकलीफ़",
      "15–20 मिनट दबाने के बाद भी न रुकने वाला खून, या रात भर जगाने वाला दर्द",
    ],
  },
  as: {
    disclaimer:
      "Smile Saathi-য়ে কেৱল সাধাৰণ তথ্যহে দিয়ে — ই কোনো ৰোগ নিৰ্ণয় (diagnosis) নহয় আৰু দাঁতৰ সমস্যা নাই বুলি ক’ব নোৱাৰে। প্ৰকৃত কাৰণ কেৱল ক্লিনিকত পৰীক্ষা (আৰু প্ৰয়োজন হ’লে X-ray) কৰিলেহে জানিব পাৰি।",
    aiOffNote:
      "AI সহায়কটো এতিয়া চলি থকা নাই, সেয়েহে এনেকুৱা প্ৰশ্নৰ বাবে এয়া আমাৰ ক্লিনিকৰ সাধাৰণ পৰামৰ্শ।",
    emergencySummary:
      "এয়া জৰুৰীকালীন (emergency) অৱস্থা যেন লাগিছে। অনলাইন উত্তৰৰ বাবে ৰৈ নাথাকিব — তৎক্ষণাত ওচৰৰ চিকিৎসালয়ৰ emergency বিভাগলৈ যাওক, বা ক্লিনিকলৈ +91 93876 01866 নম্বৰত তৎক্ষণাত ফোন কৰক।",
    emergencyHomeCare: [
      "তৎক্ষণাত ওচৰৰ চিকিৎসালয়ৰ emergency বিভাগলৈ যাওক, বিশেষকৈ উশাহ লোৱাত বা গিলিবলৈ অসুবিধা হ’লে, ফুলা চকু বা ডিঙিলৈ বিয়পিলে, ফুলাৰ সৈতে জ্বৰ হ’লে, বা মুখ মেলিব নোৱাৰিলে।",
      "শৰীৰ বেয়া লাগিলে নিজে গাড়ী নচলাব — কাৰোবাক লগত লৈ যাওক।",
      "ফুলা মুখত গৰম সেক নিদিব আৰু নিজে antibiotic আৰম্ভ নকৰিব।",
    ],
    traumaHomeCare: [
      "স্থায়ী দাঁত সৰি গ’লে ওপৰৰ বগা অংশটোত ধৰক, ঘঁহি নোধোৱাকৈ লাহেকৈ ধুই আগৰ ঠাইত বহুৱাবলৈ চেষ্টা কৰক; নোৱাৰিলে গাখীৰত ৰাখক।",
      "30–60 মিনিটৰ ভিতৰত দন্ত চিকিৎসক বা চিকিৎসালয়ৰ emergency পাওকগৈ — দাঁতটো বচাব পাৰি নে নাই সেয়া খৰতকীয়া হোৱাৰ ওপৰত নিৰ্ভৰ কৰে।",
      "তেজ বন্ধ কৰিবলৈ পৰিষ্কাৰ কাপোৰ লাহেকৈ হেঁচি ধৰক আৰু গালৰ বাহিৰত ঠাণ্ডা পট্টি দিয়ক।",
    ],
    bleedingHomeCare: [
      "তেজ ওলোৱা ঠাইত পৰিষ্কাৰ ভাঁজ কৰা কাপোৰ বা gauze ৰাখি 15–20 মিনিট জোৰেৰে হেঁচি ধৰক, মাজতে বাৰে বাৰে নাচাব।",
      "পোন হৈ বহক; থু পেলোৱা, জোৰেৰে কুলি কৰা, গৰম খাদ্য আৰু straw এৰক।",
      "20 মিনিট হেঁচি ধৰাৰ পাছতো তেজ কম নহ’লে তৎক্ষণাত চিকিৎসালয়ৰ emergency লৈ যাওক।",
    ],
    urgencyNote: {
      emergency: "ইয়াক emergency বুলি ধৰক — তৎক্ষণাত চিকিৎসাৰ বাবে যাওক।",
      urgent: "ইয়াক আজিয়েই, বা বেছিতকৈ বেছি 24 ঘণ্টাৰ ভিতৰত দেখুৱাব লাগে।",
      soon: "অহা কেইদিনমানৰ ভিতৰত দন্ত চিকিৎসকৰ সময় লওক; বাঢ়িলে আৰু সোনকালে যাওক।",
      routine: "এয়া সাধাৰণতে emergency নহয়, কিন্তু পৰৱৰ্তী পৰীক্ষাত নিশ্চয় দেখুৱাব — লক্ষণ সলনি হ’লে সোনকালে যাওক।",
    },
    seeDentist: {
      emergency:
        "তৎক্ষণাত ওচৰৰ চিকিৎসালয়ৰ emergency লৈ যাওক। Khetan Dental Care-লৈ +91 93876 01866 নম্বৰতো ফোন কৰিব পাৰে (প্ৰতিদিনে খোলা, পুৱা 10:00 – সন্ধিয়া 7:00)।",
      urgent:
        "অনুগ্ৰহ কৰি আজিয়েই দন্ত চিকিৎসকক দেখুৱাওক। Khetan Dental Care প্ৰতিদিনে পুৱা 10:00 – সন্ধিয়া 7:00 খোলা থাকে — +91 93876 01866 নম্বৰত ফোন/WhatsApp কৰক বা তলত বুক কৰক।",
      soon: "অহা কেইদিনমানত appointment লওক যাতে Dr. Prachi Khetan-এ দাঁতটো পৰীক্ষা কৰিব পাৰে আৰু প্ৰয়োজন হ’লে X-ray ল’ব পাৰে। ফোন/WhatsApp: +91 93876 01866।",
      routine:
        "পৰৱৰ্তী পৰীক্ষাত এই কথা উল্লেখ কৰক, বা অসুবিধা থাকি গ’লে appointment লওক। ফোন/WhatsApp: +91 93876 01866।",
    },
    homeCare: [
      "কুহুমীয়া নিমখ পানীৰে (এগিলাচ গৰম পানীত আধা চামুচ নিমখ) দিনত 2–3 বাৰ লাহেকৈ কুলি কৰক।",
      "কোমল brush আৰু fluoride toothpaste-ৰে দিনত দুবাৰ brush কৰক; বিষ থকা ঠাইত জোৰ নিদিব।",
      "অতি গৰম, ঠাণ্ডা, মিঠা, আঠালতীয়া বা টান খাদ্য নাখাব আৰু এতিয়া আনফালে চোবাওক।",
      "দাঁত বা আলুত aspirin, বেছি লং তেল, গৰম সেক বা ঘৰুৱা উপায় পোনপটীয়াকৈ নলগাব, আৰু দন্ত চিকিৎসকৰ পৰামৰ্শ নোহোৱাকৈ antibiotic আৰম্ভ নকৰিব।",
    ],
    redFlags: [
      "মুখ, চকু বা ডিঙি ফুলা, বা খৰকৈ বিয়পি যোৱা ফুলা",
      "দাঁতৰ বিষ বা ফুলাৰ সৈতে জ্বৰ",
      "উশাহ লোৱাত, গিলিবলৈ বা মুখ সম্পূৰ্ণকৈ মেলিবলৈ অসুবিধা",
      "15–20 মিনিট হেঁচি ধৰাৰ পাছতো বন্ধ নোহোৱা তেজ, বা গোটেই ৰাতি শুব নিদিয়া বিষ",
    ],
  },
};

const TOPIC_CONTENT: Record<
  Topic,
  Record<Lang, { summary: string; causes: string[]; tip: string }>
> = {
  pain: {
    en: {
      summary: "Tooth pain usually means something inside or around the tooth needs attention — it rarely settles permanently on its own.",
      causes: ["Deep decay (cavity) reaching close to the nerve", "Inflammation or infection of the tooth nerve (pulp)", "A cracked tooth, leaking old filling, or gum infection around the tooth"],
      tip: "Note what triggers it — hot, cold, sweet, biting, or lying down — and tell the dentist; that pattern helps pinpoint the cause.",
    },
    hi: {
      summary: "दाँत दर्द का मतलब आमतौर पर होता है कि दाँत के अंदर या आस-पास कुछ ध्यान माँग रहा है — यह अपने आप स्थायी रूप से ठीक होना मुश्किल है।",
      causes: ["गहरी सड़न (cavity) जो नस के पास पहुँच गई हो", "दाँत की नस (pulp) में सूजन या संक्रमण", "टूटा दाँत, पुरानी filling का रिसाव, या दाँत के आस-पास मसूड़े का संक्रमण"],
      tip: "ध्यान दें कि दर्द किससे बढ़ता है — गर्म, ठंडा, मीठा, चबाना या लेटना — और दंत चिकित्सक को बताएँ; इससे कारण समझने में मदद मिलती है।",
    },
    as: {
      summary: "দাঁতৰ বিষ মানে সাধাৰণতে দাঁতৰ ভিতৰত বা চাৰিওফালে কিবা এটাই মনোযোগ বিচাৰিছে — ই নিজে নিজে স্থায়ীভাৱে ভাল হোৱাটো কঠিন।",
      causes: ["স্নায়ুৰ ওচৰ পোৱা গভীৰ পচন (cavity)", "দাঁতৰ স্নায়ু (pulp)ত ফুলা বা সংক্ৰমণ", "ভঙা দাঁত, পুৰণি filling-ৰ পৰা লিক, বা দাঁতৰ চাৰিওফালে আলুৰ সংক্ৰমণ"],
      tip: "বিষ কিহত বাঢ়ে লক্ষ্য কৰক — গৰম, ঠাণ্ডা, মিঠা, চোবোৱা নে শোৱা — আৰু দন্ত চিকিৎসকক কওক; ই কাৰণ বুজাত সহায় কৰে।",
    },
  },
  swelling: {
    en: {
      summary: "Swelling near a tooth or on the gum often points to an infection (abscess) that needs prompt dental treatment — home care alone will not clear it.",
      causes: ["Tooth abscess from deep decay or a dead nerve", "Gum infection around a partially erupted wisdom tooth", "Infected gum pocket or a pimple-like boil on the gum"],
      tip: "A cold pack on the cheek for 10 minutes at a time can ease discomfort; never apply heat to the swelling.",
    },
    hi: {
      summary: "दाँत के पास या मसूड़े पर सूजन अक्सर संक्रमण (abscess) की ओर इशारा करती है, जिसके लिए जल्द दंत इलाज ज़रूरी है — सिर्फ़ घरेलू देखभाल से यह ठीक नहीं होगा।",
      causes: ["गहरी सड़न या मरी हुई नस से बना दाँत का abscess", "आधे निकले अकल दाँत के आस-पास मसूड़े का संक्रमण", "संक्रमित मसूड़े की जेब या मसूड़े पर फुंसी जैसा फोड़ा"],
      tip: "गाल पर 10 मिनट के लिए ठंडी पट्टी आराम दे सकती है; सूजन पर गर्म सेंक बिल्कुल न करें।",
    },
    as: {
      summary: "দাঁতৰ ওচৰত বা আলুত ফুলা মানে প্ৰায়ে সংক্ৰমণ (abscess), যাৰ বাবে সোনকালে দন্ত চিকিৎসা প্ৰয়োজন — কেৱল ঘৰুৱা যত্নে ই ভাল নহয়।",
      causes: ["গভীৰ পচন বা মৰা স্নায়ুৰ পৰা হোৱা দাঁতৰ abscess", "আধা ওলোৱা আকল দাঁতৰ চাৰিওফালে আলুৰ সংক্ৰমণ", "সংক্ৰমিত আলুৰ পকেট বা আলুত ফোঁহাৰ দৰে ফুলা"],
      tip: "গালত 10 মিনিটকৈ ঠাণ্ডা পট্টি দিলে আৰাম পাব পাৰে; ফুলাত গৰম সেক কেতিয়াও নিদিব।",
    },
  },
  bleedingGums: {
    en: {
      summary: "Gums that bleed on brushing are usually inflamed, most often from plaque and tartar build-up — it is a sign to get a cleaning and check-up, not to stop brushing.",
      causes: ["Gingivitis from plaque/tartar along the gumline", "Brushing too hard or a worn-out brush", "Hormonal changes, vitamin deficiency, or medicines that thin the blood (tell the dentist if you take any)"],
      tip: "Keep brushing gently twice a day and clean between teeth; bleeding that continues beyond 1–2 weeks of good care needs a dental visit.",
    },
    hi: {
      summary: "brush करते समय मसूड़ों से खून आना आमतौर पर सूजन का संकेत है, ज़्यादातर plaque और tartar जमा होने से — यह सफ़ाई और जाँच कराने का संकेत है, brush बंद करने का नहीं।",
      causes: ["मसूड़े की रेखा पर plaque/tartar से gingivitis", "बहुत ज़ोर से brush करना या घिसा हुआ brush", "हार्मोन बदलाव, vitamin की कमी, या खून पतला करने वाली दवाएँ (कोई दवा लेते हों तो दंत चिकित्सक को बताएँ)"],
      tip: "दिन में दो बार हल्के से brush जारी रखें और दाँतों के बीच साफ़ करें; अच्छी देखभाल के 1–2 हफ़्ते बाद भी खून आए तो दंत चिकित्सक को दिखाएँ।",
    },
    as: {
      summary: "brush কৰোঁতে আলুৰ পৰা তেজ ওলোৱা সাধাৰণতে ফুলাৰ লক্ষণ, বেছিভাগ plaque আৰু tartar জমা হোৱাৰ বাবে — এয়া চাফা আৰু পৰীক্ষা কৰোৱাৰ সংকেত, brush বন্ধ কৰাৰ নহয়।",
      causes: ["আলুৰ কাষত plaque/tartar-ৰ পৰা gingivitis", "বেছি জোৰেৰে brush কৰা বা পুৰণি brush", "হৰম’নৰ পৰিৱৰ্তন, vitamin-ৰ অভাৱ, বা তেজ পাতল কৰা ঔষধ (ঔষধ খাই থাকিলে দন্ত চিকিৎসকক কওক)"],
      tip: "দিনত দুবাৰ লাহেকৈ brush কৰি থাকক আৰু দাঁতৰ মাজবোৰ চাফা কৰক; ভাল যত্নৰ 1–2 সপ্তাহৰ পাছতো তেজ ওলাই থাকিলে দন্ত চিকিৎসকক দেখুৱাওক।",
    },
  },
  sensitivity: {
    en: {
      summary: "Brief sensitivity to cold, hot, or sweet things is common and often manageable, but sensitivity that lingers or sharpens can signal decay or a nerve problem.",
      causes: ["Worn enamel or receded gums exposing the tooth root", "Early decay, a leaking filling, or a small crack", "Recent cleaning/whitening, or grinding teeth at night"],
      tip: "A sensitivity toothpaste used twice daily for 2–4 weeks often helps; if pain lingers more than ~30 seconds after cold, get it checked.",
    },
    hi: {
      summary: "ठंडा, गर्म या मीठा खाने पर थोड़ी देर की झनझनाहट आम है और अक्सर संभल जाती है, लेकिन देर तक रहने या तेज़ होने वाली झनझनाहट सड़न या नस की समस्या का संकेत हो सकती है।",
      causes: ["घिसा enamel या पीछे हटा मसूड़ा जिससे दाँत की जड़ खुल गई हो", "शुरुआती सड़न, रिसती filling, या छोटी दरार", "हाल की सफ़ाई/whitening, या रात में दाँत पीसना"],
      tip: "Sensitivity toothpaste दिन में दो बार 2–4 हफ़्ते इस्तेमाल करने से अक्सर मदद मिलती है; ठंडे के बाद दर्द ~30 सेकंड से ज़्यादा रहे तो जाँच कराएँ।",
    },
    as: {
      summary: "ঠাণ্ডা, গৰম বা মিঠা খালে অলপ সময়ৰ শিৰশিৰনি সাধাৰণ আৰু প্ৰায়ে নিয়ন্ত্ৰণ কৰিব পাৰি, কিন্তু বেছি সময় থকা বা তীব্ৰ হোৱা শিৰশিৰনি পচন বা স্নায়ুৰ সমস্যাৰ সংকেত হ’ব পাৰে।",
      causes: ["ক্ষয় হোৱা enamel বা পিছলৈ যোৱা আলুৰ বাবে দাঁতৰ শিপা ওলাই পৰা", "আৰম্ভণিৰ পচন, লিক হোৱা filling, বা সৰু ফাট", "শেহতীয়া চাফা/whitening, বা ৰাতি দাঁত কামোৰা"],
      tip: "Sensitivity toothpaste দিনত দুবাৰকৈ 2–4 সপ্তাহ ব্যৱহাৰ কৰিলে প্ৰায়ে সহায় হয়; ঠাণ্ডাৰ পাছত বিষ ~30 ছেকেণ্ডতকৈ বেছি থাকিলে পৰীক্ষা কৰাওক।",
    },
  },
  wisdom: {
    en: {
      summary: "Wisdom teeth often cause trouble while erupting or when there is not enough space — only an examination and usually an X-ray can say whether yours can stay or should come out.",
      causes: ["Gum flap over a partially erupted wisdom tooth trapping food and bacteria", "Wisdom tooth angled against the neighbouring tooth (impaction)", "Decay in the wisdom tooth or the tooth in front of it, hard to clean at the back"],
      tip: "Warm salt-water rinses and gentle brushing around the back tooth help meanwhile; repeated swelling or pain is a reason to plan removal.",
    },
    hi: {
      summary: "अकल दाँत निकलते समय या जगह कम होने पर अक्सर तकलीफ़ देते हैं — आपका दाँत रह सकता है या निकालना होगा, यह केवल जाँच और आमतौर पर X-ray से पता चलता है।",
      causes: ["आधे निकले अकल दाँत पर मसूड़े की परत में खाना और कीटाणु फँसना", "अकल दाँत का पड़ोसी दाँत की ओर झुका होना (impaction)", "अकल दाँत या उसके आगे वाले दाँत में सड़न, पीछे सफ़ाई मुश्किल होने से"],
      tip: "इस बीच गुनगुने नमक पानी का कुल्ला और पीछे वाले दाँत के आस-पास हल्का brush मदद करता है; बार-बार सूजन या दर्द हो तो निकालने की योजना बनाएँ।",
    },
    as: {
      summary: "আকল দাঁতে ওলাওঁতে বা ঠাই কম হ’লে প্ৰায়ে অসুবিধা দিয়ে — আপোনাৰ দাঁতটো থাকিব পাৰে নে উলিয়াব লাগিব, সেয়া কেৱল পৰীক্ষা আৰু সাধাৰণতে X-ray-ৰেহে ক’ব পাৰি।",
      causes: ["আধা ওলোৱা আকল দাঁতৰ ওপৰত আলুৰ আৱৰণত খাদ্য আৰু বীজাণু আৱদ্ধ হোৱা", "আকল দাঁত কাষৰ দাঁতৰ ফালে হেলনীয়া হোৱা (impaction)", "আকল দাঁত বা তাৰ আগৰ দাঁতত পচন, পিছফালে চাফা কৰা কঠিন বাবে"],
      tip: "ইতিমধ্যে কুহুমীয়া নিমখ পানীৰ কুলি আৰু পিছৰ দাঁতৰ চাৰিওফালে লাহেকৈ brush কৰিলে সহায় হয়; বাৰে বাৰে ফুলা বা বিষ হ’লে উলিওৱাৰ পৰিকল্পনা কৰক।",
    },
  },
  cavity: {
    en: {
      summary: "A hole, dark spot, or food getting stuck usually means decay — cavities do not heal on their own, and earlier fillings are smaller, cheaper, and less painful.",
      causes: ["Tooth decay from plaque bacteria and frequent sugar/acid exposure", "An old filling that has leaked or broken, letting decay start underneath", "Dry mouth or frequent snacking increasing acid attacks"],
      tip: "Keep the area clean, avoid sticky sweets, and do not poke the hole with sharp objects; a temporary filling material from a pharmacy is only a stopgap until your visit.",
    },
    hi: {
      summary: "दाँत में गड्ढा, काला धब्बा या खाना फँसना आमतौर पर सड़न का संकेत है — cavity अपने आप ठीक नहीं होती, और जल्दी कराई filling छोटी, सस्ती और कम दर्द वाली होती है।",
      causes: ["plaque के कीटाणुओं और बार-बार मीठा/अम्ल खाने से दाँत की सड़न", "पुरानी filling का रिसाव या टूटना, जिससे नीचे सड़न शुरू हो गई हो", "मुँह सूखना या बार-बार खाना, जिससे अम्ल का असर बढ़ता है"],
      tip: "जगह साफ़ रखें, चिपचिपी मिठाई से बचें और गड्ढे में नुकीली चीज़ न डालें; pharmacy की temporary filling केवल मुलाक़ात तक का अस्थायी उपाय है।",
    },
    as: {
      summary: "দাঁতত গাঁত, ক’লা দাগ বা খাদ্য আৱদ্ধ হোৱা সাধাৰণতে পচনৰ সংকেত — cavity নিজে ভাল নহয়, আৰু সোনকালে কৰা filling সৰু, সস্তা আৰু কম বিষৰ হয়।",
      causes: ["plaque-ৰ বীজাণু আৰু বাৰে বাৰে মিঠা/এচিড খোৱাৰ বাবে দাঁতৰ পচন", "পুৰণি filling লিক বা ভঙা, যাৰ তলত পচন আৰম্ভ হৈছে", "মুখ শুকান হোৱা বা বাৰে বাৰে খোৱা, যাৰ বাবে এচিডৰ আক্ৰমণ বাঢ়ে"],
      tip: "ঠাইখিনি চাফা ৰাখক, আঠালতীয়া মিঠাই এৰক আৰু গাঁতত জোঙা বস্তু নুসুমুৱাব; pharmacy-ৰ temporary filling কেৱল সাক্ষাৎলৈকে অস্থায়ী উপায়।",
    },
  },
  looseBroken: {
    en: {
      summary: "A loose, chipped, or broken tooth needs a prompt examination — the right treatment depends on how deep the damage goes, which only an in-person check (often with X-ray) can tell.",
      causes: ["Gum disease weakening the bone that holds the tooth", "A crack or break from biting something hard, grinding, or an old large filling", "Injury or a blow to the tooth, sometimes days earlier"],
      tip: "Avoid biting on that tooth, keep any broken piece, and note if the bite feels different or the tooth changes colour — tell the dentist.",
    },
    hi: {
      summary: "ढीले, टूटे या चिपके दाँत की जल्द जाँच ज़रूरी है — सही इलाज नुकसान की गहराई पर निर्भर करता है, जो केवल क्लीनिक जाँच (अक्सर X-ray सहित) से पता चलता है।",
      causes: ["मसूड़े की बीमारी से दाँत को पकड़ने वाली हड्डी कमज़ोर होना", "सख्त चीज़ चबाने, दाँत पीसने या पुरानी बड़ी filling से दरार/टूट", "दाँत पर चोट, कभी-कभी कुछ दिन पहले लगी हुई"],
      tip: "उस दाँत से न चबाएँ, टूटा टुकड़ा संभालकर रखें, और काटने में फ़र्क या दाँत का रंग बदलना नोट करके दंत चिकित्सक को बताएँ।",
    },
    as: {
      summary: "লৰচৰ কৰা, ভঙা বা চিপ যোৱা দাঁতৰ সোনকালে পৰীক্ষা প্ৰয়োজন — সঠিক চিকিৎসা ক্ষতি কিমান গভীৰ তাৰ ওপৰত নিৰ্ভৰ কৰে, যিটো কেৱল ক্লিনিক পৰীক্ষা (প্ৰায়ে X-ray সহ)ৰেহে জানিব পাৰি।",
      causes: ["আলুৰ ৰোগৰ বাবে দাঁত ধৰি ৰখা হাড় দুৰ্বল হোৱা", "টান বস্তু চোবোৱা, দাঁত কামোৰা বা পুৰণি ডাঙৰ filling-ৰ বাবে ফাট/ভঙা", "দাঁতত আঘাত, কেতিয়াবা কেইদিনমান আগতে লগা"],
      tip: "সেই দাঁতেৰে নচোবাব, ভঙা টুকুৰাটো ৰাখক, আৰু কামোৰাত পাৰ্থক্য বা দাঁতৰ ৰং সলনি হোৱা লক্ষ্য কৰি দন্ত চিকিৎসকক কওক।",
    },
  },
  badBreath: {
    en: {
      summary: "Persistent bad breath most often comes from the mouth itself — tongue coating, gum disease, decay, or dry mouth — and a dental check-up usually finds the cause.",
      causes: ["Bacteria on the tongue and between teeth producing odour", "Gum disease, decay, or food trapped around a broken tooth/filling", "Dry mouth, mouth breathing, tobacco, or sometimes stomach/sinus issues"],
      tip: "Brush twice daily including gently cleaning the tongue, clean between teeth, and drink enough water; mouthwash only masks the smell for a short while.",
    },
    hi: {
      summary: "लगातार मुँह की बदबू ज़्यादातर मुँह से ही आती है — जीभ की परत, मसूड़े की बीमारी, सड़न या मुँह सूखना — और दंत जाँच से आमतौर पर कारण मिल जाता है।",
      causes: ["जीभ पर और दाँतों के बीच कीटाणुओं से गंध बनना", "मसूड़े की बीमारी, सड़न, या टूटे दाँत/filling के आस-पास फँसा खाना", "मुँह सूखना, मुँह से साँस लेना, तंबाकू, या कभी-कभी पेट/साइनस की समस्या"],
      tip: "दिन में दो बार brush करें, जीभ भी हल्के से साफ़ करें, दाँतों के बीच सफ़ाई करें और पर्याप्त पानी पिएँ; mouthwash गंध को थोड़ी देर ही छिपाता है।",
    },
    as: {
      summary: "অবিৰত মুখৰ গোন্ধ বেছিভাগ মুখৰ পৰাই আহে — জিভাৰ আৱৰণ, আলুৰ ৰোগ, পচন বা মুখ শুকান হোৱা — আৰু দন্ত পৰীক্ষাত সাধাৰণতে কাৰণ পোৱা যায়।",
      causes: ["জিভাত আৰু দাঁতৰ মাজত বীজাণুৰ পৰা গোন্ধ হোৱা", "আলুৰ ৰোগ, পচন, বা ভঙা দাঁত/filling-ৰ চাৰিওফালে আৱদ্ধ খাদ্য", "মুখ শুকান হোৱা, মুখেৰে উশাহ লোৱা, ধঁপাত, বা কেতিয়াবা পেট/ছাইনাছৰ সমস্যা"],
      tip: "দিনত দুবাৰ brush কৰক, জিভাখনো লাহেকৈ চাফা কৰক, দাঁতৰ মাজবোৰ চাফা কৰক আৰু পৰ্যাপ্ত পানী খাওক; mouthwash-এ গোন্ধ অলপ সময়হে লুকুৱায়।",
    },
  },
  child: {
    en: {
      summary: "Children's teeth need the same prompt care as adults' — milk teeth hold space for permanent teeth and pain or swelling in a child should never be left to 'fall out on its own'.",
      causes: ["Decay in milk teeth, often from frequent sweets, juices, or bedtime milk", "Erupting permanent teeth or a loose milk tooth", "Injury from a fall, or gum swelling around an erupting tooth"],
      tip: "Brush twice daily with a pea-sized amount of fluoride toothpaste (a smear for under-3s) and avoid putting a child to sleep with a milk/juice bottle.",
    },
    hi: {
      summary: "बच्चों के दाँतों को भी बड़ों जितनी ही जल्द देखभाल चाहिए — दूध के दाँत स्थायी दाँतों के लिए जगह बनाए रखते हैं और बच्चे के दर्द या सूजन को 'अपने आप गिर जाएगा' सोचकर नहीं छोड़ना चाहिए।",
      causes: ["दूध के दाँतों में सड़न, अक्सर बार-बार मिठाई, juice या सोते समय दूध से", "निकलते स्थायी दाँत या ढीला दूध का दाँत", "गिरने से चोट, या निकलते दाँत के आस-पास मसूड़े की सूजन"],
      tip: "मटर के दाने जितना fluoride toothpaste लेकर दिन में दो बार brush कराएँ (3 साल से छोटे के लिए हल्की परत) और बच्चे को दूध/juice की बोतल के साथ न सुलाएँ।",
    },
    as: {
      summary: "শিশুৰ দাঁতকো ডাঙৰৰ দৰেই সোনকালে যত্ন লাগে — দুধ দাঁতে স্থায়ী দাঁতৰ বাবে ঠাই ৰাখে আৰু শিশুৰ বিষ বা ফুলাক 'নিজে সৰি যাব' বুলি এৰিব নালাগে।",
      causes: ["দুধ দাঁতত পচন, প্ৰায়ে বাৰে বাৰে মিঠাই, juice বা শোৱাৰ সময়ত গাখীৰৰ বাবে", "ওলাই থকা স্থায়ী দাঁত বা লৰচৰ কৰা দুধ দাঁত", "পৰি আঘাত পোৱা, বা ওলাই থকা দাঁতৰ চাৰিওফালে আলু ফুলা"],
      tip: "মটৰৰ দানাৰ সমান fluoride toothpaste লৈ দিনত দুবাৰ brush কৰাওক (3 বছৰৰ তলৰ বাবে পাতল আৱৰণ) আৰু শিশুক গাখীৰ/juice-ৰ বটল লৈ শুবলৈ নিদিব।",
    },
  },
  general: {
    en: {
      summary: "Thanks for asking. Without examining your teeth it is not possible to say exactly what is going on, but the guidance below covers the safe next steps for most dental doubts.",
      causes: ["Many dental symptoms overlap — decay, gum problems, sensitivity, and bite issues can feel similar", "Only an in-person examination (and an X-ray if needed) can confirm the cause"],
      tip: "If you can, note when it started, what makes it better or worse, and whether there is pain, swelling, bleeding, or fever — and share that with the dentist.",
    },
    hi: {
      summary: "पूछने के लिए धन्यवाद। आपके दाँत देखे बिना ठीक-ठीक कहना संभव नहीं है, लेकिन नीचे की सलाह ज़्यादातर दाँत संबंधी सवालों के लिए सुरक्षित अगले कदम बताती है।",
      causes: ["कई दाँत लक्षण मिलते-जुलते होते हैं — सड़न, मसूड़े की समस्या, झनझनाहट और काटने की समस्या एक जैसी लग सकती हैं", "कारण केवल क्लीनिक जाँच (और ज़रूरत हो तो X-ray) से ही पक्का हो सकता है"],
      tip: "हो सके तो नोट करें कि यह कब शुरू हुआ, किससे बढ़ता-घटता है, और दर्द, सूजन, खून या बुखार है या नहीं — और यह दंत चिकित्सक को बताएँ।",
    },
    as: {
      summary: "সোধাৰ বাবে ধন্যবাদ। আপোনাৰ দাঁত নোচোৱাকৈ ঠিককৈ ক’ব নোৱাৰি, কিন্তু তলৰ পৰামৰ্শই বেছিভাগ দাঁত সম্পৰ্কীয় প্ৰশ্নৰ বাবে নিৰাপদ পৰৱৰ্তী পদক্ষেপ দিয়ে।",
      causes: ["বহু দাঁতৰ লক্ষণ মিলি থাকে — পচন, আলুৰ সমস্যা, শিৰশিৰনি আৰু কামোৰাৰ সমস্যা একে যেন লাগিব পাৰে", "কাৰণ কেৱল ক্লিনিক পৰীক্ষা (আৰু প্ৰয়োজন হ’লে X-ray)ৰেহে নিশ্চিত হ’ব পাৰি"],
      tip: "পাৰিলে লক্ষ্য কৰক কেতিয়া আৰম্ভ হ’ল, কিহত বাঢ়ে-কমে, আৰু বিষ, ফুলা, তেজ বা জ্বৰ আছে নে নাই — আৰু সেয়া দন্ত চিকিৎসকক কওক।",
    },
  },
};

function buildFallback(
  lang: Lang,
  topic: Topic,
  urgency: Urgency,
  emergency: EmergencyKind,
  includeAiOffNote: boolean
): SmileSaathiResult {
  const s = STR[lang];
  if (emergency) {
    return {
      mode: "fallback",
      language: lang,
      urgency: "emergency",
      summary: s.emergencySummary,
      possibleCauses: [],
      urgencyNote: s.urgencyNote.emergency,
      homeCare:
        emergency === "trauma"
          ? s.traumaHomeCare
          : emergency === "bleeding"
            ? s.bleedingHomeCare
            : s.emergencyHomeCare,
      seeDentist: s.seeDentist.emergency,
      redFlags: s.redFlags,
      disclaimer: s.disclaimer,
    };
  }
  const content = TOPIC_CONTENT[topic][lang];
  return {
    mode: "fallback",
    language: lang,
    urgency,
    summary: includeAiOffNote ? `${s.aiOffNote} ${content.summary}` : content.summary,
    possibleCauses: content.causes,
    urgencyNote: s.urgencyNote[urgency],
    homeCare: [...s.homeCare, content.tip],
    seeDentist: s.seeDentist[urgency],
    redFlags: s.redFlags,
    disclaimer: s.disclaimer,
  };
}

/* ------------------------------------------------------------------ */
/* Groq AI path (same endpoint / key / model-env pattern as X-ray)     */
/* ------------------------------------------------------------------ */

function extractJsonObject(text: string): Record<string, any> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

const LANG_NAME: Record<Lang, string> = {
  en: "simple, clear English",
  hi: "Hindi (Devanagari script)",
  as: "Assamese (Assamese script)",
};


/** v18: reject mixed-script AI answers (fall back to built-in guidance). */
function validateScript(texts: string[], lang: Lang, roman: boolean): boolean {
  const all = texts.join(" ");
  const deva = (all.match(/[\u0900-\u097F]/g) || []).length;
  const beng = (all.match(/[\u0980-\u09FF]/g) || []).length;
  const latinWords = all.match(/[A-Za-z]{2,}/g) || [];
  const allow = new Set(["smile","saathi","khetan","dental","care","prachi","whatsapp","ray","brush","fluoride","toothpaste","plaque","tartar","cavity","pulp","abscess","gingivitis","mouthwash","appointment","emergency","diagnosis","pharmacy","juice","impaction","dr","bds","am","pm"]);
  const latinBad = latinWords.filter((w) => !allow.has(w.toLowerCase()));
  if (roman) return deva === 0 && beng === 0;
  if (lang === "en") return deva === 0 && beng === 0;
  if (lang === "hi") return beng === 0 && deva > 20 && latinBad.length <= 3;
  return deva === 0 && beng > 20 && latinBad.length <= 3; // as
}
const ROMAN_STR: Record<string, { disclaimer: string; urgencyNote: Record<Urgency, string>; seeDentist: Record<Urgency, string> }> = {
  hi: {
    disclaimer: "Yeh sirf aam jaankari hai, diagnosis nahi. Sahi jaanch ke liye dentist ko dikhayein.",
    urgencyNote: { routine: "Agli routine jaanch mein dikhayein.", soon: "Kuchh dinon ke andar dentist ko dikhayein.", urgent: "Aaj hi dentist ko dikhayein.", emergency: "Turant emergency ilaaj ke liye jayein." },
    seeDentist: { routine: "Agli check-up par Khetan Dental Care mein dikhayein (+91 93876 01866).", soon: "Kuchh dinon mein Khetan Dental Care aayein (+91 93876 01866).", urgent: "Aaj hi Khetan Dental Care ko call/WhatsApp karein (+91 93876 01866).", emergency: "Turant nazdeeki emergency / Khetan Dental Care se sampark karein (+91 93876 01866)." },
  },
  as: {
    disclaimer: "Eitu kebol sadharan totthyo, diagnosis nohoy. Thik porikkhar babe dentistok dekhuwaok.",
    urgencyNote: { routine: "Poroborti routine porikkhat dekhuwaok.", soon: "Keidinmanor bhitorot dentistok dekhuwaok.", urgent: "Aji-e dentistok dekhuwaok.", emergency: "Tatkalin emergency chikitsar babe jaok." },
    seeDentist: { routine: "Poroborti check-up-ot Khetan Dental Care-ot dekhuwaok (+91 93876 01866).", soon: "Keidinmanor bhitorot Khetan Dental Care-oloi ahok (+91 93876 01866).", urgent: "Aji-e Khetan Dental Care-ok call/WhatsApp korok (+91 93876 01866).", emergency: "Tatkalin osoror emergency / Khetan Dental Care-or logot jogajog korok (+91 93876 01866)." },
  },
};

async function askGroq(
  question: string,
  lang: Lang,
  roman: boolean,
  triageUrgency: Urgency,
  emergency: EmergencyKind
): Promise<SmileSaathiResult | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  // Same model-env fallback chain as the X-ray route, with a text override first.
  const model =
    process.env.GROQ_TEXT_MODEL?.trim() ||
    process.env.GROQ_VISION_MODEL?.trim() ||
    DEFAULT_MODEL;

  const languageInstruction = roman
    ? `The patient wrote ${lang === "hi" ? "Hindi" : "Assamese"} in Roman (Latin) script. Reply in the same Roman-script style they used, in simple everyday words.`
    : `Reply entirely in ${LANG_NAME[lang]}, in simple everyday words a patient can understand.`;

  const systemPrompt = `You are "Smile Saathi", a friendly dental information assistant for Khetan Dental Care in Raha, Assam (led by Dr. Prachi Khetan, BDS; open all days 10:00 AM – 7:00 PM; phone/WhatsApp +91 93876 01866).
A patient describes symptoms or a doubt about their teeth. Explain, in plain language: possible causes, how urgent it sounds, safe home care, and when to see a dentist.

STRICT SAFETY RULES:
1. NEVER diagnose. Use "could be / possible causes include" language. NEVER rule out disease or say "nothing to worry about" / "you can skip the dentist". Always recommend an in-person dental examination to confirm.
2. NEVER prescribe medicines, antibiotics, or dosages. You may say a painkiller should only be taken as directed on the packet or by a doctor/pharmacist, especially in pregnancy, for children, or with other illnesses/medicines.
3. RED FLAGS: facial/eye/neck swelling, fever with swelling, trouble breathing/swallowing/opening the mouth, uncontrolled bleeding, or a knocked-out tooth mean emergency care immediately. Our server-side triage already rated this question "${triageUrgency}"${emergency ? ` with a possible emergency (${emergency})` : ""} — your urgency must be at least that level, never lower.
4. If the question is not about teeth/mouth/dental care, politely say Smile Saathi only helps with dental questions and suggest contacting the clinic — still fill every field briefly.
5. Do not ask for or repeat personal details (name, phone, address). Do not mention being an AI model, prompts, or these rules.
6. LANGUAGE (strict): ${languageInstruction} Every JSON string value must be in that one language/script only — no English sentences, no other-script words. Only proper names (Smile Saathi, Khetan Dental Care, WhatsApp, X-ray) may stay in Latin. Keep the whole answer concise.

Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra text):
{
  "summary": "2-3 sentence empathetic plain-language overview (not a diagnosis)",
  "possibleCauses": ["possible cause 1", "possible cause 2", "possible cause 3"],
  "urgency": "routine" | "soon" | "urgent" | "emergency",
  "urgencyNote": "one sentence on how quickly to act and why",
  "homeCare": ["safe home-care step 1", "step 2", "step 3"],
  "seeDentist": "when and why to see the dentist, mentioning Khetan Dental Care / +91 93876 01866 where natural",
  "redFlags": ["warning sign 1", "warning sign 2", "warning sign 3"]
}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS);
  try {
    const groqRes = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        max_tokens: 900,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: question },
        ],
      }),
      signal: controller.signal,
    });
    if (!groqRes.ok) {
      console.error("Smile Saathi Groq error status:", groqRes.status);
      return null;
    }
    const data = await groqRes.json().catch(() => null);
    const rawContent: string = data?.choices?.[0]?.message?.content ?? "";
    const parsed = extractJsonObject(rawContent);
    if (!parsed) return null;

    const summary = sanitize(parsed.summary, 700);
    if (!summary) return null;

    const aiUrgency: Urgency = ["routine", "soon", "urgent", "emergency"].includes(
      parsed.urgency
    )
      ? parsed.urgency
      : triageUrgency;
    // Server triage is a floor: the AI may raise urgency, never lower it.
    const urgency =
      URGENCY_RANK[aiUrgency] >= URGENCY_RANK[triageUrgency] ? aiUrgency : triageUrgency;

    // v18: if server triage had to raise urgency (or emergency), the AI
    // prose was written for a lower urgency — use consistent fallback.
    if (emergency || URGENCY_RANK[aiUrgency] < URGENCY_RANK[triageUrgency]) return null;
    const s = STR[lang];
    const possibleCauses = sanitizeList(parsed.possibleCauses, 4, 240);
    const homeCare = sanitizeList(parsed.homeCare, 5, 280);
    const redFlags = sanitizeList(parsed.redFlags, 4, 240);
    if (!validateScript([summary, ...possibleCauses, ...homeCare, ...redFlags], lang, roman)) return null;
    const romanStr = roman ? ROMAN_STR[lang] : null;

    return {
      mode: "ai",
      language: lang,
      urgency,
      // Emergency wording is server-written so it is never softened by the model.
      summary,
      possibleCauses,
      urgencyNote: romanStr ? romanStr.urgencyNote[urgency] : s.urgencyNote[urgency], // canonical: never contradicts badge
      homeCare: homeCare.length ? homeCare : roman ? [] : s.homeCare,
      seeDentist: romanStr ? romanStr.seeDentist[urgency] : s.seeDentist[urgency],
      redFlags: redFlags.length ? redFlags : roman ? [] : s.redFlags,
      disclaimer: romanStr ? romanStr.disclaimer : s.disclaimer,
    };
  } catch (err) {
    console.error(
      "Smile Saathi Groq request failed:",
      err instanceof Error ? err.name : "unknown"
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* POST handler                                                        */
/* ------------------------------------------------------------------ */

export async function POST(req: NextRequest) {
  try {
    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "That question is too long. Please shorten it and try again." },
        { status: 413 }
      );
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip")?.trim() ||
      "unknown";
    if (rateLimited(ip)) {
      return NextResponse.json(
        {
          error:
            "You have asked several questions in a short time. Please wait a few minutes, or contact the clinic on WhatsApp +91 93876 01866.",
        },
        { status: 429, headers: { "Retry-After": "600" } }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "That request could not be read. Please type your question and try again." },
        { status: 400 }
      );
    }

    const rawQuestion = typeof body.question === "string" ? body.question : "";
    if (rawQuestion.length > MAX_QUESTION_CHARS) {
      return NextResponse.json(
        { error: `Please keep your question under ${MAX_QUESTION_CHARS} characters.` },
        { status: 413 }
      );
    }
    const question = sanitize(rawQuestion, MAX_QUESTION_CHARS);
    if (question.length < MIN_QUESTION_CHARS) {
      return NextResponse.json(
        { error: "Please describe your symptom or doubt in a few words." },
        { status: 400 }
      );
    }

    const requested = sanitize(body.language, 8).toLowerCase();
    const detected = detectLanguage(question);
    const lang: Lang =
      requested === "en" || requested === "hi" || requested === "as"
        ? requested
        : detected.lang;
    const roman = detected.roman && lang === detected.lang;

    const emergency = detectEmergency(question);
    const { topic, urgency: topicUrgency } = detectTopic(question);
    const triageUrgency: Urgency = emergency ? "emergency" : topicUrgency;

    const aiResult = await askGroq(question, lang, roman, triageUrgency, emergency);
    if (aiResult) return NextResponse.json(aiResult);

    // AI off / unavailable / unusable output → safe trilingual fallback.
    return NextResponse.json(buildFallback(lang, topic, triageUrgency, emergency, true));
  } catch (err) {
    console.error("smile-saathi route error:", err);
    return NextResponse.json(
      {
        error:
          "Something went wrong. Please try again, or contact the clinic on WhatsApp +91 93876 01866.",
      },
      { status: 500 }
    );
  }
}
