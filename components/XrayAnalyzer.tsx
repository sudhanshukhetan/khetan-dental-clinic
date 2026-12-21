"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { XrayAnalysisResult } from "@/app/api/analyze-xray/route";

type ViewMode = "both" | "patient" | "doctor";

const XRAY_TYPES = [
  "Unsure",
  "OPG / Panoramic",
  "IOPA (Periapical)",
  "Bitewing",
] as const;

const URGENCY_STYLES: Record<
  XrayAnalysisResult["urgency"],
  { label: string; cls: string }
> = {
  routine: {
    label: "Routine check-up",
    cls: "bg-sage/70 text-ink border-sage",
  },
  soon: {
    label: "See dentist soon",
    cls: "bg-amber-50 text-amber-900 border-amber-200",
  },
  urgent: {
    label: "Prompt evaluation advised",
    cls: "bg-red-50 text-red-800 border-red-200",
  },
};

const SEVERITY_BADGE: Record<string, string> = {
  info: "bg-slate-100 text-slate-700 border-slate-200",
  low: "bg-emerald-50 text-emerald-800 border-emerald-200",
  moderate: "bg-amber-50 text-amber-800 border-amber-200",
  high: "bg-red-50 text-red-800 border-red-200",
};

/** Resize large phone photos client-side to keep upload fast & under Groq's limit. */
async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      img.onload = () => {
        const MAX_DIM = 1400;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const scale = MAX_DIM / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function XrayAnalyzer({
  defaultView = "both",
  compact = false,
}: {
  defaultView?: ViewMode;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [imageUrl, setImageUrl] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [xrayType, setXrayType] = useState<string>("Unsure");
  const [notes, setNotes] = useState<string>("");
  const [followUp, setFollowUp] = useState<string>("");
  const [view, setView] = useState<ViewMode>(defaultView);

  // Radiograph viewing adjustments
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(110);
  const [invert, setInvert] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<XrayAnalysisResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function handleFile(file: File | null | undefined) {
    if (!file) return;
    setError("");
    setResult(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please upload a JPEG, PNG, or WebP photo of the X-ray.");
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImageUrl(dataUrl);
      setFileName(file.name);
    } catch (e: any) {
      setError(e?.message || "Could not load that image.");
    }
  }

  async function runAnalysis(customFollowUp?: string) {
    if (!imageUrl) {
      setError("Please upload an X-ray photo first.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/analyze-xray", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: imageUrl,
          xrayType,
          notes,
          followUpQuestion: customFollowUp ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Analysis failed.");
      }
      setResult(data as XrayAnalysisResult);
      if (customFollowUp) setFollowUp("");
    } catch (e: any) {
      setError(e?.message || "Could not analyze the X-ray. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function resetAll() {
    setImageUrl("");
    setFileName("");
    setResult(null);
    setError("");
    setNotes("");
    setFollowUp("");
    setBrightness(100);
    setContrast(110);
    setInvert(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function copyClinicalNotes() {
    if (!result) return;
    const lines = [
      `Khetan Dental Clinic — AI Radiograph Screening (${result.mode === "groq" ? "Groq AI" : "Demo"})`,
      `Type: ${xrayType} | Image Quality: ${result.imageQuality} | Urgency: ${result.urgency}`,
      `Summary: ${result.summary}`,
      ``,
      `Clinical Notes: ${result.doctorNotes}`,
      ...(result.findings.length
        ? [
            ``,
            `Findings:`,
            ...result.findings.map(
              (f) => `- [${f.severity.toUpperCase()}] ${f.area}: ${f.clinicalNote || f.observation}`
            ),
          ]
        : []),
      ``,
      `Disclaimer: ${result.disclaimer}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const filterStyle = `brightness(${brightness}%) contrast(${contrast}%) invert(${invert ? 1 : 0})`;

  return (
    <div className="space-y-4">
      {/* Safety notice */}
      <div className="rounded-2xl border border-amber-300/60 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 leading-relaxed">
        <b>Educational screening aid only — not a diagnosis.</b> Uploaded X-rays are analyzed on-demand and are <b>not</b> permanently stored by this website. Always confirm findings in person with Dr. Prachi Khetan or your dentist.
      </div>

      <div className={`grid ${compact ? "lg:grid-cols-2" : "lg:grid-cols-[1.05fr_1.15fr]"} gap-5 items-start`}>
        {/* Left: Upload + Radiograph Viewer */}
        <div className="card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-semibold">Upload X-Ray</h2>
            {imageUrl && (
              <button
                type="button"
                className="text-xs underline opacity-70 hover:opacity-100"
                onClick={resetAll}
              >
                Clear photo
              </button>
            )}
          </div>

          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />

          {!imageUrl ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`w-full rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center transition cursor-pointer ${
                dragging
                  ? "border-brass bg-brass/10"
                  : "border-line bg-cream/60 hover:border-brass"
              }`}
            >
              <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-sage/60 text-xl">
                🩻
              </div>
              <p className="font-medium text-sm">
                Tap to upload or drag &amp; drop a dental X-ray photo
              </p>
              <p className="text-xs opacity-65 mt-1">
                JPEG, PNG, or WebP · OPG, IOPA, or Bitewing (phone photo works too)
              </p>
              <span className="mt-4 inline-block pill !py-1.5 !px-4 !text-xs">
                Choose X-Ray Image
              </span>
            </button>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-zinc-950 border border-line grid place-items-center min-h-[260px] max-h-[420px]">
                <img
                  src={imageUrl}
                  alt="Uploaded dental X-ray preview"
                  className="max-h-[420px] w-full object-contain transition"
                  style={{ filter: filterStyle }}
                />
                {fileName && (
                  <span className="absolute bottom-2 left-2 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] text-white/90">
                    {fileName}
                  </span>
                )}
              </div>

              {/* Radiograph Viewing Controls */}
              <div className="rounded-xl bg-cream/80 border border-line p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-medium opacity-75">Viewer adjustments</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                        invert
                          ? "border-brass bg-brass text-white"
                          : "border-line bg-white hover:border-brass"
                      }`}
                      onClick={() => setInvert((v) => !v)}
                    >
                      Invert
                    </button>
                    <button
                      type="button"
                      className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[11px] hover:border-brass transition"
                      onClick={() => {
                        setBrightness(100);
                        setContrast(110);
                        setInvert(false);
                      }}
                    >
                      Reset
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="opacity-70">Brightness ({brightness}%)</span>
                    <input
                      type="range"
                      min={50}
                      max={180}
                      value={brightness}
                      onChange={(e) => setBrightness(+e.target.value)}
                      className="w-full accent-[#B68D40]"
                    />
                  </label>
                  <label className="block">
                    <span className="opacity-70">Contrast ({contrast}%)</span>
                    <input
                      type="range"
                      min={50}
                      max={220}
                      value={contrast}
                      onChange={(e) => setContrast(+e.target.value)}
                      className="w-full accent-[#B68D40]"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Type + Optional Symptoms */}
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-xs">
              <span className="font-medium opacity-75 block mb-1">X-ray type</span>
              <select
                className="inp"
                value={xrayType}
                onChange={(e) => setXrayType(e.target.value)}
              >
                {XRAY_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="button"
                className="pill w-full !py-2.5 !text-xs"
                onClick={() => inputRef.current?.click()}
              >
                {imageUrl ? "Replace X-ray photo" : "Select photo"}
              </button>
            </div>
          </div>

          <label className="block text-xs">
            <span className="font-medium opacity-75 block mb-1">
              Symptoms or question (optional)
            </span>
            <textarea
              className="inp"
              rows={2}
              maxLength={600}
              placeholder="e.g., pain on lower right molar when chewing, swelling near wisdom tooth, or asking about root canal status…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          {error && (
            <p role="alert" className="text-xs rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-red-700">
              {error}
            </p>
          )}

          <button
            type="button"
            className="cta w-full"
            disabled={!imageUrl || busy}
            onClick={() => runAnalysis()}
          >
            {busy ? "Analyzing X-ray with Groq AI…" : "Analyze X-Ray with Groq AI"}
          </button>
        </div>

        {/* Right: Dual Patient & Doctor AI Results */}
        <div className="space-y-4">
          {!result ? (
            <div className="card p-7 text-center space-y-2">
              <p className="text-brass uppercase tracking-widest text-[11px] font-medium">
                Powered by Groq Vision AI
              </p>
              <h2 className="font-display text-3xl font-semibold">
                AI insights for patients &amp; doctors
              </h2>
              <p className="text-sm opacity-75 max-w-md mx-auto leading-relaxed">
                Upload any clear dental X-ray photo on the left. The AI generates two tailored explanations side-by-side: a calm, simple breakdown for the <b>patient</b> and structured radiographic notes for the <b>doctor</b>.
              </p>
              <div className="pt-3 flex flex-wrap justify-center gap-2 text-[11px] opacity-75">
                <span className="rounded-full bg-cream border border-line px-3 py-1">
                  Cavities &amp; deep fillings
                </span>
                <span className="rounded-full bg-cream border border-line px-3 py-1">
                  Root-tip shadows
                </span>
                <span className="rounded-full bg-cream border border-line px-3 py-1">
                  Impacted wisdom teeth
                </span>
                <span className="rounded-full bg-cream border border-line px-3 py-1">
                  Bone level overview
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* Header & View Switcher */}
              <div className="card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                        result.mode === "groq"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-amber-50 text-amber-900 border-amber-200"
                      }`}
                    >
                      {result.mode === "groq"
                        ? "Live Groq AI"
                        : "Demo Preview · Add GROQ_API_KEY"}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                        URGENCY_STYLES[result.urgency].cls
                      }`}
                    >
                      {URGENCY_STYLES[result.urgency].label}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="pill !py-1 !px-3 !text-xs"
                    onClick={copyClinicalNotes}
                  >
                    {copied ? "✓ Copied notes" : "Copy clinical notes"}
                  </button>
                </div>

                <p className="text-sm font-medium leading-snug">{result.summary}</p>
                {result.imageQualityNote && (
                  <p className="text-xs opacity-70">
                    <b>Image quality ({result.imageQuality}):</b> {result.imageQualityNote}
                  </p>
                )}

                <div className="inline-flex rounded-full border border-line bg-cream p-1">
                  {(
                    [
                      ["both", "Both views"],
                      ["patient", "Patient View"],
                      ["doctor", "Doctor View"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                        view === k ? "bg-brass text-white shadow-sm" : "opacity-75 hover:opacity-100"
                      }`}
                      onClick={() => setView(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Follow-up Answer (if asked) */}
              {result.followUpAnswer && (
                <div className="card p-4 border-brass/40 bg-cream/60">
                  <p className="text-[11px] uppercase tracking-wider text-brass font-medium mb-1">
                    AI Answer to Your Question
                  </p>
                  <p className="text-sm leading-relaxed">{result.followUpAnswer}</p>
                </div>
              )}

              {/* Patient Explanation Card */}
              {(view === "both" || view === "patient") && (
                <div className="card p-4 bg-sage/20 border-sage space-y-1.5">
                  <p className="text-[11px] uppercase tracking-wider text-ink/70 font-medium">
                    For the Patient (Plain Language)
                  </p>
                  <p className="text-sm leading-relaxed">{result.patientExplanation}</p>
                </div>
              )}

              {/* Doctor Clinical Summary Card */}
              {(view === "both" || view === "doctor") && (
                <div className="card p-4 border-brass/35 space-y-1.5">
                  <p className="text-[11px] uppercase tracking-wider text-brass font-medium">
                    For the Doctor (Clinical Observations)
                  </p>
                  <p className="text-sm leading-relaxed">{result.doctorNotes}</p>
                </div>
              )}

              {/* Individual Findings */}
              {result.findings.length > 0 && (
                <div className="card p-4 space-y-2.5">
                  <h3 className="font-display text-xl font-semibold">Key Observations</h3>
                  <div className="space-y-2.5">
                    {result.findings.map((f, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-line bg-cream/40 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <b className="text-sm">{f.area}</b>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase border ${
                              SEVERITY_BADGE[f.severity] ?? SEVERITY_BADGE.info
                            }`}
                          >
                            {f.severity}
                          </span>
                        </div>
                        <p className="text-xs opacity-80">{f.observation}</p>
                        {(view === "both" || view === "patient") && f.patientNote && (
                          <p className="text-xs text-ink/90 pt-1">
                            <b>Patient:</b> {f.patientNote}
                          </p>
                        )}
                        {(view === "both" || view === "doctor") && f.clinicalNote && (
                          <p className="text-xs text-ink/90 pt-0.5">
                            <b>Doctor:</b> {f.clinicalNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommended Next Steps */}
              <div className="card p-4 space-y-2.5">
                <h3 className="font-display text-xl font-semibold">Recommended Next Steps</h3>
                <ul className="list-disc ml-5 text-sm space-y-1">
                  {result.nextSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
                <div className="pt-2 flex flex-wrap gap-2">
                  <Link href="/#book" className="cta !py-2 !px-4 !text-xs">
                    Book an appointment
                  </Link>
                  <Link href="/teeth" className="pill !py-1.5 !px-4 !text-xs">
                    Explore 3D Teeth Guide
                  </Link>
                </div>
              </div>

              {/* Follow-up Question Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (followUp.trim()) runAnalysis(followUp.trim());
                }}
                className="card p-4 space-y-2"
              >
                <label className="text-xs font-medium opacity-75 block">
                  Ask a follow-up question about this X-ray
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    className="inp"
                    placeholder="e.g., Does this look like it may need a root canal?"
                    maxLength={400}
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="cta whitespace-nowrap w-full sm:w-auto !py-2 !px-4 !text-xs"
                    disabled={busy || !followUp.trim()}
                  >
                    {busy ? "Asking…" : "Ask AI"}
                  </button>
                </div>
              </form>

              <p className="text-[11px] opacity-60 leading-relaxed">{result.disclaimer}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
