import { NextResponse } from "next/server";
import { createPresignedUploadUrl, R2ValidationError, R2ConfigError } from "@/lib/r2";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { fileName, contentType, folder, fileSize } = body || {};

    const result = await createPresignedUploadUrl({
      fileName,
      contentType,
      folder: folder || "Projects/General",
      fileSize: typeof fileSize === "number" ? fileSize : undefined,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof R2ValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof R2ConfigError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("R2 presign API error:", error);
    return NextResponse.json(
      { error: "Failed to create upload URL", details: error?.message || "Unknown error" },
      { status: 500 }
    );
  }
}
