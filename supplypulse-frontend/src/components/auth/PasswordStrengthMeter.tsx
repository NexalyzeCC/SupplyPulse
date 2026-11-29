"use client";

import { Check, X } from "lucide-react";
import { validatePasswordStrength } from "@/lib/password";

interface PasswordStrengthMeterProps {
  password: string;
}

export default function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  if (!password) {
    return null;
  }

  const { score, strengthLabel, requirements } = validatePasswordStrength(password);

  // Score colors for the 4 segments:
  // 1: red, 2: amber, 3: blue, 4: emerald
  const getSegmentColor = (segmentIndex: number) => {
    if (score < segmentIndex) {
      return "bg-slate-200 dark:bg-slate-800";
    }
    switch (score) {
      case 1:
        return "bg-rose-500";
      case 2:
        return "bg-amber-500";
      case 3:
        return "bg-blue-500";
      case 4:
        return "bg-emerald-500";
      default:
        return "bg-slate-200 dark:bg-slate-800";
    }
  };

  const getLabelColor = () => {
    switch (score) {
      case 1:
        return "text-rose-600 dark:text-rose-400";
      case 2:
        return "text-amber-600 dark:text-amber-400";
      case 3:
        return "text-blue-600 dark:text-blue-400";
      case 4:
        return "text-emerald-600 dark:text-emerald-400";
      default:
        return "text-slate-500 dark:text-slate-400";
    }
  };

  return (
    <div className="mt-2 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/50">
      {/* Strength Bar & Metric Label */}
      <div className="flex items-center justify-between">
        <span className="font-medium text-slate-600 dark:text-slate-300">
          Password strength:
        </span>
        <span className={`font-semibold ${getLabelColor()}`}>
          {strengthLabel}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        <div className={`h-1.5 rounded-full transition-colors ${getSegmentColor(1)}`} />
        <div className={`h-1.5 rounded-full transition-colors ${getSegmentColor(2)}`} />
        <div className={`h-1.5 rounded-full transition-colors ${getSegmentColor(3)}`} />
        <div className={`h-1.5 rounded-full transition-colors ${getSegmentColor(4)}`} />
      </div>

      {/* Constraints Checklist */}
      <ul className="space-y-1 pt-1 text-slate-600 dark:text-slate-400">
        {requirements.map((req) => (
          <li key={req.id} className="flex items-center gap-1.5">
            {req.met ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <X className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
            )}
            <span className={req.met ? "text-slate-700 dark:text-slate-200" : ""}>
              {req.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
