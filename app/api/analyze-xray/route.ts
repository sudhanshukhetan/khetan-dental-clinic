import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "qwen/qwen3.8-27b";
const MAX_DATA_URL_CHARS = 6_000_000; // ~4.5 MB raw image after base64 encoding

type Severity = "info" | "low" | "moderate" | "high";

export type XrayFinding = {
  area: string;
  observation: string;
  severity: Severity;
  patientNote: string;
  clinicalNote: string;
};

export type XrayAnalysisResult = {
  mode: "groq" | "demo";
  model: string;
  imageQuality: "good" | "limited" | "unclear";
  imageQualityNote: string;
  urgency: "routine" | "soon" | "urgent";
  summary: string;
  patientExplanation: string;
  doctorNotes: string;
  findings: XrayFinding[];
  nextSteps: string[];
  followUpAnswer?: string;
  disclaimer: string;
};

function sanitize(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

function buildDemoResult(
  xrayType: string,
  notes: string,
  followUpQuestion: string
): XrayAnalysisResult {
  const qNote = followUpQuestion
    ? `Sample answer to "${followUpQuestion}": Live image-specific answers will appear here automatically once GROQ_API_KEY is added to .env.local and the dev server is restarted.`
    : undefined;

  return {
    mode: "demo",
    model: "demo-preview (set GROQ_API_KEY for live Groq Vision AI)",
    imageQuality: "good",
    imageQualityNote:
      "Preview mode active — your uploaded image was NOT sent externally. Add GROQ_API_KEY to .env.local to analyze the actual X-ray with Groq Vision AI.",
    urgency: "soon",
    summary: `Sample ${xrayType} screening preview demonstrating how results appear for both patients and doctors.`,
    patientExplanation:
      "This is a sample preview showing the format of an AI dental X-ray explanation. Once Groq AI is connected, the AI will examine your uploaded X-ray photo and explain possible issues—such as cavities, deep fillings, gum/bone changes, root tip shadows, or wisdom tooth position—in simple, calm language. Always have Dr. Prachi confirm any finding in person." +
      (notes ? ` (Your notes received: "${notes}")` : ""),
    doctorNotes:
      "DEMO OUTPUT ONLY — No radiograph pixel analysis performed. When GROQ_API_KEY is configured, this panel outputs concise radiographic impressions: image orientation/diagnostic quality, crown/interproximal radiolucencies, pulpal proximity, periapical lamina dura/PDL widening, crestal alveolar bone contour, third-molar Winter/Pell-Gregory cues (if OPG), and differential considerations requiring clinical correlation.",
    findings: [
      {
        area: "Sample Finding — Posterior Crown (Demo)",
        observation: "Example placeholder illustrating a possible radiolucency check.",
        severity: "moderate",
        patientNote:
          "The AI will highlight spots that look like possible tooth decay or worn fillings in plain English.",
        clinicalNote:
          "Check interproximal/occlusal enamel-dentin junction for carious radiolucency; correlate with bitewing/clinical probing.",
      },
      {
        area: "Sample Finding — Root Tip / Periapical Region (Demo)",
        observation: "Example placeholder showing how deep root checks appear.",
        severity: "info",
        patientNote:
          "The AI explains whether the bone around the tooth root looks healthy or needs a closer dentist check.",
        clinicalNote:
          "Evaluate lamina dura continuity, PDL space width, and presence of well- or ill-defined periapical radiolucency.",
      },
      {
        area: "Sample Finding — Wisdom Tooth / Bone Support (Demo)",
        observation: "Example placeholder for impaction and gum-bone level review.",
        severity: "low",
        patientNote:
          "If a wisdom tooth is tilted or crowded, the AI will note it clearly along with whether a visit is recommended.",
        clinicalNote:
          "Assess eruption angulation, proximity to second molar distal surface and mandibular canal (on OPG), and horizontal/vertical bone loss.",
      },
    ],
    nextSteps: [
      "Add your free Groq API key (GROQ_API_KEY) to .env.local and restart the dev server for real AI analysis of this X-ray.",
      "Keep the original clear radiograph ready for Dr. Prachi Khetan to inspect during your clinic visit.",
      "If you have severe throbbing pain, swelling, or fever, contact the clinic promptly rather than waiting.",
    ],
    followUpAnswer: qNote,
    disclaimer:
      "AI screening aid for patient education and preliminary review only — NOT a medical or dental diagnosis. Always confirm findings with a qualified dentist and clinical examination.",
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
      return NextResponse.json(buildDemoResult(xrayType, notes, followUpQuestion));
    }

    const model = process.env.GROQ_VISION_MODEL?.trim() || DEFAULT_MODEL;

    const systemPrompt = `You are a careful, helpful dental radiograph educational assistant for Khetan Dental Clinic (led by Dr. Prachi Khetan, BDS).
Your job is to inspect an uploaded dental X-ray image and provide TWO clear outputs:
1. A calm, jargon-free explanation for the PATIENT.
2. A concise, structured clinical observation summary for the DOCTOR (using dental terminology, differential considerations, and verification checks).

Strict safety rules:
- You are a preliminary screening/educational aid, NOT a diagnostic tool. Use careful phrasing ("may suggest", "appears consistent with", "consider evaluating clinically").
- Do NOT prescribe medications or exact dosages.
- If the image is NOT a dental X-ray, is blurry/glared/cropped, or cannot be reliably read, say so honestly in imageQuality/imageQualityNote and avoid fabricating findings.
- Always recommend in-person clinical examination and confirmatory radiographs as needed.

Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra text):
{
  "imageQuality": "good" | "limited" | "unclear",
  "imageQualityNote": "short note on clarity, framing, or whether it looks like a dental X-ray",
  "urgency": "routine" | "soon" | "urgent",
  "summary": "1-2 sentence overall takeaway",
  "patientExplanation": "plain-English paragraph explaining what is visible and what it might mean",
  "doctorNotes": "concise clinical paragraph covering visible radiographic landmarks, possible radiolucencies/radiopacities, bone levels, restorations, impaction angulation, and recommended clinical tests",
  "findings": [
    {
      "area": "region or tooth type (avoid guessing exact FDI unless very clear)",
      "observation": "short visible observation",
      "severity": "info" | "low" | "moderate" | "high",
      "patientNote": "simple explanation for patient",
      "clinicalNote": "concise clinical note for doctor"
    }
  ],
  "nextSteps": ["actionable step 1", "actionable step 2", "actionable step 3"],
  "followUpAnswer": "direct answer to the user's follow-up question if provided, otherwise empty string",
  "disclaimer": "brief safety disclaimer stating this is not a clinical diagnosis"
}`;

    const userTextParts = [
      `Radiograph type selected: ${xrayType}.`,
      notes ? `Reported symptoms / notes: ${notes}` : "No symptoms/notes provided.",
      followUpQuestion
        ? `Specific follow-up question to answer directly in followUpAnswer: ${followUpQuestion}`
        : "No follow-up question provided.",
      "Please analyze this uploaded image and return ONLY the requested JSON.",
    ];

    const groqRes = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 1200,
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
      return NextResponse.json({ error: msg }, { status: groqRes.status >= 400 && groqRes.status < 600 ? groqRes.status : 502 });
    }

    const data = await groqRes.json();
    const rawContent: string = data?.choices?.[0]?.message?.content ?? "";
    const parsed = extractJsonObject(rawContent);

    if (!parsed) {
      // Graceful fallback if the model returned plain prose
      const fallback: XrayAnalysisResult = {
        mode: "groq",
        model,
        imageQuality: "limited",
        imageQualityNote: "AI returned unstructured text — review carefully.",
        urgency: "soon",
        summary: "Preliminary AI observations generated.",
        patientExplanation: rawContent || "Unable to parse detailed response. Please try again.",
        doctorNotes: rawContent || "Unstructured response received from Groq Vision model.",
        findings: [],
        nextSteps: [
          "Review these observations in person with Dr. Prachi Khetan.",
          "Retake the photo in bright even light without glare if the X-ray looks unclear.",
        ],
        followUpAnswer: followUpQuestion ? rawContent : undefined,
        disclaimer:
          "AI screening aid only — NOT a clinical diagnosis. Always confirm with a qualified dentist and clinical examination.",
      };
      return NextResponse.json(fallback);
    }

    const validQuality = ["good", "limited", "unclear"].includes(parsed.imageQuality)
      ? parsed.imageQuality
      : "limited";
    const validUrgency = ["routine", "soon", "urgent"].includes(parsed.urgency)
      ? parsed.urgency
      : "soon";

    const findings: XrayFinding[] = Array.isArray(parsed.findings)
      ? parsed.findings.slice(0, 8).map((f: any) => ({
          area: sanitize(f?.area || "Observed region", 100),
          observation: sanitize(f?.observation || "", 260),
          severity: ["info", "low", "moderate", "high"].includes(f?.severity)
            ? f.severity
            : "info",
          patientNote: sanitize(f?.patientNote || "", 320),
          clinicalNote: sanitize(f?.clinicalNote || "", 320),
        }))
      : [];

    const nextSteps = Array.isArray(parsed.nextSteps)
      ? parsed.nextSteps.slice(0, 6).map((s: any) => sanitize(s, 220)).filter(Boolean)
      : ["Confirm these observations during an in-person dental examination."];

    const result: XrayAnalysisResult = {
      mode: "groq",
      model,
      imageQuality: validQuality,
      imageQualityNote: sanitize(parsed.imageQualityNote || "", 300),
      urgency: validUrgency,
      summary: sanitize(parsed.summary || "Preliminary AI screening completed.", 320),
      patientExplanation: sanitize(parsed.patientExplanation || "", 1600),
      doctorNotes: sanitize(parsed.doctorNotes || "", 1600),
      findings,
      nextSteps,
      followUpAnswer: sanitize(parsed.followUpAnswer || "", 800) || undefined,
      disclaimer:
        sanitize(parsed.disclaimer || "", 300) ||
        "AI screening aid only — NOT a medical or dental diagnosis. Always confirm findings with a qualified dentist.",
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
