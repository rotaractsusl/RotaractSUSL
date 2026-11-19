import { NextResponse } from "next/server";
import { JWT } from "google-auth-library";
import { getAdminDb } from "@/lib/firebaseAdmin";

const DEFAULT_FOLDER_NAME = "RotaractSUSL Magazines";

/**
 * Extracts a Google Drive Folder ID from either a full Drive folder URL or a raw ID.
 */
export function extractDriveFolderId(input) {
    if (!input || typeof input !== "string") return "";
    const trimmed = input.trim();
    const urlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (urlMatch && urlMatch[1]) return urlMatch[1];
    const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (idMatch && idMatch[1]) return idMatch[1];
    return trimmed;
}

/**
 * Obtains a Google Drive access token from the Firebase Service Account
 * (requires the target folder to be shared with FIREBASE_CLIENT_EMAIL).
 */
async function getServiceAccountToken() {
    const email = process.env.FIREBASE_CLIENT_EMAIL;
    const rawKey = process.env.FIREBASE_PRIVATE_KEY;
    if (!email || !rawKey) {
        return null;
    }
    const auth = new JWT({
        email,
        key: rawKey.replace(/\\n/g, "\n"),
        scopes: ["https://www.googleapis.com/auth/drive"],
    });
    const tokenRes = await auth.getAccessToken();
    return tokenRes?.token || null;
}

/**
 * Finds or creates the "RotaractSUSL Magazines" folder in Google Drive.
 */
async function ensureMagazinesFolder(accessToken) {
    const query = encodeURIComponent(
        `mimeType='application/vnd.google-apps.folder' and name='${DEFAULT_FOLDER_NAME}' and trashed=false`
    );
    const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`,
        {
            headers: { Authorization: `Bearer ${accessToken}` },
        }
    );

    if (searchRes.ok) {
        const searchData = await searchRes.json();
        if (searchData.files && searchData.files.length > 0) {
            return searchData.files[0].id;
        }
    }

    const createRes = await fetch(
        "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name",
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                name: DEFAULT_FOLDER_NAME,
                mimeType: "application/vnd.google-apps.folder",
            }),
        }
    );

    if (!createRes.ok) {
        const errJson = await createRes.json().catch(() => ({}));
        const msg = errJson?.error?.message || `Failed to create Drive folder (HTTP ${createRes.status})`;
        throw new Error(msg);
    }

    const folderData = await createRes.json();
    return folderData.id;
}

/**
 * Builds a multipart/related body for Google Drive API v3 file upload.
 */
function buildMultipartBody(metadata, fileBuffer, mimeType = "application/pdf") {
    const boundary = `-------rotaract_drive_boundary_${Date.now()}`;
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const metaPart =
        delimiter +
        "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
        JSON.stringify(metadata);

    const fileHeader =
        delimiter +
        `Content-Type: ${mimeType}\r\n` +
        "Content-Transfer-Encoding: binary\r\n\r\n";

    const metaBytes = Buffer.from(metaPart, "utf8");
    const headerBytes = Buffer.from(fileHeader, "utf8");
    const closeBytes = Buffer.from(closeDelimiter, "utf8");

    const body = Buffer.concat([metaBytes, headerBytes, fileBuffer, closeBytes]);
    return { body, boundary };
}

export async function POST(request) {
    try {
        const formData = await request.formData();
        const file = formData.get("file");
        const title = (formData.get("title") || "").toString().trim();
        const oauthAccessToken = (formData.get("accessToken") || "").toString().trim();
        let folderId = extractDriveFolderId((formData.get("folderId") || "").toString());

        if (!file) {
            return NextResponse.json({ error: "No PDF file provided" }, { status: 400 });
        }

        // Load configured folderId from Firestore or env if not passed directly
        if (!folderId) {
            try {
                const adminDb = getAdminDb();
                const driveSnap = await adminDb.collection("adminSettings").doc("googleDrive").get();
                if (driveSnap.exists) {
                    const data = driveSnap.data();
                    if (data?.folderId) {
                        folderId = extractDriveFolderId(data.folderId);
                    }
                }
            } catch {
                // Ignore Firestore config lookup failure
            }
        }
        if (!folderId && process.env.GOOGLE_DRIVE_FOLDER_ID) {
            folderId = extractDriveFolderId(process.env.GOOGLE_DRIVE_FOLDER_ID);
        }

        let accessToken = oauthAccessToken;
        let authMode = "oauth";

        if (!accessToken) {
            accessToken = await getServiceAccountToken();
            authMode = "service_account";
        }

        if (!accessToken) {
            return NextResponse.json(
                {
                    error: "Google Drive is not connected. Please sign in with rotaractsusl@gmail.com to connect Google Drive.",
                },
                { status: 401 }
            );
        }

        if (authMode === "service_account" && !folderId) {
            return NextResponse.json(
                {
                    error: "No shared Google Drive folder configured for Service Account. Please connect rotaractsusl@gmail.com via Google Login or configure a shared Drive Folder.",
                },
                { status: 400 }
            );
        }

        // For OAuth (rotaractsusl@gmail.com), auto-create "RotaractSUSL Magazines" folder if none specified
        if (!folderId && authMode === "oauth") {
            folderId = await ensureMagazinesFolder(accessToken);
        }

        const arrayBuffer = await file.arrayBuffer();
        const fileBuffer = Buffer.from(arrayBuffer);

        const safeFileName = title
            ? `${title.replace(/[\\/:*?"<>|]/g, "-")}.pdf`
            : file.name || `magazine-${Date.now()}.pdf`;

        const metadata = {
            name: safeFileName,
            mimeType: "application/pdf",
            ...(folderId ? { parents: [folderId] } : {}),
        };

        const { body, boundary } = buildMultipartBody(metadata, fileBuffer, "application/pdf");

        const uploadRes = await fetch(
            "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,webContentLink",
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": `multipart/related; boundary=${boundary}`,
                    "Content-Length": body.length.toString(),
                },
                body,
            }
        );

        if (!uploadRes.ok) {
            const errJson = await uploadRes.json().catch(() => ({}));
            const errMsg =
                errJson?.error?.message || `Google Drive upload failed (HTTP ${uploadRes.status})`;
            return NextResponse.json(
                { error: errMsg, status: uploadRes.status },
                { status: uploadRes.status === 401 ? 401 : 500 }
            );
        }

        const uploadedFile = await uploadRes.json();
        const fileId = uploadedFile.id;

        // Make the uploaded PDF readable by anyone with the link so the 3D magazine viewer & download button work publicly
        await fetch(
            `https://www.googleapis.com/drive/v3/files/${fileId}/permissions?supportsAllDrives=true`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    role: "reader",
                    type: "anyone",
                }),
            }
        ).catch((permErr) => {
            console.warn("Could not set public permission on Drive file:", permErr);
        });

        const directPdfUrl = `https://drive.google.com/file/d/${fileId}/preview`;

        return NextResponse.json({
            success: true,
            fileId,
            fileName: uploadedFile.name,
            folderId,
            webViewLink: uploadedFile.webViewLink || directPdfUrl,
            webContentLink:
                uploadedFile.webContentLink ||
                `https://drive.google.com/uc?export=download&id=${fileId}`,
            directPdfUrl,
            authMode,
        });
    } catch (error) {
        console.error("Google Drive upload error:", error);
        return NextResponse.json(
            { error: error.message || "Failed to upload PDF to Google Drive" },
            { status: 500 }
        );
    }
}
