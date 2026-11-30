import { NextRequest, NextResponse } from "next/server";
import { guard, readJsonLimited } from "@/lib/server/auth";
import type { GeneratedReport, Observation } from "@/lib/types";

export const runtime = "nodejs";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeShareUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return undefined;
}

export async function POST(req: NextRequest) {
  // Sends mail from our sender address: signed-in users only, and tightly rate limited.
  const g = await guard(req, "email", 5, 10 * 60_000);
  if (g.response) return g.response;
  try {
    const parsed = await readJsonLimited<{
      to?: string;
      report?: GeneratedReport;
      observations?: Observation[];
      shareUrl?: string;
    }>(req, 1024 * 1024);
    if (parsed.response) return parsed.response;
    const body = parsed.data;

    const to = body.to?.trim();
    const report = body.report;
    const observations = Array.isArray(body.observations)
      ? body.observations
      : [];

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !report) {
      return NextResponse.json(
        { error: "Valid recipient email and report are required" },
        { status: 400 }
      );
    }

    const safeShareUrl = sanitizeShareUrl(body.shareUrl);

    const criticalCount = observations.filter(
      (o) => o.severity === "critical"
    ).length;
    const majorCount = observations.filter(
      (o) => o.severity === "major"
    ).length;

    const subject = `[NHAI DPR-IQ] ${report.highwayCode} Audit Report — ${report.approvalStatus} (${report.consistencyScore}%)`.replace(/[\r\n]+/g, " ").slice(0, 200);
    const plainBody = [
      `NHAI DPR-IQ Technical Audit Summary`,
      `Project: ${report.projectName} (${report.highwayCode})`,
      `Approval Status: ${report.approvalStatus}`,
      `Consistency Score: ${report.consistencyScore}%`,
      `Findings: ${observations.length} total (${criticalCount} Critical, ${majorCount} Major)`,
      ``,
      `Executive Summary:`,
      report.executiveSummary,
      ``,
      ...(safeShareUrl ? [`View Full Report: ${safeShareUrl}`] : []),
    ].join("\n");

    const resendKey = process.env.RESEND_API_KEY;
    if (!resendKey) {
      const mailtoUrl = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainBody)}`;
      return NextResponse.json({
        sent: false,
        fallback: "mailto",
        mailtoUrl,
      });
    }

    const html = `
      <div style="font-family:system-ui,sans-serif;max-width:640px;margin:0 auto;color:#0f172a;">
        <h2 style="color:#2563eb;margin-bottom:4px;">NHAI DPR-IQ Technical Audit Summary</h2>
        <p style="margin:0 0 16px;color:#475569;"><strong>${escapeHtml(report.projectName)}</strong> (${escapeHtml(report.highwayCode)})</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:16px;">
          <p style="margin:4px 0;"><strong>Status:</strong> ${escapeHtml(report.approvalStatus)}</p>
          <p style="margin:4px 0;"><strong>Consistency Score:</strong> ${Number(report.consistencyScore)}%</p>
          <p style="margin:4px 0;"><strong>Findings:</strong> ${observations.length} total (${criticalCount} Critical, ${majorCount} Major)</p>
        </div>
        <h3>Executive Summary</h3>
        <p style="line-height:1.6;">${escapeHtml(report.executiveSummary)}</p>
        ${safeShareUrl ? `<p style="margin-top:20px;"><a href="${escapeHtml(safeShareUrl)}" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">View Full Shared Report</a></p>` : ""}
      </div>
    `;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL ?? "DPR-IQ <onboarding@resend.dev>",
        to: [to],
        subject,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Resend API error (${res.status}): ${errText.slice(0, 200)}`);
    }

    return NextResponse.json({ sent: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send email" },
      { status: 500 }
    );
  }
}
