export interface PasswordRequirement {
  id: string;
  label: string;
  met: boolean;
}

export interface PasswordValidationResult {
  isValid: boolean;
  score: number; // 0 to 4
  strengthLabel: "Very Weak" | "Weak" | "Fair" | "Good" | "Strong";
  requirements: PasswordRequirement[];
  errorMessage: string | null;
}

/**
 * Validates password constraints for registration:
 * - Minimum 8 characters
 * - At least one capital letter (A-Z)
 * - At least one simple letter (a-z)
 * - At least one number (0-9)
 * - At least one special character (e.g. !@#$%^&*...)
 */
export function validatePasswordStrength(password: string): PasswordValidationResult {
  const requirements: PasswordRequirement[] = [
    {
      id: "length",
      label: "At least 8 characters",
      met: password.length >= 8,
    },
    {
      id: "uppercase",
      label: "At least one capital letter (A-Z)",
      met: /[A-Z]/.test(password),
    },
    {
      id: "lowercase",
      label: "At least one simple letter (a-z)",
      met: /[a-z]/.test(password),
    },
    {
      id: "number",
      label: "At least one number (0-9)",
      met: /[0-9]/.test(password),
    },
    {
      id: "special",
      label: "At least one special character (!@#$%...)",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];

  const metCount = requirements.filter((r) => r.met).length;
  const isValid = metCount === requirements.length;

  let score = 0;
  if (password.length > 0) {
    if (metCount <= 2) {
      score = 1; // Weak
    } else if (metCount === 3 || metCount === 4) {
      score = 2; // Fair
    } else if (metCount === 5 && password.length < 12) {
      score = 3; // Good
    } else if (metCount === 5 && password.length >= 12) {
      score = 4; // Strong
    }
  }

  const strengthLabels: Array<"Very Weak" | "Weak" | "Fair" | "Good" | "Strong"> = [
    "Very Weak",
    "Weak",
    "Fair",
    "Good",
    "Strong",
  ];

  const missing = requirements.filter((r) => !r.met).map((r) => r.label);
  const errorMessage = isValid
    ? null
    : `Password must meet all requirements: ${missing.join(", ")}.`;

  return {
    isValid,
    score,
    strengthLabel: strengthLabels[score],
    requirements,
    errorMessage,
  };
}
