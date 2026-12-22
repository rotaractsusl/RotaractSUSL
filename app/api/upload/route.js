import { NextResponse } from "next/server";
import { uploadBufferToR2, R2ValidationError, R2ConfigError } from "@/lib/r2";

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folder = (formData.get("folder") || "Projects/General").toString();

    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await uploadBufferToR2({
      buffer,
      contentType: file.type,
      folder,
      fileName: file.name,
    });

    return NextResponse.json({
      url: result.url,
      secure_url: result.url,
      key: result.key,
      public_id: result.key,
    });
  } catch (error) {
    if (error instanceof R2ValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof R2ConfigError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("R2 upload API error:", error);
    return NextResponse.json(
      { error: "Upload failed", details: error?.message || "Unknown error" },
      { status: 500 }
    );
  }
}
