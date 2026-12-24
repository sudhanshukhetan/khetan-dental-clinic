import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "qwen/qwen3.8-27b";
const MAX_DATA_URL_CHARS = 6_000_000;

type Severity = "info" | "low" | "moderate" | "high";
type Confidence = "low" | "medium" | "high";

export type XrayFinding = {
  area: string;
  observation: string;
  severity: Severity;
  confidence: Confidence;
  region: { xPct: number; yPct: number } | null;
  patientNote: string;
  clinicalNote: string;
};

export type XrayAnalysisResult = {
  mode: "groq" | "demo";
  model: string;
  isDentalXray: boolean;
  imageQuality: "good" | "limited" | "unclear";
  imageQualityNote: string;
  urgency: "review" | "soon" | "urgent" | "retake";
  summary: string;
  patientExplanation: string;
  doctorNotes: string;
  findings: XrayFinding[];
  patientNextSteps: string[];
  doctorNextSteps: string[];
  followUpAnswer?: string;
  disclaimer: string;
};

function sanitize(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

function clampPct(n: unknown): number | null {
  const v = Number(n);
  if (!Number.isFinite(v)) return null;
  return Math.max(5, Math.min(95, Math.round(v)));
}

function buildDemoResult(
  xrayType: string,
  notes: string,
  patientAge: string,
  followUpQuestion: string
): XrayAnalysisResult {
  const ageText = patientAge ? ` (Patient age provided: ${patientAge} yrs)` : "";
  const qNote = followUpQuestion
    ? `Sample answer to "${followUpQuestion}": Live image-specific answers appear automatically when GROQ_API_KEY is configured.`
    : undefined;

  return {
    mode: "demo",
    model: "demo-preview (set GROQ_API_KEY for live Groq Vision AI)",
    isDentalXray: true,
    imageQuality: "good",
    imageQualityNote:
      "Preview mode active — your uploaded image was NOT sent externally. Add GROQ_API_KEY to .env.local to analyze the actual X-ray.",
    urgency: "review",
    summary: `Sample ${xrayType} screening preview showing dual Patient and Doctor outputs.${ageText}`,
    patientExplanation:
      "This is a sample preview showing how an AI dental X-ray summary is presented. With live Groq AI connected, the tool describes only what appears visible on your X-ray photo and recommends an in-person dental check-up to confirm everything." +
      (notes ? ` (Your notes: "${notes}")` : ""),
    doctorNotes:
      "DEMO OUTPUT ONLY — No radiograph pixel analysis performed. Live mode reports visible radiographic observations, numbered ROI markers, per-finding confidence, and clinical verification steps.",
    findings: [
      {
        area: "Sample Region 1 — Posterior Crown",
        observation: "Example placeholder illustrating a marked region on the X-ray.",
        severity: "moderate",
        confidence: "medium",
        region: { xPct: 38, yPct: 45 },
        patientNote:
          "Marked as Region 1 on the image so Dr. Prachi can inspect that crown area in person.",
        clinicalNote:
          "Inspect Region 1 for possible coronal/interproximal radiolucency; correlate clinically.",
      },
      {
        area: "Sample Region 2 — Periapical Area",
        observation: "Example placeholder illustrating a root-tip region marker.",
        severity: "info",
        confidence: "low",
        region: { xPct: 62, yPct: 65 },
        patientNote:
          "Marked as Region 2 on the image for clinical verification during your visit.",
        clinicalNote:
          "Verify lamina dura continuity and PDL space around Region 2.",
      },
    ],
    patientNextSteps: [
      "Book an in-person dental check-up so Dr. Prachi can examine your teeth and confirm this X-ray.",
      "Bring the original X-ray film or digital file to your appointment.",
    ],
    doctorNextSteps: [
      "Perform clinical examination, percussion/vitality testing, and periodontal probing as indicated.",
      "Obtain targeted IOPA or bitewing radiographs if higher resolution is needed.",
    ],
    followUpAnswer: qNote,
    disclaimer:
      "AI screening aid for education and preliminary review only — NOT a medical or dental diagnosis. Never rely on this output to rule out a dental problem; always confirm with an in-person examination.",
  };
}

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl.trim() : "";
    const xrayType = sanitize(body.xrayType || "Unsure", 60);
    const notes = sanitize(body.notes || "", 600);
    const patientAgeRaw = sanitize(body.patientAge || "", 10);
    const patientAge = /^\d{1,3}$/.test(patientAgeRaw) && +patientAgeRaw >= 1 && +patientAgeRaw <= 120
      ? patientAgeRaw
      : "";
    const followUpQuestion = sanitize(body.followUpQuestion || "", 400);

    if (!imageDataUrl || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(imageDataUrl)) {
      return NextResponse.json(
        { error: "Please upload a valid JPEG, PNG, or WebP X-ray image." },
        { status: 400 }
      );
    }

    if (imageDataUrl.length > MAX_DATA_URL_CHARS) {
      return NextResponse.json(
        { error: "Image is too large. Please upload a smaller photo (under ~4 MB)." },
        { status: 413 }
      );
    }

    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(buildDemoResult(xrayType, notes, patientAge, followUpQuestion));
    }

    const model = process.env.GROQ_VISION_MODEL?.trim() || DEFAULT_MODEL;

    const systemPrompt = `You are a careful dental radiograph educational assistant for Khetan Dental Care (led by Dr. Prachi Khetan, BDS).
Inspect the uploaded image and return TWO tailored outputs:
1. Plain-language observations for the PATIENT.
2. Concise clinical observations for the DOCTOR.

STRICT CLINICAL & SAFETY RULES:
1. NON-X-RAY REFUSAL: First check whether the image is actually a dental radiograph (OPG, IOPA, bitewing, or CBCT slice). If it is NOT a dental X-ray (e.g. selfie, tooth photo, skin, document, landscape, blank/solid image), set "isDentalXray": false, "imageQuality": "unclear", "urgency": "retake", "findings": [], and clearly state in summary/patientExplanation/doctorNotes that only dental X-ray images can be analyzed and refuse analysis.
2. BLURRY / GLARE / CROPPED X-RAY: If it IS a dental X-ray but is too blurry, overexposed, glared, or cropped to read reliably, set "isDentalXray": true, "imageQuality": "unclear", "urgency": "retake", "findings": [], and ask for a clearer photo without guessing findings.
3. NEVER OVER-REASSURE OR RULE OUT DISEASE: Only describe what you visibly notice. NEVER say "no signs of infection", "no decay", "healthy", "normal", "generally stable", or "nothing to worry about", and NEVER tell a patient they can skip or delay a check-up. Always recommend an in-person dental examination.
4. NEVER ASSUME AGE: ${
      patientAge
        ? `The patient's age is ${patientAge} years.`
        : `No patient age was provided. NEVER mention, guess, or compare against age (do not say "younger person", "older adult", "for your age", etc.).`
    }
5. MARK REGIONS: For each finding, provide approximate image coordinates "region": { "xPct": 0-100, "yPct": 0-100 } (percentage from top-left of the image) so the doctor can locate and verify it on the X-ray, plus "confidence": "low" | "medium" | "high".
6. SPLIT NEXT STEPS BY AUDIENCE:
   - "patientNextSteps": simple patient actions ONLY (never put clinical procedures like "perform periodontal probing" in patientNextSteps).
   - "doctorNextSteps": clinical verification actions for the dentist ONLY.
7. Never prescribe medications or dosages.

Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra text):
{
  "isDentalXray": true | false,
  "imageQuality": "good" | "limited" | "unclear",
  "imageQualityNote": "short note on clarity, framing, or why the image was refused/needs retake",
  "urgency": "review" | "soon" | "urgent" | "retake",
  "summary": "1-2 sentence objective takeaway",
  "patientExplanation": "calm plain-English explanation of visible areas of interest (never ruling out disease)",
  "doctorNotes": "concise clinical paragraph using dental terminology for visible findings & differential considerations",
  "findings": [
    {
      "area": "region or tooth area",
      "observation": "short visible radiographic observation",
      "severity": "info" | "low" | "moderate" | "high",
      "confidence": "low" | "medium" | "high",
      "region": { "xPct": 50, "yPct": 50 },
      "patientNote": "plain-English note for patient",
      "clinicalNote": "clinical note for doctor"
    }
  ],
  "patientNextSteps": ["patient action 1", "patient action 2"],
  "doctorNextSteps": ["clinical verification 1", "clinical verification 2"],
  "followUpAnswer": "direct answer to follow-up question if provided, else empty string",
  "disclaimer": "AI screening aid only — NOT a medical or dental diagnosis. It cannot rule out dental disease; always confirm with an in-person clinical examination."
}`;

    const userTextParts = [
      `Radiograph type selected: ${xrayType}.`,
      patientAge ? `Patient age: ${patientAge} years.` : "Patient age: Not provided (do not assume age).",
      notes ? `Reported symptoms / notes: ${notes}` : "No symptoms/notes provided.",
      followUpQuestion
        ? `Specific follow-up question to answer directly in followUpAnswer: ${followUpQuestion}`
        : "No follow-up question provided.",
      "Analyze the uploaded image carefully and return ONLY the requested JSON.",
    ];

    const groqRes = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        seed: 42,
        max_tokens: 1300,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userTextParts.join("\n") },
              { type: "image_url", image_url: { url: imageDataUrl } },
            ],
          },
        ],
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text().catch(() => "");
      console.error("Groq API error:", groqRes.status, errText);
      let msg = "Groq AI request failed. Please try again.";
      if (groqRes.status === 401) msg = "Invalid GROQ_API_KEY in .env.local.";
      else if (groqRes.status === 429) msg = "Groq rate limit reached. Please wait a moment and retry.";
      else if (groqRes.status === 400 || groqRes.status === 404) {
        msg = `Groq rejected the request for model "${model}". Check GROQ_VISION_MODEL and image format.`;
      }
      return NextResponse.json(
        { error: msg },
        { status: groqRes.status >= 400 && groqRes.status < 600 ? groqRes.status : 502 }
      );
    }

    const data = await groqRes.json();
    const rawContent: string = data?.choices?.[0]?.message?.content ?? "";
    const parsed = extractJsonObject(rawContent);

    if (!parsed) {
      const fallback: XrayAnalysisResult = {
        mode: "groq",
        model,
        isDentalXray: true,
        imageQuality: "limited",
        imageQualityNote: "AI returned unstructured text — please review carefully or retake a clearer photo.",
        urgency: "review",
        summary: "Preliminary AI observations generated.",
        patientExplanation: rawContent || "Unable to parse detailed response. Please try again.",
        doctorNotes: rawContent || "Unstructured response received from Groq Vision model.",
        findings: [],
        patientNextSteps: [
          "Have Dr. Prachi Khetan examine your X-ray in person.",
          "If the photo had glare or blur, try uploading a clearer photo.",
        ],
        doctorNextSteps: [
          "Perform in-person clinical exam and review original radiograph.",
        ],
        followUpAnswer: followUpQuestion ? rawContent : undefined,
        disclaimer:
          "AI screening aid only — NOT a medical or dental diagnosis. It cannot rule out dental disease; always confirm with an in-person clinical examination.",
      };
      return NextResponse.json(fallback);
    }

    const isDentalXray = parsed.isDentalXray !== false;
    const validQuality = ["good", "limited", "unclear"].includes(parsed.imageQuality)
      ? parsed.imageQuality
      : "limited";
    const validUrgency = ["review", "soon", "urgent", "retake"].includes(parsed.urgency)
      ? parsed.urgency
      : !isDentalXray || validQuality === "unclear"
        ? "retake"
        : "review";

    const findings: XrayFinding[] =
      isDentalXray && validQuality !== "unclear" && Array.isArray(parsed.findings)
        ? parsed.findings.slice(0, 8).map((f: any) => {
            const xPct = clampPct(f?.region?.xPct);
            const yPct = clampPct(f?.region?.yPct);
            return {
              area: sanitize(f?.area || "Observed region", 100),
              observation: sanitize(f?.observation || "", 260),
              severity: ["info", "low", "moderate", "high"].includes(f?.severity)
                ? f.severity
                : "info",
              confidence: ["low", "medium", "high"].includes(f?.confidence)
                ? f.confidence
                : "medium",
              region: xPct !== null && yPct !== null ? { xPct, yPct } : null,
              patientNote: sanitize(f?.patientNote || "", 320),
              clinicalNote: sanitize(f?.clinicalNote || "", 320),
            };
          })
        : [];

    const patientNextSteps = Array.isArray(parsed.patientNextSteps)
      ? parsed.patientNextSteps.slice(0, 5).map((s: any) => sanitize(s, 220)).filter(Boolean)
      : ["Schedule an in-person dental check-up to confirm these observations."];

    const doctorNextSteps = Array.isArray(parsed.doctorNextSteps)
      ? parsed.doctorNextSteps.slice(0, 5).map((s: any) => sanitize(s, 220)).filter(Boolean)
      : ["Correlate with clinical examination and vitality/periodontal testing."];

    const result: XrayAnalysisResult = {
      mode: "groq",
      model,
      isDentalXray,
      imageQuality: validQuality,
      imageQualityNote: sanitize(parsed.imageQualityNote || "", 300),
      urgency: validUrgency,
      summary: sanitize(parsed.summary || "Preliminary AI screening completed.", 320),
      patientExplanation: sanitize(parsed.patientExplanation || "", 1600),
      doctorNotes: sanitize(parsed.doctorNotes || "", 1600),
      findings,
      patientNextSteps,
      doctorNextSteps,
      followUpAnswer: sanitize(parsed.followUpAnswer || "", 800) || undefined,
      disclaimer:
        sanitize(parsed.disclaimer || "", 320) ||
        "AI screening aid only — NOT a medical or dental diagnosis. It cannot rule out dental disease; always confirm with an in-person clinical examination.",
    };

    return NextResponse.json(result);
  } catch (err) {
    console.error("analyze-xray route error:", err);
    return NextResponse.json(
      { error: "Unexpected server error while analyzing the X-ray." },
      { status: 500 }
    );
  }
}
