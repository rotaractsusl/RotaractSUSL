"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import NavBar from "../../components/Navbar";
import Footer from "../../components/Footer";
import FlipBookViewer from "../../components/FlipBookViewer";
import { convertPdfToImages, isValidPdfUrlCandidate } from "@/lib/pdfToImages";
import {
    Loader2,
    ArrowLeft,
    ExternalLink,
    BookOpen,
    Sparkles,
    AlertCircle,
} from "lucide-react";
import Link from "next/link";

export default function MagazineViewer({ params }) {
    const [id, setId] = useState(null);
    const [magazine, setMagazine] = useState(null);
    const [loading, setLoading] = useState(true);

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

        // Legacy external flipbook URLs (e.g., AnyFlip / FlipHTML5) will render cleanly in the iframe fallback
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

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-50 flex flex-col">
                <NavBar currentPage="magazine" />
                <div className="flex-grow flex flex-col max-w-[1440px] mx-auto w-full px-4 md:px-8 py-6 animate-pulse">
                    <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="w-36 h-10 bg-gray-200 rounded-xl" />
                        <div className="flex flex-col items-center md:items-end gap-2">
                            <div className="w-56 h-8 bg-gray-200 rounded" />
                            <div className="w-28 h-4 bg-gray-200 rounded" />
                        </div>
                    </div>
                    <div className="flex-grow bg-gray-200 rounded-3xl min-h-[80vh]" />
                </div>
                <Footer />
            </div>
        );
    }

    if (!magazine) {
        return (
            <div className="min-h-screen bg-gray-50 flex flex-col">
                <NavBar currentPage="magazine" />
                <div className="flex-grow flex flex-col items-center justify-center p-4 text-center">
                    <BookOpen className="text-gray-300 mb-4" size={56} />
                    <h2 className="text-2xl font-playfair font-bold text-gray-900 mb-2">
                        Magazine Not Found
                    </h2>
                    <p className="text-gray-500 font-poppins text-sm mb-6">
                        The requested magazine issue could not be found or may have been removed.
                    </p>
                    <Link
                        href="/magazine"
                        className="inline-flex items-center gap-2 bg-pink-600 text-white px-5 py-2.5 rounded-xl font-poppins font-semibold text-sm hover:bg-pink-700 transition-colors"
                    >
                        <ArrowLeft size={16} /> Back to Magazines
                    </Link>
                </div>
                <Footer />
            </div>
        );
    }

    const hasInbuiltPages = renderedPages.length > 0;

    return (
        <div className="min-h-screen bg-gray-50 flex flex-col">
            <NavBar currentPage="magazine" />

            <div className="flex-grow flex flex-col max-w-[1440px] mx-auto w-full px-4 md:px-8 py-6">
                {/* Top Navigation & Issue Metadata */}
                <div className="mb-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 flex-wrap">
                        <Link
                            href="/magazine"
                            className="inline-flex items-center gap-2 text-gray-700 hover:text-pink-600 font-poppins font-medium text-sm transition-colors bg-white px-4 py-2.5 rounded-xl shadow-sm border border-gray-200/80"
                        >
                            <ArrowLeft size={17} /> Back to Library
                        </Link>

                        {hasInbuiltPages && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pink-50 border border-pink-200 text-pink-700 text-xs font-poppins font-semibold">
                                <Sparkles size={13} /> 3D Interactive Flipbook
                            </span>
                        )}
                    </div>

                    <div className="text-left md:text-right">
                        <h1 className="text-xl md:text-2xl font-playfair font-bold text-gray-900">
                            {magazine.title}
                        </h1>
                        <p className="text-xs md:text-sm text-gray-500 font-poppins">
                            {magazine.date
                                ? new Date(magazine.date).toLocaleDateString("en-US", {
                                      month: "long",
                                      year: "numeric",
                                  })
                                : ""}
                            {renderedPages.length > 0 ? ` • ${renderedPages.length} Pages` : ""}
                        </p>
                    </div>
                </div>

                {/* 3D FlipBook Viewer Area */}
                {pdfConverting ? (
                    <div className="flex-grow bg-gradient-to-b from-slate-900 to-slate-950 rounded-3xl shadow-2xl border border-slate-800 min-h-[78vh] flex flex-col items-center justify-center p-8 text-center text-white">
                        <div className="relative w-20 h-20 rounded-2xl bg-pink-600/20 border border-pink-500/30 flex items-center justify-center mb-6 shadow-xl">
                            <Loader2 className="animate-spin text-pink-500" size={38} />
                        </div>
                        <h3 className="font-playfair font-bold text-2xl mb-2">
                            Preparing 3D Interactive Magazine
                        </h3>
                        <p className="font-poppins text-sm text-slate-400 max-w-md mb-6">
                            Rendering high-resolution pages for smooth 3D page-flipping...
                        </p>
                        {pdfProgress.total > 0 && (
                            <div className="w-full max-w-xs space-y-2">
                                <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-gradient-to-r from-pink-600 to-rose-500 transition-all duration-200 rounded-full"
                                        style={{ width: `${pdfProgress.percent}%` }}
                                    />
                                </div>
                                <div className="flex justify-between text-xs font-poppins text-slate-400">
                                    <span>
                                        Page {pdfProgress.current} of {pdfProgress.total}
                                    </span>
                                    <span className="text-pink-400 font-semibold">
                                        {pdfProgress.percent}%
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                ) : hasInbuiltPages ? (
                    <FlipBookViewer
                        pages={renderedPages}
                        aspectRatio={pageAspectRatio}
                        title={magazine.title}
                        date={magazine.date}
                        pdfUrl={
                            magazine.driveDownloadUrl ||
                            (isValidPdfUrlCandidate(magazine.pdfUrl) ? magazine.pdfUrl : "")
                        }
                    />
                ) : magazine.pdfUrl && !isValidPdfUrlCandidate(magazine.pdfUrl) ? (
                    <div className="flex-grow bg-white rounded-3xl shadow-xl border border-gray-200 overflow-hidden relative min-h-[82vh]">
                        <iframe
                            src={magazine.pdfUrl}
                            className="absolute inset-0 w-full h-full border-0"
                            title={magazine.title}
                            allow="autoplay; fullscreen"
                            allowFullScreen
                        />
                    </div>
                ) : (
                    <div className="flex-grow bg-white rounded-3xl shadow-lg border border-gray-200 p-8 flex flex-col items-center justify-center text-center min-h-[70vh]">
                        <AlertCircle className="text-amber-500 mb-3" size={48} />
                        <h3 className="font-playfair font-bold text-xl text-gray-900 mb-2">
                            {pdfError ? "Unable to Render 3D Magazine" : "No 3D Pages Available"}
                        </h3>
                        <p className="font-poppins text-sm text-gray-600 max-w-md mb-6">
                            {pdfError ||
                                "This issue does not have 3D pages uploaded yet. Please upload the magazine PDF in the Admin panel."}
                        </p>
                        {magazine.pdfUrl && (
                            <a
                                href={magazine.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-5 py-2.5 bg-pink-600 text-white rounded-xl font-poppins font-semibold text-sm hover:bg-pink-700 transition-colors inline-flex items-center gap-2"
                            >
                                Open Original Link <ExternalLink size={16} />
                            </a>
                        )}
                    </div>
                )}
            </div>

            <Footer />
        </div>
    );
}
