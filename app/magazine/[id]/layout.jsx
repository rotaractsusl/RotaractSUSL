import { adminDb } from "@/lib/firebaseAdmin";

const SITE_URL = "https://rotaractsusl.org";

export async function generateMetadata({ params }) {
    try {
        const resolvedParams = await params;
        const id = resolvedParams?.id;
        if (!id) {
            return {
                title: "E-Magazine | Rotaract SUSL",
            };
        }

        const docSnap = await adminDb.collection("magazines").doc(id).get();
        if (!docSnap.exists) {
            return {
                title: "Magazine Not Found | Rotaract SUSL",
            };
        }

        const data = docSnap.data() || {};
        const title = data.title || "Digital Magazine";
        const description =
            (data.description || "").trim() ||
            `Read "${title}" — interactive 3D digital magazine by the Rotaract Club of Sabaragamuwa University of Sri Lanka.`;
        const coverUrl =
            data.coverUrl ||
            (Array.isArray(data.pages) && data.pages[0] ? data.pages[0] : "");
        const canonicalUrl = `${SITE_URL}/magazine/${id}`;

        return {
            title: `${title} | E-Magazine | Rotaract SUSL`,
            description,
            openGraph: {
                title: `${title} — Rotaract SUSL E-Magazine`,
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
                title: `${title} — Rotaract SUSL E-Magazine`,
                description,
                ...(coverUrl ? { images: [coverUrl] } : {}),
            },
        };
    } catch (error) {
        console.error("Failed to generate magazine metadata:", error);
        return {
            title: "E-Magazine | Rotaract SUSL",
            description:
                "Read interactive digital magazines published by the Rotaract Club of Sabaragamuwa University of Sri Lanka.",
        };
    }
}

export default function MagazineDetailLayout({ children }) {
    return children;
}
