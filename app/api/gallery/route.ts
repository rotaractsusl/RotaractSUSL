import { NextResponse } from "next/server";
import { isR2Configured, listR2Images, R2ValidationError } from "@/lib/r2";

function resolveFolderFromBody(body: Record<string, unknown>): string {
  if (typeof body.folder === "string" && body.folder.trim()) {
    return body.folder.trim();
  }
  if (typeof body.expression === "string") {
    const match = body.expression.match(/(?:asset_folder|folder)\s*=\s*"([^"]+)"/i);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return "Gallery";
}

export async function GET() {
  if (!isR2Configured()) {
    return NextResponse.json({ images: [], configured: false });
  }

  try {
    const images = await listR2Images({ prefix: "Gallery", maxKeys: 500 });
    return NextResponse.json({ images });
  } catch (error: unknown) {
    if (error instanceof R2ValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Gallery GET error:", error);
    return NextResponse.json(
      { error: "Failed to fetch images", details: message },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!isR2Configured()) {
    return NextResponse.json({ images: [], configured: false });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const folder = resolveFolderFromBody(body);
    const maxResults = Number(body.max_results) || 500;

    const images = await listR2Images({ prefix: folder, maxKeys: maxResults });
    return NextResponse.json({ images });
  } catch (error: unknown) {
    if (error instanceof R2ValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Gallery POST error:", error);
    return NextResponse.json(
      { error: "Failed to fetch images", details: message },
      { status: 500 }
    );
  }
}
