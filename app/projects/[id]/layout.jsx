import { adminDb } from "@/lib/firebaseAdmin";

const SITE_URL = "https://rotaractsusl.org";

export async function generateMetadata({ params }) {
    try {
        const resolvedParams = await params;
        const rawParam = resolvedParams?.id ? decodeURIComponent(String(resolvedParams.id)) : "";
        if (!rawParam) {
            return {
                title: "Projects | Rotaract SUSL",
            };
        }

        // Project URLs use "<slug>-<firestoreId>" (e.g. "inception-26-1yMSzxBSyFUGe9ZyQ4G5") or raw "<firestoreId>"
        const extractedId = rawParam.includes("-")
            ? rawParam.split("-").pop() || rawParam
            : rawParam;

        let docSnap = await adminDb.collection("events").doc(extractedId).get();
        if (!docSnap.exists && extractedId !== rawParam) {
            docSnap = await adminDb.collection("events").doc(rawParam).get();
        }
        if (!docSnap.exists) {
            return {
                title: "Project Not Found | Rotaract SUSL",
            };
        }

        const data = docSnap.data() || {};
        const title = data.title || data.name || "Rotaract Project";
        const rawDescription = (data.description || data.longDescription || "").trim();
        const description =
            rawDescription.length > 200
                ? `${rawDescription.slice(0, 197).trim()}...`
                : rawDescription ||
                  `Explore "${title}" — an initiative by the Rotaract Club of Sabaragamuwa University of Sri Lanka.`;

        const firstGalleryImg = Array.isArray(data.galleryImages)
            ? data.galleryImages
                  .map((item) => (typeof item === "string" ? item : item?.url))
                  .find((u) => typeof u === "string" && u.trim())
            : "";
        const coverUrl = data.imageUrl || data.image || firstGalleryImg || "";
        const canonicalUrl = `${SITE_URL}/projects/${rawParam}`;

        return {
            title: `${title} | Projects | Rotaract SUSL`,
            description,
            openGraph: {
                title: `${title} — Rotaract Club of SUSL`,
                description,
                url: canonicalUrl,
                siteName: "Rotaract Club of SUSL",
                type: "article",
                ...(coverUrl
                    ? {
                          images: [
                              {
                                  url: coverUrl,
                                  alt: title,
                              },
                          ],
                      }
                    : {}),
            },
            twitter: {
                card: coverUrl ? "summary_large_image" : "summary",
                title: `${title} — Rotaract Club of SUSL`,
                description,
                ...(coverUrl ? { images: [coverUrl] } : {}),
            },
        };
    } catch (error) {
        console.error("Failed to generate project metadata:", error);
        return {
            title: "Projects | Rotaract SUSL",
            description:
                "Explore community service, fellowship, and leadership projects by the Rotaract Club of Sabaragamuwa University of Sri Lanka.",
        };
    }
}

export default function ProjectDetailLayout({ children }) {
    return children;
}
