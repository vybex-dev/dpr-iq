import { guard, readJsonLimited } from "@/lib/server/auth";
import { NextRequest, NextResponse } from "next/server";
import { generateStructuredJSON } from "@/lib/ai/llm";
import type { ApprovalStatus, Observation } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM_PROMPT = `You are a Chief Engineer / Technical Reviewer preparing an official NHAI DPR Audit Report.
Based on the project details and validation observations, synthesize:
1. "executiveSummary": A formal 3-4 sentence technical executive summary of the DPR review findings, overall compliance posture, and readiness for EPC/HAM bidding.
2. "keyRisks": 3-5 concise, high-impact engineering or contractual risks identified.
3. "recommendations": 3-5 concrete, actionable pre-approval recommendations.

Return strictly valid JSON:
{
  "executiveSummary": "string",
  "keyRisks": ["string"],
  "recommendations": ["string"]
}`;

function determineApprovalStatus(
  observations: Observation[],
  consistencyScore: number
): ApprovalStatus {
  const openCritical = observations.filter(
    (o) => o.severity === "critical" && o.status !== "resolved" && o.status !== "waived"
  ).length;
  const openMajor = observations.filter(
    (o) => o.severity === "major" && o.status !== "resolved" && o.status !== "waived"
  ).length;

  if (openCritical > 0 || consistencyScore < 60) {
    return "Revision Required";
  }
  if (openMajor > 2 || consistencyScore < 85) {
    return "Conditional Approval";
  }
  return "Approved with Minor Comments";
}

export async function POST(req: NextRequest) {
  const g = await guard(req, "report", 10, 60_000);
  if (g.response) return g.response;
  try {
    const parsed = await readJsonLimited<{
      projectName?: string;
      highwayCode?: string;
      consistencyScore?: number;
      documentCount?: number;
      observations?: Observation[];
    }>(req, 2 * 1024 * 1024);
    if (parsed.response) return parsed.response;
    const body = parsed.data;

    const projectName = body.projectName || "NHAI Highway Project";
    const highwayCode = body.highwayCode || "NH";
    const consistencyScore = body.consistencyScore ?? 0;
    const documentCount = body.documentCount ?? 0;
    const observations = Array.isArray(body.observations)
      ? body.observations
      : [];

    const approvalStatus = determineApprovalStatus(
      observations,
      consistencyScore
    );

    const compactObs = observations.slice(0, 20).map((o) => ({
      severity: o.severity,
      checkType: o.checkType,
      title: o.title,
      sourceDoc: o.sourceDoc,
      codeReference: o.codeReference,
      suggestedAction: o.suggestedAction,
    }));

    try {
      const { data } = await generateStructuredJSON<{
        executiveSummary?: string;
        keyRisks?: string[];
        recommendations?: string[];
      }>({
        systemPrompt: SYSTEM_PROMPT,
        userPrompt: JSON.stringify({
          projectName,
          highwayCode,
          consistencyScore,
          documentCount,
          totalObservations: observations.length,
          approvalStatus,
          observations: compactObs,
        }),
      });

      return NextResponse.json({
        success: true,
        report: {
          projectName,
          highwayCode,
          consistencyScore,
          approvalStatus,
          executiveSummary:
            data.executiveSummary ||
            `Automated technical review of ${projectName} (${highwayCode}) across ${documentCount} documents yielded a consistency score of ${consistencyScore}% with ${observations.length} observations.`,
          keyRisks: Array.isArray(data.keyRisks) ? data.keyRisks : [],
          recommendations: Array.isArray(data.recommendations)
            ? data.recommendations
            : [],
        },
      });
    } catch {
      // Deterministic fallback
      const criticalCount = observations.filter(
        (o) => o.severity === "critical"
      ).length;
      const majorCount = observations.filter(
        (o) => o.severity === "major"
      ).length;

      return NextResponse.json({
        success: true,
        report: {
          projectName,
          highwayCode,
          consistencyScore,
          approvalStatus,
          executiveSummary: `Automated DPR-IQ audit for ${projectName} (${highwayCode}) reviewed ${documentCount} uploaded project documents and identified ${observations.length} observations (${criticalCount} Critical, ${majorCount} Major), resulting in an overall consistency score of ${consistencyScore}%.`,
          keyRisks: observations
            .slice(0, 4)
            .map((o) => `${o.title} (${o.sourceDoc})`),
          recommendations: observations
            .filter((o) => o.suggestedAction)
            .slice(0, 4)
            .map((o) => o.suggestedAction as string),
        },
      });
    }
  } catch (error) {
    console.error("Report generation error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to generate report",
      },
      { status: 500 }
    );
  }
}
