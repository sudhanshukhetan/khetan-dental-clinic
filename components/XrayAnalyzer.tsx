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
  review: {
    label: "Dentist review recommended",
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
  retake: {
    label: "Clearer X-ray needed",
    cls: "bg-amber-50 text-amber-900 border-amber-200",
  },
};

const SEVERITY_BADGE: Record<string, string> = {
  info: "bg-slate-100 text-slate-700 border-slate-200",
  low: "bg-emerald-50 text-emerald-800 border-emerald-200",
  moderate: "bg-amber-50 text-amber-800 border-amber-200",
  high: "bg-red-50 text-red-800 border-red-200",
};

const CONFIDENCE_BADGE: Record<string, string> = {
  low: "bg-stone-100 text-stone-700 border-stone-200",
  medium: "bg-sky-50 text-sky-800 border-sky-200",
  high: "bg-indigo-50 text-indigo-800 border-indigo-200",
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
  const analysisCacheRef = useRef<Map<string, XrayAnalysisResult>>(new Map());

  const [imageUrl, setImageUrl] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [xrayType, setXrayType] = useState<string>("Unsure");
  const [patientAge, setPatientAge] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [followUp, setFollowUp] = useState<string>("");
  const [view, setView] = useState<ViewMode>(defaultView);

  // Radiograph viewing adjustments & finding markers
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(110);
  const [invert, setInvert] = useState(false);
  const [showMarkers, setShowMarkers] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [consent, setConsent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<XrayAnalysisResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function handleFile(file: File | null | undefined) {
    if (!file) return;
    setError("");
    setResult(null);
    setSelectedIdx(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please upload a JPEG, PNG, or WebP photo of the X-ray.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("That photo is larger than 10 MB. Please upload a smaller photo of the X-ray.");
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
    if (!consent) {
      setError("Please tick the consent box confirming your X-ray will be sent to Groq AI.");
      return;
    }
    setError("");
    setSelectedIdx(null);

    const q = (customFollowUp ?? "").trim();
    const cacheKey = `${imageUrl.slice(0, 120)}:${imageUrl.length}:${xrayType}:${patientAge.trim()}:${notes.trim()}:${q}`;
    const cached = analysisCacheRef.current.get(cacheKey);
    if (cached) {
      setResult(cached);
      if (q) setFollowUp("");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/analyze-xray", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: imageUrl,
          xrayType,
          patientAge: patientAge.trim(),
          notes,
          followUpQuestion: q,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Analysis failed.");
      }
      const typed = data as XrayAnalysisResult;
      analysisCacheRef.current.set(cacheKey, typed);
      setResult(typed);
      if (q) setFollowUp("");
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
    setPatientAge("");
    setFollowUp("");
    setSelectedIdx(null);
    setBrightness(100);
    setContrast(110);
    setInvert(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function copyClinicalNotes() {
    if (!result) return;
    const lines = [
      `Khetan Dental Care — AI Radiograph Screening (${result.mode === "groq" ? "Groq AI" : "Sample preview"})`,
      `DISCLAIMER: ${result.disclaimer}`,
      `Type: ${xrayType} | Age: ${patientAge || "Not provided"} | Image Quality: ${result.imageQuality} | Status: ${URGENCY_STYLES[result.urgency].label}`,
      `Summary: ${result.summary}`,
      ``,
      `Clinical Notes: ${result.doctorNotes}`,
      ...(result.findings.length
        ? [
            ``,
            `Numbered Findings:`,
            ...result.findings.map(
              (f, i) =>
                `#${i + 1} [${f.severity.toUpperCase()} | Confidence: ${f.confidence.toUpperCase()}] ${f.area}${
                  f.region ? ` (Image pos ~${f.region.xPct}%, ${f.region.yPct}%)` : ""
                }: ${f.clinicalNote || f.observation}`
            ),
          ]
        : []),
      ...(result.doctorNextSteps.length
        ? [``, `Clinical Next Steps:`, ...result.doctorNextSteps.map((s) => `- ${s}`)]
        : []),
      ``,
      `DISCLAIMER: ${result.disclaimer}`,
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
  const hasMarkers = Boolean(result?.findings.some((f) => f.region));

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Top Safety Notice */}
      <div className="rounded-2xl border border-amber-300/60 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 leading-relaxed">
        <b>External AI notice &amp; disclaimer:</b> Uploaded X-ray photos are sent to an external AI service (<b>Groq</b>) for automated educational screening and are <b>not</b> permanently stored by this clinic website. This is <b>not</b> a medical or dental diagnosis and cannot rule out dental problems — always confirm findings in person with Dr. Prachi Khetan.
      </div>

      <div
        className={`grid grid-cols-1 ${
          compact ? "lg:grid-cols-2" : "lg:grid-cols-[1.05fr_1.15fr]"
        } gap-5 items-start`}
      >
        {/* Left: Upload + Radiograph Viewer with Numbered Region Markers */}
        <div className="card p-4 sm:p-5 space-y-4 min-w-0 w-full">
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
                JPEG, PNG, or WebP · up to 10 MB · OPG, IOPA, or Bitewing. Tip: crop out any name/ID printed on the film.
              </p>
              <span className="mt-4 inline-block pill !py-1.5 !px-4 !text-xs">
                Choose X-Ray Image
              </span>
            </button>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-zinc-950 border border-line grid place-items-center min-h-[240px] max-h-[420px]">
                <div className="relative inline-block max-w-full">
                  <img
                    src={imageUrl}
                    alt="Uploaded dental X-ray preview"
                    className="max-h-[420px] w-auto max-w-full object-contain block transition"
                    style={{ filter: filterStyle }}
                  />
                  {/* Numbered Finding Markers overlaid on the X-ray */}
                  {showMarkers &&
                    result?.findings.map((f, idx) =>
                      f.region ? (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedIdx(selectedIdx === idx ? null : idx)}
                          title={`#${idx + 1}: ${f.area}`}
                          style={{
                            left: `${f.region.xPct}%`,
                            top: `${f.region.yPct}%`,
                          }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 size-6 rounded-full text-[11px] font-bold shadow-md border-2 transition cursor-pointer ${
                            selectedIdx === idx
                              ? "bg-brass text-white border-white scale-125 z-20"
                              : "bg-amber-400/95 text-zinc-950 border-white/90 hover:scale-110 z-10"
                          }`}
                        >
                          {idx + 1}
                        </button>
                      ) : null
                    )}
                </div>
                {fileName && (
                  <span className="absolute bottom-2 left-2 max-w-[85%] truncate rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] text-white/90">
                    {fileName}
                  </span>
                )}
              </div>

              {/* Radiograph Viewing Controls */}
              <div className="rounded-xl bg-cream/80 border border-line p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-medium opacity-75">Viewer adjustments</span>
                  <div className="flex gap-1.5 flex-wrap">
                    {hasMarkers && (
                      <button
                        type="button"
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                          showMarkers
                            ? "border-brass bg-brass text-white"
                            : "border-line bg-white hover:border-brass"
                        }`}
                        onClick={() => setShowMarkers((m) => !m)}
                      >
                        {showMarkers ? "Hide markers" : "Show markers"}
                      </button>
                    )}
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

          {/* Type + Optional Age + Replace Button */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
            <label className="block text-xs">
              <span className="font-medium opacity-75 block mb-1">
                Patient age (optional)
              </span>
              <input
                type="number"
                min={1}
                max={120}
                inputMode="numeric"
                className="inp"
                placeholder="e.g. 32"
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
              />
            </label>
            {imageUrl && (
              <div className="flex items-end">
                <button type="button" className="pill w-full !py-2.5 !text-xs"
                  onClick={() => inputRef.current?.click()}>
                  Replace photo
                </button>
              </div>
            )}
          </div>

          <label className="block text-xs">
            <span className="font-medium opacity-75 block mb-1">
              Symptoms or question (optional)
            </span>
            <textarea
              className="inp"
              rows={2}
              maxLength={600}
              placeholder="e.g., pain on lower right molar when chewing, swelling near wisdom tooth…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          {error && (
            <p role="alert" className="text-xs rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-red-700 break-words">
              {error}
            </p>
          )}

          <label className="flex gap-2 items-start text-xs cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 accent-[#B68D40]"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span className="leading-relaxed opacity-85">
              I understand that my uploaded X-ray photo will be sent to an external AI provider (<b>Groq</b>) for educational screening and is not a clinical diagnosis.
            </span>
          </label>

          <button
            type="button"
            className="cta w-full"
            disabled={!imageUrl || !consent || busy}
            aria-describedby="analyze-hint"
            onClick={() => runAnalysis()}
          >
            {busy ? "Analysing your X-ray…" : "Analyse my X-ray"}
          </button>
          <p id="analyze-hint" className="text-xs opacity-75 text-center" role="status">
            {busy
              ? "This usually takes a few seconds…"
              : !imageUrl
                ? "Upload an X-ray photo above to enable analysis."
                : !consent
                  ? "Tick the consent box above to enable analysis."
                  : "Ready — tap Analyse. The result is educational, not a diagnosis."}
          </p>
        </div>

        {/* Right: Dual Patient & Doctor AI Results */}
        <div className="space-y-4 min-w-0 w-full">
          {!result ? (
            <div className="card p-6 sm:p-7 text-center space-y-2">
              <p className="text-brass uppercase tracking-widest text-[11px] font-medium">
                How it works
              </p>
              <h2 className="font-display text-3xl font-semibold">
                A plain-language explanation of your X-ray
              </h2>
              <p className="text-sm opacity-75 max-w-md mx-auto leading-relaxed">
                Upload a clear photo of your dental X-ray. You will get a simple explanation of what may be visible, what to do next, and notes you can show Dr. Prachi. It does not replace an in-person examination.
              </p>
            </div>
          ) : (
            <>
              {/* Refusal / Retake Alert if non-X-ray or unclear */}
              {(!result.isDentalXray || result.imageQuality === "unclear") && (
                <div
                  role="alert"
                  className="card p-4 border-red-300 bg-red-50 text-red-900 space-y-1.5"
                >
                  <p className="font-semibold text-sm">
                    {!result.isDentalXray
                      ? "Not a Dental X-Ray — Analysis Refused"
                      : "Image Unclear — Clearer X-Ray Needed"}
                  </p>
                  <p className="text-xs leading-relaxed">
                    {result.imageQualityNote ||
                      "Please upload a sharp, uncropped photo of an actual dental radiograph (OPG, IOPA, or bitewing) taken in even light without glare."}
                  </p>
                </div>
              )}

              {/* Header & View Switcher */}
              <div className="card p-4 space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                        result.mode === "groq"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-amber-50 text-amber-900 border-amber-200"
                      }`}
                    >
                      {result.mode === "groq"
                        ? "Live Groq AI"
                        : "Sample preview — not your result"}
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
                    className="pill !py-1 !px-3 !text-xs !min-h-[34px]"
                    onClick={copyClinicalNotes}
                  >
                    {copied ? "✓ Copied notes" : "Copy clinical notes"}
                  </button>
                </div>

                <p className="text-sm font-medium leading-snug break-words">
                  {result.summary}
                </p>
                {result.imageQualityNote && (
                  <p className="text-xs opacity-75 break-words">
                    <b>Image quality ({result.imageQuality}):</b> {result.imageQualityNote}
                  </p>
                )}

                <div className="inline-flex flex-wrap rounded-full border border-line bg-cream p-1 max-w-full">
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
                      className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                        view === k ? "bg-brass text-white shadow-sm" : "opacity-75 hover:opacity-100"
                      }`}
                      onClick={() => setView(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Follow-up Answer */}
              {result.followUpAnswer && (
                <div className="card p-4 border-brass/40 bg-cream/60 min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-brass font-medium mb-1">
                    AI Answer to Your Question
                  </p>
                  <p className="text-sm leading-relaxed break-words">{result.followUpAnswer}</p>
                </div>
              )}

              {/* Patient Explanation Card */}
              {(view === "both" || view === "patient") && (
                <div className="card p-4 bg-sage/20 border-sage space-y-1.5 min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-ink/70 font-medium">
                    For the Patient (Plain Language)
                  </p>
                  <p className="text-sm leading-relaxed break-words">{result.patientExplanation}</p>
                </div>
              )}

              {/* Doctor Clinical Summary Card */}
              {(view === "both" || view === "doctor") && (
                <div className="card p-4 border-brass/35 space-y-1.5 min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-brass font-medium">
                    For the Doctor (Clinical Observations)
                  </p>
                  <p className="text-sm leading-relaxed break-words">{result.doctorNotes}</p>
                </div>
              )}

              {/* Numbered Observations with Confidence */}
              {result.findings.length > 0 && (
                <div className="card p-4 space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="font-display text-xl font-semibold">
                      Marked Observations
                    </h3>
                    {hasMarkers && (
                      <span className="text-[11px] opacity-65">
                        Tap a numbered pin on the X-ray or below
                      </span>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {result.findings.map((f, idx) => {
                      const isSel = selectedIdx === idx;
                      return (
                        <div
                          key={idx}
                          onClick={() => setSelectedIdx(isSel ? null : idx)}
                          className={`rounded-xl border p-3 space-y-1.5 cursor-pointer transition ${
                            isSel
                              ? "border-brass bg-brass/5 shadow-sm"
                              : "border-line bg-cream/40 hover:border-brass/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold break-words">
                              <span className="inline-grid size-5 place-items-center rounded-full bg-brass text-white text-[11px] shrink-0">
                                {idx + 1}
                              </span>
                              {f.area}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase border ${
                                  CONFIDENCE_BADGE[f.confidence] ?? CONFIDENCE_BADGE.medium
                                }`}
                              >
                                {f.confidence} confidence
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase border ${
                                  SEVERITY_BADGE[f.severity] ?? SEVERITY_BADGE.info
                                }`}
                              >
                                {f.severity}
                              </span>
                            </div>
                          </div>
                          <p className="text-xs opacity-80 break-words">{f.observation}</p>
                          {(view === "both" || view === "patient") && f.patientNote && (
                            <p className="text-xs text-ink/90 pt-1 break-words">
                              <b>Patient:</b> {f.patientNote}
                            </p>
                          )}
                          {(view === "both" || view === "doctor") && f.clinicalNote && (
                            <p className="text-xs text-ink/90 pt-0.5 break-words">
                              <b>Doctor:</b> {f.clinicalNote}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Split Next Steps by View */}
              <div className="card p-4 space-y-3 min-w-0">
                {(view === "both" || view === "patient") && result.patientNextSteps.length > 0 && (
                  <div>
                    <h3 className="font-display text-lg font-semibold mb-1">
                      Next Steps for Patient
                    </h3>
                    <ul className="list-disc ml-5 text-sm space-y-1">
                      {result.patientNextSteps.map((s, i) => (
                        <li key={i} className="break-words">{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {(view === "both" || view === "doctor") && result.doctorNextSteps.length > 0 && (
                  <div className={view === "both" ? "pt-2 border-t border-line/70" : ""}>
                    <h3 className="font-display text-lg font-semibold mb-1 text-brass-dark">
                      Clinical Verification (Doctor)
                    </h3>
                    <ul className="list-disc ml-5 text-sm space-y-1">
                      {result.doctorNextSteps.map((s, i) => (
                        <li key={i} className="break-words">{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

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
                className="card p-4 space-y-2 min-w-0"
              >
                <label className="text-xs font-medium opacity-75 block">
                  Ask a follow-up question about this X-ray
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    className="inp"
                    placeholder="e.g., What is shown near region 1?"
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

              {/* Repeated Disclaimer Below Results */}
              <div className="rounded-xl border border-amber-300/60 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed break-words">
                <b>Important Disclaimer:</b> {result.disclaimer} (Processed via external Groq AI; not stored by this website.)
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
