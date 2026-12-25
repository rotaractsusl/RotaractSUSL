"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import FlipBookViewer from "../../components/FlipBookViewer";
import { convertPdfToImages, isValidPdfUrlCandidate } from "@/lib/pdfToImages";
import {
    Loader2,
    ArrowLeft,
    ExternalLink,
    BookOpen,
    AlertCircle,
} from "lucide-react";
import Link from "next/link";

const MAGAZINE_RESTORE_NOW_KEY = "rotaract_magazine_restore_now";
const MAGAZINE_FROM_LIST_KEY = "rotaract_magazine_from_list";

function EditorialTopBar({ title = "", subtitle = "", rightSlot = null, onBack = null }) {
    return (
        <header className="h-14 shrink-0 px-3 sm:px-5 bg-white/90 border-b border-stone-200/80 backdrop-blur-xl flex items-center justify-between gap-3 z-30">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                {onBack ? (
                    <button
                        type="button"
                        onClick={onBack}
                        aria-label="Back to Magazine Library"
                        className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-poppins font-medium text-stone-600 hover:text-stone-950 hover:bg-stone-900/[0.06] transition-colors shrink-0"
                    >
                        <ArrowLeft size={16} />
                        <span className="hidden sm:inline">Library</span>
                    </button>
                ) : (
                    <Link
                        href="/magazine"
                        aria-label="Back to Magazine Library"
                        className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-poppins font-medium text-stone-600 hover:text-stone-950 hover:bg-stone-900/[0.06] transition-colors shrink-0"
                    >
                        <ArrowLeft size={16} />
                        <span className="hidden sm:inline">Library</span>
                    </Link>
                )}
                {title && (
                    <>
                        <div className="w-px h-5 bg-stone-200/90 shrink-0" />
                        <div className="min-w-0">
                            <h1 className="font-playfair font-bold text-sm sm:text-base text-stone-900 truncate leading-tight">
                                {title}
                            </h1>
                            {subtitle && (
                                <p className="hidden sm:block font-poppins text-[11px] text-stone-500 leading-tight truncate mt-0.5">
                                    {subtitle}
                                </p>
                            )}
                        </div>
                    </>
                )}
            </div>
            {rightSlot && <div className="shrink-0">{rightSlot}</div>}
        </header>
    );
}

export default function MagazineViewer({ params }) {
    const router = useRouter();
    const [id, setId] = useState(null);
    const [magazine, setMagazine] = useState(null);
    const [loading, setLoading] = useState(true);

    // Mark scroll restoration if the user hits browser Back while reading an issue
    useEffect(() => {
        const onPopState = () => {
            try {
                sessionStorage.setItem(MAGAZINE_RESTORE_NOW_KEY, "1");
            } catch {
                // Ignore storage errors
            }
        };
        window.addEventListener("popstate", onPopState);
        return () => window.removeEventListener("popstate", onPopState);
    }, []);

    const handleBackToLibrary = useCallback(() => {
        try {
            sessionStorage.setItem(MAGAZINE_RESTORE_NOW_KEY, "1");
            const cameFromList = sessionStorage.getItem(MAGAZINE_FROM_LIST_KEY) === "1";
            if (cameFromList && window.history.length > 1) {
                sessionStorage.removeItem(MAGAZINE_FROM_LIST_KEY);
                router.back();
                return;
            }
        } catch {
            // Ignore storage errors
        }
        router.push("/magazine", { scroll: false });
    }, [router]);

    // 3D Page rendering states
    const [renderedPages, setRenderedPages] = useState([]);
    const [pageAspectRatio, setPageAspectRatio] = useState(0.7071);
    const [pdfConverting, setPdfConverting] = useState(false);
    const [pdfProgress, setPdfProgress] = useState({ current: 0, total: 0, percent: 0 });
    const [pdfError, setPdfError] = useState(null);

    useEffect(() => {
        const unwrapParams = async () => {
            try {
                const resolvedParams = await params;
                setId(resolvedParams.id);
            } catch {
                setId(params?.id);
            }
        };
        unwrapParams();
    }, [params]);

    useEffect(() => {
        if (!id) return;

        const fetchMagazine = async () => {
            try {
                const docRef = doc(db, "magazines", id);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const data = docSnap.data();
                    setMagazine(data);

                    if (Array.isArray(data.pages) && data.pages.length > 0) {
                        setRenderedPages(data.pages);
                        if (data.pageAspectRatio) {
                            setPageAspectRatio(data.pageAspectRatio);
                        }
                    }
                } else {
                    console.error("No such magazine!");
                }
            } catch (error) {
                console.error("Error fetching magazine:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchMagazine();
    }, [id]);

    // If the magazine provides a direct PDF URL without pre-rendered pages, convert it on the fly
    useEffect(() => {
        if (!magazine) return;
        const hasPreRenderedPages = Array.isArray(magazine.pages) && magazine.pages.length > 0;
        if (hasPreRenderedPages) return;
        if (!magazine.pdfUrl) return;

        // Legacy external flipbook URLs (e.g., AnyFlip / FlipHTML5) render in the full-viewport iframe shell
        if (!isValidPdfUrlCandidate(magazine.pdfUrl)) {
            return;
        }

        let cancelled = false;
        async function loadPdfPages() {
            setPdfConverting(true);
            setPdfError(null);
            setPdfProgress({ current: 0, total: 0, percent: 0 });

            try {
                const result = await convertPdfToImages(magazine.pdfUrl, {
                    maxHeight: 1600,
                    quality: 0.85,
                    onProgress: (info) => {
                        if (cancelled) return;
                        setPdfProgress({
                            current: info.current,
                            total: info.total,
                            percent: info.percent,
                        });
                    },
                });
                if (!cancelled) {
                    setRenderedPages(result.pages);
                    setPageAspectRatio(result.aspectRatio || 0.7071);
                }
            } catch (err) {
                if (!cancelled) {
                    setPdfError(
                        err?.message ||
                            "Unable to load the PDF file for 3D page flipping. Please upload the PDF directly in the Admin panel."
                    );
                }
            } finally {
                if (!cancelled) {
                    setPdfConverting(false);
                }
            }
        }

        loadPdfPages();
        return () => {
            cancelled = true;
        };
    }, [magazine]);

    const formattedDate = magazine?.date
        ? new Date(magazine.date).toLocaleDateString("en-US", {
              month: "short",
              year: "numeric",
          })
        : "";

    if (loading) {
        return (
            <div className="min-h-[100dvh] bg-[#f6f5f2] flex flex-col">
                <EditorialTopBar title="Loading issue..." onBack={handleBackToLibrary} />
                <main className="flex-1 flex flex-col items-center justify-center p-6">
                    <div className="w-full max-w-md aspect-[1/1.414] bg-white rounded-xl border border-stone-200/80 shadow-[0_14px_34px_rgba(15,23,42,0.08)] flex flex-col items-center justify-center gap-3 animate-pulse">
                        <Loader2 className="animate-spin text-pink-600" size={28} />
                        <p className="font-poppins text-xs font-medium text-stone-500">
                            Opening magazine...
                        </p>
                    </div>
                </main>
            </div>
        );
    }

    if (!magazine) {
        return (
            <div className="min-h-[100dvh] bg-[#f6f5f2] flex flex-col">
                <EditorialTopBar title="Magazine Not Found" onBack={handleBackToLibrary} />
                <main className="flex-1 flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl border border-stone-200/80 shadow-[0_14px_34px_rgba(15,23,42,0.06)] p-8 sm:p-10 max-w-md w-full text-center">
                        <div className="w-14 h-14 rounded-2xl bg-stone-100 flex items-center justify-center mx-auto mb-5 text-stone-400">
                            <BookOpen size={28} />
                        </div>
                        <h2 className="text-2xl font-playfair font-bold text-stone-900 mb-2">
                            Magazine Not Found
                        </h2>
                        <p className="text-stone-500 font-poppins text-sm mb-6">
                            The requested magazine issue could not be found or may have been removed.
                        </p>
                        <button
                            type="button"
                            onClick={handleBackToLibrary}
                            className="inline-flex items-center gap-2 bg-pink-600 text-white px-5 py-2.5 rounded-xl font-poppins font-semibold text-sm hover:bg-pink-700 transition-colors"
                        >
                            <ArrowLeft size={16} /> Back to Library
                        </button>
                    </div>
                </main>
            </div>
        );
    }

    const hasInbuiltPages = renderedPages.length > 0;

    if (pdfConverting) {
        return (
            <div className="min-h-[100dvh] bg-[#f6f5f2] flex flex-col">
                <EditorialTopBar title={magazine.title} subtitle={formattedDate} onBack={handleBackToLibrary} />
                <main className="flex-1 flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl border border-stone-200/80 shadow-[0_14px_34px_rgba(15,23,42,0.06)] p-8 sm:p-10 max-w-md w-full text-center">
                        <div className="w-14 h-14 rounded-2xl bg-pink-50 border border-pink-100 flex items-center justify-center mx-auto mb-5">
                            <Loader2 className="animate-spin text-pink-600" size={26} />
                        </div>
                        <h2 className="font-playfair font-bold text-2xl text-stone-900 mb-2">
                            Preparing Pages
                        </h2>
                        <p className="font-poppins text-sm text-stone-500 mb-6">
                            Rendering high-resolution pages for smooth 3D reading...
                        </p>
                        {pdfProgress.total > 0 && (
                            <div className="space-y-2">
                                <div className="h-1.5 w-full bg-stone-200 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-pink-600 transition-all duration-200 rounded-full"
                                        style={{ width: `${pdfProgress.percent}%` }}
                                    />
                                </div>
                                <div className="flex justify-between text-xs font-poppins text-stone-500">
                                    <span>
                                        Page {pdfProgress.current} of {pdfProgress.total}
                                    </span>
                                    <span className="text-pink-600 font-semibold">
                                        {pdfProgress.percent}%
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                </main>
            </div>
        );
    }

    if (hasInbuiltPages) {
        return (
            <FlipBookViewer
                pages={renderedPages}
                aspectRatio={pageAspectRatio}
                title={magazine.title}
                date={magazine.date}
                pdfUrl={isValidPdfUrlCandidate(magazine.pdfUrl) ? magazine.pdfUrl : ""}
                backHref="/magazine"
                onBack={handleBackToLibrary}
            />
        );
    }

    if (magazine.pdfUrl && !isValidPdfUrlCandidate(magazine.pdfUrl)) {
        return (
            <div className="h-[100dvh] w-full flex flex-col bg-[#f6f5f2] overflow-hidden">
                <EditorialTopBar
                    title={magazine.title}
                    subtitle={formattedDate}
                    onBack={handleBackToLibrary}
                    rightSlot={
                        <a
                            href={magazine.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-poppins font-semibold text-stone-700 hover:text-stone-950 hover:bg-stone-900/[0.06] border border-stone-200/80 transition-colors"
                        >
                            <span className="hidden sm:inline">Open External</span>
                            <ExternalLink size={14} />
                        </a>
                    }
                />
                <iframe
                    src={magazine.pdfUrl}
                    className="flex-1 w-full border-0 bg-white"
                    title={magazine.title}
                    allow="autoplay; fullscreen"
                    allowFullScreen
                />
            </div>
        );
    }

    return (
        <div className="min-h-[100dvh] bg-[#f6f5f2] flex flex-col">
            <EditorialTopBar title={magazine.title} subtitle={formattedDate} />
            <main className="flex-1 flex items-center justify-center p-4">
                <div className="bg-white rounded-3xl border border-stone-200/80 shadow-[0_14px_34px_rgba(15,23,42,0.06)] p-8 sm:p-10 max-w-md w-full text-center">
                    <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center mx-auto mb-5 text-amber-600">
                        <AlertCircle size={28} />
                    </div>
                    <h2 className="font-playfair font-bold text-2xl text-stone-900 mb-2">
                        {pdfError ? "Unable to Load Issue" : "No Pages Available"}
                    </h2>
                    <p className="font-poppins text-sm text-stone-500 mb-6">
                        {pdfError ||
                            "This issue does not have 3D pages uploaded yet. Please upload the magazine PDF in the Admin panel."}
                    </p>
                    <div className="flex items-center justify-center gap-3 flex-wrap">
                        <button
                            type="button"
                            onClick={handleBackToLibrary}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-stone-200 text-stone-700 font-poppins font-semibold text-sm hover:bg-stone-50 transition-colors"
                        >
                            <ArrowLeft size={16} /> Library
                        </button>
                        {magazine.pdfUrl && (
                            <a
                                href={magazine.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 bg-pink-600 text-white px-5 py-2.5 rounded-xl font-poppins font-semibold text-sm hover:bg-pink-700 transition-colors"
                            >
                                Open Original Link <ExternalLink size={16} />
                            </a>
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}
