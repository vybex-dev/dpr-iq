import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";

export const runtime = "nodejs";

const NHAI_ROOT = path.resolve(process.cwd(), "..");
const SEARCH_DIRS = [
  "Technical Schedules (PDF Files)",
  "PATSC Documents",
  "Plan & Profile & Alignment Data",
  "Reports",
  "Typical Cross Sections",
];

async function findPdfByName(safeName: string): Promise<string | null> {
  for (const dir of SEARCH_DIRS) {
    const candidate = path.join(NHAI_ROOT, dir, safeName);
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // continue searching
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  const rawName = req.nextUrl.searchParams.get("fileName") ?? "";
  const safeName = path.basename(rawName).trim();

  if (!safeName || !safeName.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json(
      { error: "Valid PDF fileName is required" },
      { status: 400 }
    );
  }

  const foundPath = await findPdfByName(safeName);
  if (!foundPath) {
    return NextResponse.json({ error: "PDF not found" }, { status: 404 });
  }

  const buffer = await fs.readFile(foundPath);
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
