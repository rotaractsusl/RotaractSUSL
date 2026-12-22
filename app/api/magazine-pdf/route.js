import { NextResponse } from "next/server";

/**
 * Checks if a byte buffer contains the "%PDF-" magic signature within the first 1024 bytes.
 */
function hasPdfSignature(uint8Array) {
    if (!uint8Array || uint8Array.length < 5) return false;
    const limit = Math.min(uint8Array.length - 5, 1024);
    for (let i = 0; i <= limit; i++) {
        // %PDF- in ASCII is [0x25, 0x50, 0x44, 0x46, 0x2D]
        if (
            uint8Array[i] === 0x25 &&
            uint8Array[i + 1] === 0x50 &&
            uint8Array[i + 2] === 0x44 &&
            uint8Array[i + 3] === 0x46 &&
            uint8Array[i + 4] === 0x2d
        ) {
            return true;
        }
    }
    return false;
}

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const targetUrl = searchParams.get("url");

    if (!targetUrl) {
        return NextResponse.json({ error: "Missing 'url' query parameter" }, { status: 400 });
    }

    try {
        const parsedInput = new URL(targetUrl.trim());
        if (!["http:", "https:"].includes(parsedInput.protocol)) {
            return NextResponse.json({ error: "Invalid URL protocol" }, { status: 400 });
        }

        const candidateUrls = [];
        if (parsedInput.hostname.includes("dropbox.com")) {
            parsedInput.searchParams.set("dl", "1");
            candidateUrls.push(parsedInput.toString());
        } else {
            candidateUrls.push(parsedInput.toString());
        }

        let pdfBytes = null;
        let lastStatus = 500;

        for (const fetchUrl of candidateUrls) {
            const upstreamResponse = await fetch(fetchUrl, {
                headers: {
                    "User-Agent":
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RotaractSUSL-MagazineViewer/1.0",
                    Accept: "application/pdf,application/octet-stream,*/*",
                },
                redirect: "follow",
            });

            lastStatus = upstreamResponse.status;
            if (!upstreamResponse.ok) continue;

            const arrayBuffer = await upstreamResponse.arrayBuffer();
            const uint8 = new Uint8Array(arrayBuffer);

            if (hasPdfSignature(uint8)) {
                pdfBytes = arrayBuffer;
                break;
            }
        }

        if (!pdfBytes) {
            return NextResponse.json(
                {
                    error: `The URL did not return a valid PDF document (HTTP ${lastStatus}). Please upload the PDF file directly or provide a direct link to a .pdf file.`,
                },
                { status: 422 }
            );
        }

        return new NextResponse(pdfBytes, {
            status: 200,
            headers: {
                "Content-Type": "application/pdf",
                "Cache-Control": "public, max-age=3600, s-maxage=86400",
                "Access-Control-Allow-Origin": "*",
            },
        });
    } catch (error) {
        console.error("Error proxying PDF:", error);
        return NextResponse.json(
            { error: "Failed to load remote PDF file", details: error.message },
            { status: 500 }
        );
    }
}
