import { NextResponse } from "next/server";
import {
  extractR2Key,
  createPresignedDownloadUrl,
  R2ValidationError,
  R2ConfigError,
} from "@/lib/r2";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawUrl = searchParams.get("url") || "";
    const rawName = searchParams.get("name") || "";

    const key = extractR2Key(rawUrl);
    if (!key || !key.startsWith("Magazines/PDFs/") || !key.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json(
        { error: "Invalid magazine PDF download target." },
        { status: 400 }
      );
    }

    const baseName =
      rawName
        .trim()
        .replace(/[^a-zA-Z0-9\s._-]/g, "")
        .replace(/\s+/g, "-") || key.split("/").pop() || "Rotaract-SUSL-Magazine.pdf";
    const safeFileName = baseName.toLowerCase().endsWith(".pdf") ? baseName : `${baseName}.pdf`;

    const signedUrl = await createPresignedDownloadUrl({
      key,
      fileName: safeFileName,
      expiresIn: 300,
    });

    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof R2ValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof R2ConfigError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Magazine download redirect error:", error);
    return NextResponse.json(
      { error: "Failed to initialize magazine download." },
      { status: 500 }
    );
  }
}
