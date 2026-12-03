// Plain TypeScript with no imports: used by the complete-joining edge function
// and by the app's joining form, so both apply the same rules.

export interface JoiningForm {
  fullName: string;
  personalEmail: string;
  phone: string;
  whatsappNumber: string;
  dateOfBirth: string;
  gender: string;
  maritalStatus: string;
  address: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  pan: string;
  aadhaar: string;
  uan: string;
  accountHolder: string;
  accountNumber: string;
  ifsc: string;
}

export const EMPTY_JOINING_FORM: JoiningForm = {
  fullName: "", personalEmail: "", phone: "", whatsappNumber: "",
  dateOfBirth: "", gender: "", maritalStatus: "",
  address: "", emergencyName: "", emergencyRelation: "", emergencyPhone: "",
  pan: "", aadhaar: "", uan: "",
  accountHolder: "", accountNumber: "", ifsc: "",
};

/** Trims everything, and removes spaces and fixes case in codes and numbers. */
export function cleanJoiningForm(input: Record<string, unknown>): JoiningForm {
  const out = { ...EMPTY_JOINING_FORM };
  for (const key of Object.keys(out) as (keyof JoiningForm)[]) {
    const value = input[key];
    out[key] = typeof value === "string" ? value.trim().slice(0, 500) : "";
  }
  out.personalEmail = out.personalEmail.toLowerCase();
  for (const key of ["pan", "aadhaar", "uan", "accountNumber", "ifsc"] as const) {
    out[key] = out[key].replace(/[\s-]/g, "").toUpperCase();
  }
  return out;
}

const PHONE = /^\+?[\d\s-]{10,16}$/;

/** The first problem with a cleaned form, or null when it can be submitted. */
export function joiningFormError(f: JoiningForm): string | null {
  if (!f.fullName) return "Enter your full name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.personalEmail)) return "Enter a valid personal email.";
  if (!PHONE.test(f.phone)) return "Enter a valid phone number.";
  if (f.whatsappNumber && !PHONE.test(f.whatsappNumber)) return "Enter a valid WhatsApp number.";
  const born = /^\d{4}-\d{2}-\d{2}$/.test(f.dateOfBirth) ? Date.parse(f.dateOfBirth) : NaN;
  if (Number.isNaN(born) || born > Date.now() - 14 * 365 * 86400000) return "Enter your date of birth.";
  if (!["male", "female", "other"].includes(f.gender)) return "Choose your gender.";
  if (!["single", "married"].includes(f.maritalStatus)) return "Choose your marital status.";
  if (!f.address) return "Enter your address.";
  if (!f.emergencyName || !f.emergencyRelation) return "Enter your emergency contact's name and relation.";
  if (!PHONE.test(f.emergencyPhone)) return "Enter a valid phone number for your emergency contact.";
  if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(f.pan)) return "Enter a valid PAN, like ABCDE1234F.";
  if (!/^\d{12}$/.test(f.aadhaar)) return "Enter your 12-digit Aadhaar number.";
  if (f.uan && !/^\d{12}$/.test(f.uan)) return "UAN must be 12 digits. Leave it empty if you don't have one.";
  if (!f.accountHolder) return "Enter the bank account holder's name.";
  if (!/^\d{9,18}$/.test(f.accountNumber)) return "Enter a valid bank account number.";
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(f.ifsc)) return "Enter a valid IFSC, like HDFC0001234.";
  return null;
}

/** "Asha R. Kulkarni" → "asha.kulkarni@acme.com"; attempt 1 → "asha.kulkarni2@…". */
export function loginAddress(fullName: string, domain: string, attempt = 0): string {
  const words = fullName
    .normalize("NFKD")
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);
  const name = (words.length > 1 ? `${words[0]}.${words[words.length - 1]}` : words[0] ?? "employee").slice(0, 50);
  return `${name}${attempt > 0 ? attempt + 1 : ""}@${domain}`;
}

export function isEmailDomain(domain: string): boolean {
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain);
}
