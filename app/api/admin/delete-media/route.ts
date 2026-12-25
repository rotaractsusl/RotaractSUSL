import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { getAuth } from "firebase-admin/auth";
import { deleteR2Objects, R2ConfigError } from "@/lib/r2";

async function ensureRequesterIsPrivileged(req: Request): Promise<boolean> {
  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) return false;
    const idToken = authHeader.substring("Bearer ".length).trim();
    if (!idToken) return false;

    const decoded = await getAuth().verifyIdToken(idToken);
    const uid = decoded.uid;
    const email = (decoded.email || "").toLowerCase().trim();

    const checks = [
      adminDb.collection("admins").doc(uid).get(),
      adminDb.collection("executiveCommittee").doc(uid).get(),
      ...(email
        ? [
            adminDb.collection("admins").doc(email).get(),
            adminDb.collection("executiveCommittee").doc(email).get(),
          ]
        : []),
    ];

    const snaps = await Promise.all(checks);
    if (snaps.some((s) => s.exists)) return true;

    const userSnap = await adminDb.collection("users").doc(uid).get();
    if (userSnap.exists) {
      const role = String(userSnap.data()?.role || "").toLowerCase();
      if (role === "admin" || role === "committee") return true;
    }

    try {
      const secureDoc = await adminDb.collection("adminSettings").doc("secure").get();
      if (secureDoc.exists) {
        const adminEmails = (secureDoc.data()?.adminEmails || []).map((e: string) =>
          String(e).toLowerCase().trim()
        );
        if (email && adminEmails.includes(email)) return true;
      }
    } catch {
      // Ignore fallback read error
    }

    return false;
  } catch (err) {
    console.error("Authentication check failed in delete-media:", err);
    return false;
  }
}

export async function POST(req: Request) {
  try {
    const isPrivileged = await ensureRequesterIsPrivileged(req);
    if (!isPrivileged) {
      return NextResponse.json(
        { error: "Unauthorized: Administrator or Committee privileges required." },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawItems: unknown[] = [
      ...(Array.isArray(body?.urls) ? body.urls : []),
      ...(Array.isArray(body?.keys) ? body.keys : []),
    ];
    const items = rawItems
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .slice(0, 500);

    const allowedPrefixes = Array.isArray(body?.allowedPrefixes)
      ? body.allowedPrefixes.filter((p: unknown): p is string => typeof p === "string" && p.trim().length > 0)
      : undefined;

    if (items.length === 0) {
      return NextResponse.json({ ok: true, deletedCount: 0, failedCount: 0 });
    }

    const result = await deleteR2Objects(items, { allowedPrefixes });
    return NextResponse.json({
      ok: true,
      deletedCount: result.deletedKeys.length,
      failedCount: result.failedKeys.length,
    });
  } catch (error) {
    if (error instanceof R2ConfigError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("R2 delete-media API error:", error);
    return NextResponse.json(
      { error: "Failed to delete media from Cloudflare R2." },
      { status: 500 }
    );
  }
}
