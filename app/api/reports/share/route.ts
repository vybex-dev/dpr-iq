import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import {
  getSharedReportSnapshot,
  saveSharedReportSnapshot,
  type SharedReportSnapshot,
} from "@/lib/share/shareStore";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      projectId?: string;
      report?: SharedReportSnapshot["report"];
      observations?: SharedReportSnapshot["observations"];
      documents?: SharedReportSnapshot["documents"];
    };

    if (!body.projectId || !body.report) {
      return NextResponse.json(
        { error: "projectId and report are required" },
        { status: 400 }
      );
    }

    const token = crypto.randomBytes(12).toString("hex");
    await saveSharedReportSnapshot({
      token,
      projectId: body.projectId,
      createdAt: new Date().toISOString(),
      report: body.report,
      observations: Array.isArray(body.observations) ? body.observations : [],
      documents: Array.isArray(body.documents) ? body.documents : [],
    });

    const sharePath = `/reports/${encodeURIComponent(body.projectId)}?token=${token}`;
    return NextResponse.json({ token, sharePath });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create share link" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const projectId = searchParams.get("projectId") ?? "";
  const token = searchParams.get("token") ?? "";

  if (!projectId || !token) {
    return NextResponse.json(
      { error: "Missing projectId or token" },
      { status: 400 }
    );
  }

  const snapshot = await getSharedReportSnapshot(projectId, token);
  if (!snapshot) {
    return NextResponse.json(
      { error: "Shared report not found or token expired" },
      { status: 404 }
    );
  }

  return NextResponse.json(snapshot);
}
