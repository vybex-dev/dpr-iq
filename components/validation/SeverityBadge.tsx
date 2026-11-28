"use client";

import {
  AlertOctagon,
  AlertTriangle,
  AlertCircle,
  Info,
} from "lucide-react";
import { SEVERITY_CONFIG, type Severity } from "@/lib/types";

const ICONS: Record<Severity, React.ElementType> = {
  critical: AlertOctagon,
  major: AlertTriangle,
  minor: AlertCircle,
  advisory: Info,
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const cfg = SEVERITY_CONFIG[severity] ?? SEVERITY_CONFIG.advisory;
  const Icon = ICONS[severity] ?? Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {cfg.label}
    </span>
  );
}
