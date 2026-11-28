"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { parseChainageKm } from "@/lib/map/kmzParser";
import type {
  CheckType,
  DocumentCategory,
  Observation,
  ProjectDocument,
  Severity,
} from "@/lib/types";

interface DashboardAnalyticsProps {
  documents: ProjectDocument[];
  observations: Observation[];
  avgConsistency: number | null;
}

const RADAR_CATEGORIES: Array<{ key: DocumentCategory; label: string }> = [
  { key: "dpr", label: "DPR" },
  { key: "schedule_a", label: "Sched A" },
  { key: "schedule_b", label: "Sched B" },
  { key: "schedule_c", label: "Sched C" },
  { key: "schedule_d", label: "Sched D" },
  { key: "boq", label: "BOQ" },
  { key: "drawing", label: "Drawings" },
];

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 4,
  major: 3,
  minor: 2,
  advisory: 1,
};

const HEATMAP_STYLES: Record<number, string> = {
  0: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
  1: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  2: "bg-yellow-500/15 text-yellow-500 border-yellow-500/30",
  3: "bg-orange-500/20 text-orange-400 border-orange-500/35",
  4: "bg-red-500/25 text-red-400 border-red-500/40",
};

export function DashboardAnalytics({
  documents,
  observations,
  avgConsistency,
}: DashboardAnalyticsProps) {
  // 1. Document Coverage Radar Data
  const radarData = useMemo(() => {
    return RADAR_CATEGORIES.map(({ key, label }) => {
      const catDocs = documents.filter((d) => d.category === key);
      const docNames = new Set(catDocs.map((d) => d.fileName.toLowerCase()));
      const baseCoverage = catDocs.length > 0 ? 60 : 15;

      const countCheck = (type: CheckType) => {
        const hits = observations.filter(
          (o) =>
            o.checkType === type &&
            (docNames.has(o.sourceDoc.toLowerCase()) ||
              o.sourceDoc.toLowerCase().includes(label.toLowerCase()))
        ).length;
        return Math.min(100, baseCoverage + hits * 15);
      };

      return {
        category: label,
        Technical: countCheck("technical"),
        Schedule: countCheck("schedule"),
        Completeness: countCheck("completeness"),
        Quantity: countCheck("quantity"),
      };
    });
  }, [documents, observations]);

  // 2. Observation Timeline (per validation stage)
  const timelineData = useMemo(() => {
    const stages: Array<{ key: CheckType; label: string }> = [
      { key: "completeness", label: "Completeness" },
      { key: "technical", label: "Technical / IRC" },
      { key: "schedule", label: "Schedule Cross" },
      { key: "quantity", label: "Quantity / BOQ" },
    ];
    let cumulative = 0;
    return stages.map((st) => {
      const count = observations.filter((o) => o.checkType === st.key).length;
      cumulative += count;
      return {
        stage: st.label,
        stageFindings: count,
        cumulative,
      };
    });
  }, [observations]);

  // 3. Consistency Trend (open -> resolved progression)
  const consistencyTrendData = useMemo(() => {
    const total = observations.length || 1;
    const resolvedNow = observations.filter((o) => o.status === "resolved").length;
    const currentScore = avgConsistency ?? 65;
    const baseScore = Math.max(30, currentScore - Math.round((resolvedNow / total) * 20));

    return [
      { step: "Baseline", score: baseScore },
      { step: "25% Resolved", score: Math.min(100, baseScore + 8) },
      { step: "50% Resolved", score: Math.min(100, baseScore + 17) },
      { step: "75% Resolved", score: Math.min(100, baseScore + 26) },
      { step: "100% Resolved", score: Math.min(100, Math.max(92, baseScore + 34)) },
    ];
  }, [observations, avgConsistency]);

  // 4. Issue Heat Map (Chainage Bands vs Check Types)
  const heatMapRows = useMemo(() => {
    const bands = [
      { label: "Km 116–125", min: 116, max: 125 },
      { label: "Km 125–135", min: 125, max: 135 },
      { label: "Km 135–145", min: 135, max: 145 },
      { label: "Km 145–160", min: 145, max: 160 },
      { label: "Km 160–173", min: 160, max: 175 },
      { label: "Corridor-Wide", min: -1, max: -1 },
    ];
    const checkCols: Array<{ key: CheckType; label: string }> = [
      { key: "completeness", label: "Completeness" },
      { key: "technical", label: "Technical" },
      { key: "schedule", label: "Schedule" },
      { key: "quantity", label: "Quantity" },
    ];

    return {
      cols: checkCols,
      rows: bands.map((band) => {
        const cells = checkCols.map((col) => {
          const matched = observations.filter((o) => {
            if (o.checkType !== col.key) return false;
            const km =
              parseChainageKm(o.title) ?? parseChainageKm(o.description);
            if (band.min === -1) return km === null || km < 116 || km > 175;
            return km !== null && km >= band.min && km < band.max;
          });
          const maxRank = matched.reduce(
            (acc, o) => Math.max(acc, SEVERITY_RANK[o.severity]),
            0
          );
          return {
            key: col.key,
            count: matched.length,
            rank: maxRank,
          };
        });
        return { band: band.label, cells };
      }),
    };
  }, [observations]);

  return (
    <div className="space-y-4">
      {/* Row 1: 3 Recharts Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Panel 1: Document Coverage Radar */}
        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-foreground">
              Document Coverage Radar
            </h3>
            <p className="text-[11px] text-muted">
              Check coverage across DPR, Schedules A–D, BOQ &amp; Drawings
            </p>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="rgba(148,163,184,0.2)" />
                <PolarAngleAxis
                  dataKey="category"
                  tick={{ fontSize: 10, fill: "#94A3B8" }}
                />
                <PolarRadiusAxis
                  angle={30}
                  domain={[0, 100]}
                  tick={false}
                  axisLine={false}
                />
                <Radar
                  name="Technical"
                  dataKey="Technical"
                  stroke="#2563EB"
                  fill="#2563EB"
                  fillOpacity={0.25}
                />
                <Radar
                  name="Schedule"
                  dataKey="Schedule"
                  stroke="#8B5CF6"
                  fill="#8B5CF6"
                  fillOpacity={0.2}
                />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgb(16,18,24)",
                    borderColor: "rgb(34,38,50)",
                    borderRadius: 10,
                    fontSize: 11,
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Panel 2: Observation Timeline */}
        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-foreground">
              Observation Timeline
            </h3>
            <p className="text-[11px] text-muted">
              Findings discovered per validation stage
            </p>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timelineData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.15)"
                />
                <XAxis
                  dataKey="stage"
                  tick={{ fontSize: 10, fill: "#94A3B8" }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: "#94A3B8" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgb(16,18,24)",
                    borderColor: "rgb(34,38,50)",
                    borderRadius: 10,
                    fontSize: 11,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative"
                  name="Cumulative"
                  stroke="#2563EB"
                  fill="#2563EB"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="stageFindings"
                  name="Stage Count"
                  stroke="#F97316"
                  fill="#F97316"
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Panel 3: Consistency Trend */}
        <div className="surface-card rounded-2xl p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-foreground">
              Consistency Trend
            </h3>
            <p className="text-[11px] text-muted">
              Projected score improvement as findings are resolved
            </p>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={consistencyTrendData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.15)"
                />
                <XAxis
                  dataKey="step"
                  tick={{ fontSize: 10, fill: "#94A3B8" }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: "#94A3B8" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgb(16,18,24)",
                    borderColor: "rgb(34,38,50)",
                    borderRadius: 10,
                    fontSize: 11,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="score"
                  name="Consistency %"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#10B981" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Issue Heat Map */}
      <div className="surface-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-foreground">
              Issue Heat Map — Highway Chainages vs. Check Types
            </h3>
            <p className="text-[11px] text-muted">
              Cell color indicates highest severity flagged in each chainage band
            </p>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-medium">
            <span className="px-2 py-0.5 rounded border border-red-500/40 bg-red-500/20 text-red-400">
              Critical
            </span>
            <span className="px-2 py-0.5 rounded border border-orange-500/35 bg-orange-500/20 text-orange-400">
              Major
            </span>
            <span className="px-2 py-0.5 rounded border border-yellow-500/30 bg-yellow-500/15 text-yellow-500">
              Minor
            </span>
            <span className="px-2 py-0.5 rounded border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
              Clean
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-separate border-spacing-1.5">
            <thead>
              <tr className="text-[11px] text-muted">
                <th className="text-left font-semibold px-2 py-1">
                  Chainage Band
                </th>
                {heatMapRows.cols.map((col) => (
                  <th key={col.key} className="text-center font-semibold px-2 py-1">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heatMapRows.rows.map((row) => (
                <tr key={row.band}>
                  <td className="font-mono text-[11px] font-medium text-foreground px-2 py-1.5 whitespace-nowrap">
                    {row.band}
                  </td>
                  {row.cells.map((cell) => (
                    <td key={cell.key} className="text-center">
                      <div
                        className={`rounded-lg border px-2 py-1.5 font-mono text-[11px] font-semibold ${HEATMAP_STYLES[cell.rank]}`}
                      >
                        {cell.count > 0 ? `${cell.count} issue${cell.count > 1 ? "s" : ""}` : "0"}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
