"use client";

import { useId } from "react";
import { validateIndianPhone } from "@/lib/phone";

type PhoneInputProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  showFeedback?: boolean;
  className?: string;
};

export default function PhoneInput({
  value,
  onChange,
  placeholder = "Phone (10-digit mobile number)",
  required = true,
  showFeedback = true,
  className = "",
}: PhoneInputProps) {
  const hintId = useId();
  const v = validateIndianPhone(value);

  const isValid = showFeedback && v.status === "valid";
  const isInvalid = showFeedback && v.status === "invalid";

  const borderClass = isValid
    ? "border-emerald-600 focus:border-emerald-600 focus:ring-emerald-600/20"
    : isInvalid
      ? "border-red-500 focus:border-red-500 focus:ring-red-500/20"
      : "";

  return (
    <div className={className}>
      <div className="relative">
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          className={`inp pr-24 ${borderClass}`}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          aria-invalid={isInvalid}
          aria-describedby={isValid || isInvalid ? hintId : undefined}
        />
        {(isValid || isInvalid) && (
          <span
            aria-hidden
            className={`pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isValid
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-red-50 text-red-700 border border-red-200"
            }`}
          >
            {isValid ? "✓ Valid" : "✕ Invalid"}
          </span>
        )}
      </div>
      {(isValid || isInvalid) && (
        <p
          id={hintId}
          role={isInvalid ? "alert" : "status"}
          className={`mt-1 text-xs ${
            isValid ? "text-emerald-700" : "text-red-600"
          }`}
        >
          {v.message}
        </p>
      )}
    </div>
  );
}
