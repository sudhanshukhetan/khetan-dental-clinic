export type PhoneValidation = {
  status: "empty" | "valid" | "invalid";
  normalized: string;
  formatted: string;
  message: string;
};

const KNOWN_SEQUENCES = new Set([
  "1234567890",
  "0123456789",
  "9876543210",
  "0987654321",
]);

function formatIndian(digits: string): string {
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/**
 * Validates an Indian mobile number.
 * Accepts optional +91 / 91 / leading 0, spaces, hyphens, or parentheses.
 * Returns normalized 10 digits matching firestore.rules (`^[0-9]{10}$`).
 */
export function validateIndianPhone(raw: string): PhoneValidation {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      status: "empty",
      normalized: "",
      formatted: "",
      message: "",
    };
  }

  // Reject unexpected characters (letters, punctuation other than +, -, (), spaces)
  if (!/^[+\d\s\-()]+$/.test(trimmed)) {
    return {
      status: "invalid",
      normalized: "",
      formatted: "",
      message: "Invalid number — use digits only (no letters or symbols).",
    };
  }

  let digits = trimmed.replace(/\D/g, "");

  // Allow country code +91 / 91 or trunk prefix 0 when full length is provided
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (digits.length < 10) {
    const remaining = 10 - digits.length;
    return {
      status: "invalid",
      normalized: "",
      formatted: "",
      message: `Invalid number — ${digits.length} digit${digits.length === 1 ? "" : "s"} entered (${remaining} more needed).`,
    };
  }

  if (digits.length > 10) {
    return {
      status: "invalid",
      normalized: "",
      formatted: "",
      message: `Invalid number — too many digits (${digits.length}). Enter a 10-digit mobile number.`,
    };
  }

  if (!/^[6-9]/.test(digits)) {
    return {
      status: "invalid",
      normalized: "",
      formatted: "",
      message: "Invalid number — Indian mobile numbers start with 6, 7, 8, or 9.",
    };
  }

  if (/^(\d)\1{9}$/.test(digits) || KNOWN_SEQUENCES.has(digits)) {
    return {
      status: "invalid",
      normalized: "",
      formatted: "",
      message: "Invalid number — please enter a real mobile number.",
    };
  }

  return {
    status: "valid",
    normalized: digits,
    formatted: formatIndian(digits),
    message: `Valid number (${formatIndian(digits)})`,
  };
}
