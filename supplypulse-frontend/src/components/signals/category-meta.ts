import {
  Link2,
  Baby,
  Banknote,
  HardHat,
  Leaf,
  Ban,
  BarChart3,
  Factory,
  Scale,
  Users,
  Newspaper,
  type LucideIcon,
} from "lucide-react";
import type { RiskCategory } from "@/lib/risk-categories";

/** Icon and pill colours per risk category (labels: src/lib/risk-categories.ts). */
export const CATEGORY_META: Record<RiskCategory, { icon: LucideIcon; badgeCls: string }> = {
  forced_labour: {
    icon: Link2,
    badgeCls: "bg-rose-50 text-rose-800 ring-1 ring-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-900/55",
  },
  child_labour: {
    icon: Baby,
    badgeCls: "bg-fuchsia-50 text-fuchsia-800 ring-1 ring-fuchsia-100 dark:bg-fuchsia-950/40 dark:text-fuchsia-300 dark:ring-fuchsia-900/55",
  },
  wages_hours: {
    icon: Banknote,
    badgeCls: "bg-amber-50 text-amber-800 ring-1 ring-amber-100 dark:bg-amber-950/35 dark:text-amber-300 dark:ring-amber-900/50",
  },
  health_safety: {
    icon: HardHat,
    badgeCls: "bg-yellow-50 text-yellow-800 ring-1 ring-yellow-100 dark:bg-yellow-950/35 dark:text-yellow-300 dark:ring-yellow-900/50",
  },
  environment: {
    icon: Leaf,
    badgeCls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-100 dark:bg-emerald-950/35 dark:text-emerald-300 dark:ring-emerald-900/50",
  },
  sanctions_trade: {
    icon: Ban,
    badgeCls: "bg-red-50 text-red-800 ring-1 ring-red-100 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-900/55",
  },
  financial: {
    icon: BarChart3,
    badgeCls: "bg-orange-50 text-orange-800 ring-1 ring-orange-100 dark:bg-orange-950/35 dark:text-orange-300 dark:ring-orange-900/50",
  },
  operational: {
    icon: Factory,
    badgeCls: "bg-cyan-50 text-cyan-800 ring-1 ring-cyan-100 dark:bg-cyan-950/35 dark:text-cyan-300 dark:ring-cyan-900/50",
  },
  legal: {
    icon: Scale,
    badgeCls: "bg-purple-50 text-purple-700 ring-1 ring-purple-100 dark:bg-purple-950/40 dark:text-purple-300 dark:ring-purple-900/55",
  },
  leadership: {
    icon: Users,
    badgeCls: "bg-pink-50 text-pink-800 ring-1 ring-pink-100 dark:bg-pink-950/35 dark:text-pink-300 dark:ring-pink-900/50",
  },
  news: {
    icon: Newspaper,
    badgeCls: "bg-blue-50 text-blue-700 ring-1 ring-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/55",
  },
};

/** Meta for a stored type; unknown values fall back to "news". */
export function categoryMeta(type: string) {
  return CATEGORY_META[type as RiskCategory] ?? CATEGORY_META.news;
}
