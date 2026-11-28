import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseKMLString, parseKMZBuffer } from "@/lib/map/kmzParser";

export const runtime = "nodejs";

export async function GET() {
  try {
    const kmzPath = path.join(
      process.cwd(),
      "public",
      "data",
      "NH-753B-Alignment-R11.kmz"
    );
    const buffer = await fs.readFile(kmzPath);
    const parsed = await parseKMZBuffer(buffer, "NH-753B Alignment R11");
    return NextResponse.json(parsed);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to parse NH-753B KMZ alignment file",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing .kmz or .kml file in formData" },
        { status: 400 }
      );
    }

    const fileName = file.name.toLowerCase();
    const arrayBuffer = await file.arrayBuffer();

    if (fileName.endsWith(".kmz")) {
      const parsed = await parseKMZBuffer(arrayBuffer, file.name);
      return NextResponse.json(parsed);
    }
    if (fileName.endsWith(".kml")) {
      const text = new TextDecoder().decode(arrayBuffer);
      const parsed = parseKMLString(text, file.name);
      return NextResponse.json(parsed);
    }

    return NextResponse.json(
      { error: "Unsupported file type. Upload a .kmz or .kml file." },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to parse alignment file",
      },
      { status: 500 }
    );
  }
}
