"use client";

import { useState, useEffect, useRef } from "react";
import {
    collection,
    addDoc,
    getDocs,
    doc,
    deleteDoc,
    deleteField,
    updateDoc,
    Timestamp,
    orderBy,
    query,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
    convertPdfToImages,
    dataUrlToBlob,
    compressImageToWebP,
    isValidPdfUrlCandidate,
} from "@/lib/pdfToImages";
import {
    BookOpen,
    Upload,
    Trash,
    Plus,
    Loader2,
    X,
    Image as ImageIcon,
    CheckCircle,
    Link as LinkIcon,
    Edit,
    FileText,
    Sparkles,
    Cloud,
    ExternalLink,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import Link from "next/link";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirmToast";
import { uploadFileToR2, deleteR2Media } from "@/lib/mediaUrl";

export default function MagazineManagement() {
    // Data States
    const [magazines, setMagazines] = useState([]);
    const [loading, setLoading] = useState(true);

    // Cloudflare R2 PDF Upload Toggle
    const [uploadPdfToR2, setUploadPdfToR2] = useState(true);

    // Modal & Form States
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadMessage, setUploadMessage] = useState("");
    const [uploadProgress, setUploadProgress] = useState(0);
    const [mounted, setMounted] = useState(false);
    const [editingId, setEditingId] = useState(null);

    // Source Mode: 'pdf_upload' | 'pdf_url'
    const [sourceType, setSourceType] = useState("pdf_upload");

    // File States
    const [selectedCoverFile, setSelectedCoverFile] = useState(null);
    const [selectedPdfFile, setSelectedPdfFile] = useState(null);
    const coverInputRef = useRef(null);
    const pdfInputRef = useRef(null);

    const [formData, setFormData] = useState({
        title: "",
        date: "",
        description: "",
        specialTag: "",
        pdfLink: "",
    });

    useEffect(() => {
        setMounted(true);
        fetchMagazines();
    }, []);

    const fetchMagazines = async () => {
        setLoading(true);
        try {
            const q = query(collection(db, "magazines"), orderBy("date", "desc"));
            const querySnapshot = await getDocs(q);
            const list = querySnapshot.docs.map((docSnap) => ({
                id: docSnap.id,
                ...docSnap.data(),
            }));
            setMagazines(list);
        } catch (error) {
            console.error("Error fetching magazines:", error);
        }
        setLoading(false);
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const resetForm = () => {
        setFormData({
            title: "",
            date: "",
            description: "",
            specialTag: "",
            pdfLink: "",
        });
        setSourceType("pdf_upload");
        setSelectedCoverFile(null);
        setSelectedPdfFile(null);
        setUploadPdfToR2(true);
        if (coverInputRef.current) coverInputRef.current.value = "";
        if (pdfInputRef.current) pdfInputRef.current.value = "";
        setUploadMessage("");
        setUploadProgress(0);
        setEditingId(null);
    };

    const openCreateModal = () => {
        resetForm();
        setEditingId(null);
        setIsModalOpen(true);
    };

    const handleEdit = (mag) => {
        const hasPages = Array.isArray(mag.pages) && mag.pages.length > 0;
        const validPdfLink = isValidPdfUrlCandidate(mag.pdfUrl);
        const detectedSource = validPdfLink && !hasPages ? "pdf_url" : "pdf_upload";

        setFormData({
            title: mag.title || "",
            date: mag.date || "",
            description: mag.description || "",
            specialTag: mag.specialTag || "",
            pdfLink: validPdfLink ? mag.pdfUrl : "",
        });
        setSourceType(detectedSource);
        setEditingId(mag.id);
        setSelectedCoverFile(null);
        setSelectedPdfFile(null);
        setIsModalOpen(true);
    };

    const slugifyIssueTitle = (value) =>
        (value || "")
            .toString()
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 70) || "issue";

    // Upload a File or Blob to Cloudflare R2
    const uploadImageToR2 = async (fileOrBlob, folder = "Magazines/Covers", fileName) => {
        const { url } = await uploadFileToR2(fileOrBlob, { folder, fileName });
        return url;
    };

    // Upload an array of rendered page Data URLs to Cloudflare R2 in parallel batches
    const uploadRenderedPagesToR2 = async (
        pageDataUrls,
        issueSlug = "issue",
        startPct = 40,
        endPct = 80
    ) => {
        const uploadedUrls = new Array(pageDataUrls.length);
        const concurrency = 3;
        let completed = 0;

        for (let i = 0; i < pageDataUrls.length; i += concurrency) {
            const batch = pageDataUrls.slice(i, i + concurrency);
            await Promise.all(
                batch.map(async (dataUrl, batchIdx) => {
                    const pageIndex = i + batchIdx;
                    const blob = dataUrlToBlob(dataUrl);
                    const ext = blob.type === "image/webp" ? "webp" : "jpg";
                    const url = await uploadImageToR2(
                        blob,
                        `Magazines/Pages/${issueSlug}`,
                        `page-${String(pageIndex + 1).padStart(3, "0")}.${ext}`
                    );
                    uploadedUrls[pageIndex] = url;
                    completed++;
                    const pct = Math.round(
                        startPct + (completed / pageDataUrls.length) * (endPct - startPct)
                    );
                    setUploadProgress(pct);
                    setUploadMessage(
                        `Uploading 3D pages (${completed} / ${pageDataUrls.length})...`
                    );
                })
            );
        }

        return uploadedUrls;
    };

    // Upload original PDF directly to Cloudflare R2 (auto-presigns files > 3.5 MB)
    const saveOriginalPdfToR2 = async (pdfFile, issueTitle) => {
        const safeTitle = (issueTitle || "")
            .trim()
            .replace(/[\\/:*?"<>|]/g, "-")
            .replace(/\s+/g, "-");
        const fileName = safeTitle
            ? `${safeTitle}.pdf`
            : pdfFile.name || `magazine-${Date.now()}.pdf`;
        return await uploadFileToR2(pdfFile, {
            folder: "Magazines/PDFs",
            fileName,
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        const existingMag = editingId ? magazines.find((m) => m.id === editingId) : null;
        const hasExistingPages =
            existingMag && Array.isArray(existingMag.pages) && existingMag.pages.length > 0;

        if (sourceType === "pdf_upload") {
            if (!editingId && !selectedPdfFile) {
                toast.error("Please select a PDF file to generate the 3D magazine.");
                return;
            }
            if (editingId && !selectedPdfFile && !hasExistingPages) {
                toast.error("Please upload a PDF file for this issue.");
                return;
            }
        } else if (sourceType === "pdf_url") {
            if (!formData.pdfLink.trim()) {
                toast.error("Please enter a valid PDF URL.");
                return;
            }
            if (!editingId && !selectedCoverFile) {
                toast.error("Please select a cover image.");
                return;
            }
        }

        const cleanUrl = formData.pdfLink.trim();

        setUploading(true);
        setUploadProgress(5);
        setUploadMessage(editingId ? "Updating magazine..." : "Preparing magazine...");

        try {
            let coverUrl = null;
            let uploadedPages = null;
            let r2PdfResult = null;
            let pageAspectRatio = existingMag?.pageAspectRatio || 0.7071;
            const issueSlug = slugifyIssueTitle(formData.title);

            // 1. Render PDF pages to high-res 3D images & upload
            if (sourceType === "pdf_upload" && selectedPdfFile) {
                setUploadMessage("Rendering PDF pages for 3D viewer...");
                const rendered = await convertPdfToImages(selectedPdfFile, {
                    maxHeight: 1650,
                    quality: 0.85,
                    onProgress: (info) => {
                        setUploadProgress(Math.round((info.current / info.total) * 38));
                        setUploadMessage(
                            `Rendering PDF page ${info.current} of ${info.total}...`
                        );
                    },
                });

                pageAspectRatio = rendered.aspectRatio || 0.7071;
                uploadedPages = await uploadRenderedPagesToR2(
                    rendered.pages,
                    issueSlug,
                    40,
                    80
                );

                if (!selectedCoverFile && !editingId && rendered.pages.length > 0) {
                    setUploadProgress(82);
                    setUploadMessage("Compressing & uploading cover image...");
                    const compressedCover = await compressImageToWebP(
                        dataUrlToBlob(rendered.pages[0]),
                        { maxWidth: 1200, quality: 0.84 }
                    );
                    coverUrl = await uploadImageToR2(
                        compressedCover.blob,
                        "Magazines/Covers",
                        `${issueSlug}.${compressedCover.extension}`
                    );
                }

                // 2. Upload original PDF to Cloudflare R2
                if (uploadPdfToR2) {
                    setUploadProgress(84);
                    setUploadMessage("Uploading original PDF to Cloudflare R2...");
                    try {
                        r2PdfResult = await saveOriginalPdfToR2(
                            selectedPdfFile,
                            formData.title
                        );
                    } catch (pdfErr) {
                        console.error("Cloudflare R2 PDF upload failed:", pdfErr);
                        toast.error(`PDF upload to Cloudflare R2 skipped: ${pdfErr.message}`);
                    }
                }
            }

            // 3. Compress & upload custom cover image if selected
            if (selectedCoverFile) {
                setUploadProgress(94);
                setUploadMessage("Compressing & uploading cover image...");
                const compressedCover = await compressImageToWebP(selectedCoverFile, {
                    maxWidth: 1200,
                    quality: 0.84,
                });
                coverUrl = await uploadImageToR2(
                    compressedCover.blob,
                    "Magazines/Covers",
                    `${issueSlug}.${compressedCover.extension}`
                );
            }

            setUploadProgress(99);
            setUploadMessage("Saving magazine metadata...");

            const magazineData = {
                title: formData.title.trim(),
                date: formData.date,
                description: formData.description.trim(),
                specialTag: formData.specialTag.trim(),
                pdfSource: sourceType === "pdf_upload" ? "inbuilt" : "pdf",
                updatedAt: Timestamp.now(),
            };

            if (sourceType === "pdf_upload") {
                if (uploadedPages) {
                    magazineData.pages = uploadedPages;
                    magazineData.pageCount = uploadedPages.length;
                    magazineData.pageAspectRatio = pageAspectRatio;
                }
                if (r2PdfResult) {
                    magazineData.pdfUrl = r2PdfResult.url;
                    magazineData.pdfKey = r2PdfResult.key;
                    magazineData.pdfStorage = "r2";
                }
            } else {
                magazineData.pdfUrl = cleanUrl;
            }

            if (coverUrl) {
                magazineData.coverUrl = coverUrl;
            }

            if (editingId) {
                let firestorePayload = magazineData;
                if (sourceType === "pdf_upload" && r2PdfResult) {
                    firestorePayload = {
                        ...magazineData,
                        driveFileId: deleteField(),
                        driveWebViewLink: deleteField(),
                        driveDownloadUrl: deleteField(),
                    };
                } else if (sourceType === "pdf_url") {
                    firestorePayload = {
                        ...magazineData,
                        pages: deleteField(),
                        pageCount: deleteField(),
                        pageAspectRatio: deleteField(),
                        pdfKey: deleteField(),
                        pdfStorage: deleteField(),
                        driveFileId: deleteField(),
                        driveWebViewLink: deleteField(),
                        driveDownloadUrl: deleteField(),
                    };
                }

                await updateDoc(doc(db, "magazines", editingId), firestorePayload);
                toast.success(
                    r2PdfResult
                        ? "Magazine updated & PDF saved to Cloudflare R2!"
                        : "Magazine updated successfully!"
                );
                setMagazines((prev) =>
                    prev.map((m) =>
                        m.id === editingId
                            ? {
                                  ...m,
                                  ...magazineData,
                                  ...(r2PdfResult || sourceType === "pdf_url"
                                      ? {
                                            driveFileId: undefined,
                                            driveWebViewLink: undefined,
                                            driveDownloadUrl: undefined,
                                        }
                                      : {}),
                                  ...(sourceType === "pdf_url"
                                      ? {
                                            pageCount: 0,
                                            pageAspectRatio: undefined,
                                            pdfKey: undefined,
                                            pdfStorage: undefined,
                                        }
                                      : {}),
                                  coverUrl: coverUrl || m.coverUrl,
                                  pages:
                                      sourceType === "pdf_url"
                                          ? []
                                          : uploadedPages || m.pages,
                              }
                            : m
                    )
                );
            } else {
                magazineData.createdAt = Timestamp.now();
                if (!magazineData.coverUrl) {
                    throw new Error("Cover image is required for a new magazine");
                }
                const docRef = await addDoc(collection(db, "magazines"), magazineData);
                setMagazines((prev) => [{ id: docRef.id, ...magazineData }, ...prev]);
                toast.success(
                    r2PdfResult
                        ? "3D Magazine published & PDF saved to Cloudflare R2!"
                        : "3D Magazine published successfully!"
                );
                fetchMagazines();
            }

            setIsModalOpen(false);
            resetForm();
        } catch (error) {
            console.error("Error saving magazine:", error);
            toast.error(error.message || "Failed to save magazine. Please try again.");
        } finally {
            setUploading(false);
            setUploadMessage("");
            setUploadProgress(0);
        }
    };

    const handleDelete = async (id) => {
        if (
            !(await confirmToast({
                message: "Delete this magazine permanently?",
                confirmLabel: "Delete",
            }))
        )
            return;
        const targetMag = magazines.find((m) => m.id === id);
        try {
            await deleteDoc(doc(db, "magazines", id));
            setMagazines((prev) => prev.filter((m) => m.id !== id));

            if (targetMag) {
                const mediaToDelete = [
                    targetMag.coverUrl,
                    targetMag.pdfUrl,
                    targetMag.pdfKey,
                    ...(Array.isArray(targetMag.pages) ? targetMag.pages : []),
                ];
                void deleteR2Media(mediaToDelete, { allowedPrefixes: ["Magazines/"] });
            }

            toast.success("Magazine deleted.");
        } catch (error) {
            console.error("Error deleting:", error);
            toast.error("Failed to delete magazine.");
        }
    };

    return (
        <div className="space-y-8 max-w-7xl mx-auto pb-20">
            {/* Header */}
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">
                        Magazine Management
                    </h1>
                    <p className="text-gray-500 mt-1 font-medium">
                        Publish interactive 3D page-flipping digital magazines &amp; archive original PDFs on Cloudflare R2.
                    </p>
                </div>
                <button
                    onClick={openCreateModal}
                    className="px-5 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 flex items-center gap-2 active:scale-95"
                >
                    <Plus size={20} /> Publish New Issue
                </button>
            </header>

            {/* Magazine Cards Grid */}
            {loading ? (
                <div className="flex justify-center py-20">
                    <Loader2 className="animate-spin text-pink-600" size={40} />
                </div>
            ) : magazines.length === 0 ? (
                <div className="text-center py-20 bg-gray-50 rounded-3xl border border-dashed border-gray-200">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
                        <BookOpen size={32} />
                    </div>
                    <h3 className="text-lg font-bold text-gray-900">No magazines found</h3>
                    <p className="text-gray-500">
                        Upload a PDF to publish your first interactive 3D magazine.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {magazines.map((mag) => {
                        const pageCount =
                            mag.pageCount ||
                            (Array.isArray(mag.pages) ? mag.pages.length : null);
                        const isR2Pdf =
                            mag.pdfStorage === "r2" ||
                            (typeof mag.pdfUrl === "string" &&
                                mag.pdfUrl.includes("media.rotaractsusl.org"));
                        const hasValidPdfUrl = isValidPdfUrlCandidate(mag.pdfUrl);

                        return (
                            <div
                                key={mag.id}
                                className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden group hover:shadow-lg transition-all duration-300 flex flex-col"
                            >
                                {/* Cover Preview */}
                                <div className="relative h-64 bg-gray-200 overflow-hidden">
                                    <img
                                        src={mag.coverUrl}
                                        alt={mag.title}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                    />
                                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                                        <span className="bg-pink-600 text-white px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm inline-flex items-center gap-1">
                                            <Sparkles size={11} />
                                            3D Flipbook{pageCount ? ` • ${pageCount}p` : ""}
                                        </span>
                                        {isR2Pdf ? (
                                            <span className="bg-blue-600 text-white px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm inline-flex items-center gap-1">
                                                <Cloud size={11} /> R2 PDF
                                            </span>
                                        ) : hasValidPdfUrl ? (
                                            <span className="bg-gray-800/85 text-white px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm inline-flex items-center gap-1">
                                                <FileText size={11} /> PDF
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className="absolute top-3 right-3 bg-white/90 backdrop-blur-sm px-3 py-1 rounded-full text-xs font-bold text-gray-700 shadow-sm">
                                        {mag.date
                                            ? new Date(mag.date).toLocaleDateString("en-US", {
                                                  month: "short",
                                                  year: "numeric",
                                              })
                                            : "N/A"}
                                    </div>
                                </div>

                                <div className="p-6 flex flex-col flex-grow">
                                    <h3 className="text-lg font-bold text-gray-900 mb-2 line-clamp-1">
                                        {mag.title}
                                    </h3>
                                    <p className="text-gray-500 text-sm line-clamp-2 mb-4 flex-grow">
                                        {mag.description || "Interactive digital edition."}
                                    </p>

                                    <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                                        <div className="flex items-center gap-3">
                                            <Link
                                                href={`/magazine/${mag.id}`}
                                                className="text-pink-600 text-sm font-bold flex items-center gap-1.5 hover:underline"
                                            >
                                                <BookOpen size={16} /> 3D Viewer
                                            </Link>
                                            {hasValidPdfUrl && (
                                                <a
                                                    href={mag.pdfUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-blue-600 text-xs font-bold flex items-center gap-1 hover:underline"
                                                >
                                                    <ExternalLink size={13} /> PDF
                                                </a>
                                            )}
                                        </div>
                                        <div className="flex gap-1">
                                            <button
                                                onClick={() => handleEdit(mag)}
                                                title="Edit Issue"
                                                className="text-gray-400 hover:text-blue-600 transition-colors p-2 hover:bg-blue-50 rounded-lg"
                                            >
                                                <Edit size={18} />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(mag.id)}
                                                title="Delete Issue"
                                                className="text-gray-400 hover:text-red-500 transition-colors p-2 hover:bg-red-50 rounded-lg"
                                            >
                                                <Trash size={18} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Publish / Edit Modal */}
            {mounted &&
                createPortal(
                    <AnimatePresence>
                        {isModalOpen && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="fixed inset-0 bg-black/60 backdrop-blur-md z-[9999] flex items-center justify-center p-4"
                                onClick={() => !uploading && setIsModalOpen(false)}
                            >
                                <motion.div
                                    initial={{ scale: 0.95, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 0.95, opacity: 0 }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]"
                                >
                                    <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                        <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                            <Sparkles className="text-pink-600" size={22} />
                                            {editingId ? "Edit Magazine Issue" : "Publish 3D Magazine"}
                                        </h3>
                                        {!uploading && (
                                            <button
                                                onClick={() => setIsModalOpen(false)}
                                                className="text-gray-400 hover:text-gray-600 transition-colors"
                                            >
                                                <X size={24} />
                                            </button>
                                        )}
                                    </div>

                                    <div className="p-6 overflow-y-auto">
                                        <form
                                            id="magForm"
                                            onSubmit={handleSubmit}
                                            className="space-y-5"
                                        >
                                            {/* Title & Date Row */}
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                                <div className="sm:col-span-2">
                                                    <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                        Issue Title
                                                    </label>
                                                    <input
                                                        name="title"
                                                        value={formData.title}
                                                        onChange={handleInputChange}
                                                        required
                                                        placeholder="e.g. Fusion Magazine - Vol. 4"
                                                        className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none transition-all text-sm"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                        Release Date
                                                    </label>
                                                    <input
                                                        type="date"
                                                        name="date"
                                                        value={formData.date}
                                                        onChange={handleInputChange}
                                                        required
                                                        className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none transition-all text-sm"
                                                    />
                                                </div>
                                            </div>

                                            {/* Description & Special Tag */}
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                                <div className="sm:col-span-2">
                                                    <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                        Short Description
                                                    </label>
                                                    <textarea
                                                        name="description"
                                                        rows={2}
                                                        value={formData.description}
                                                        onChange={handleInputChange}
                                                        placeholder="Highlight key stories or theme of this edition..."
                                                        className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none transition-all text-sm resize-none"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                        Badge Tag (Optional)
                                                    </label>
                                                    <input
                                                        name="specialTag"
                                                        value={formData.specialTag}
                                                        onChange={handleInputChange}
                                                        placeholder="e.g. Fusion Magazine"
                                                        className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none transition-all text-sm"
                                                    />
                                                </div>
                                            </div>

                                            {/* Content Source Selector Tabs */}
                                            <div>
                                                <label className="block text-sm font-bold text-gray-700 mb-2">
                                                    PDF Source
                                                </label>
                                                <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl">
                                                    <button
                                                        type="button"
                                                        onClick={() => setSourceType("pdf_upload")}
                                                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                                                            sourceType === "pdf_upload"
                                                                ? "bg-white text-pink-600 shadow-sm"
                                                                : "text-gray-600 hover:text-gray-900"
                                                        }`}
                                                    >
                                                        <FileText size={14} />
                                                        Upload PDF File
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSourceType("pdf_url")}
                                                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                                                            sourceType === "pdf_url"
                                                                ? "bg-white text-pink-600 shadow-sm"
                                                                : "text-gray-600 hover:text-gray-900"
                                                        }`}
                                                    >
                                                        <LinkIcon size={14} />
                                                        Direct PDF URL
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Source Input Area */}
                                            {sourceType === "pdf_upload" ? (
                                                <div className="space-y-3">
                                                    <label className="block text-sm font-bold text-gray-700">
                                                        Magazine PDF File
                                                    </label>
                                                    <div className="border-2 border-dashed border-pink-200 bg-pink-50/30 rounded-xl p-5 hover:bg-pink-50/60 transition-colors relative flex flex-col items-center justify-center text-center">
                                                        <input
                                                            type="file"
                                                            accept="application/pdf,.pdf"
                                                            onChange={(e) =>
                                                                setSelectedPdfFile(
                                                                    e.target.files?.[0] || null
                                                                )
                                                            }
                                                            ref={pdfInputRef}
                                                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                                        />
                                                        {selectedPdfFile ? (
                                                            <div className="space-y-1">
                                                                <CheckCircle
                                                                    className="mx-auto text-green-500"
                                                                    size={28}
                                                                />
                                                                <p className="text-sm font-bold text-gray-900">
                                                                    {selectedPdfFile.name}
                                                                </p>
                                                                <p className="text-xs text-green-600 font-medium">
                                                                    {(
                                                                        selectedPdfFile.size /
                                                                        (1024 * 1024)
                                                                    ).toFixed(2)}{" "}
                                                                    MB • Ready to convert to 3D pages
                                                                </p>
                                                            </div>
                                                        ) : (
                                                            <div className="space-y-1 text-gray-500">
                                                                <Upload
                                                                    className="mx-auto text-pink-600"
                                                                    size={26}
                                                                />
                                                                <p className="text-sm font-bold text-gray-800">
                                                                    {editingId
                                                                        ? "Drop a new PDF to replace 3D pages (Optional)"
                                                                        : "Click or drag & drop Magazine PDF"}
                                                                </p>
                                                                <p className="text-xs text-gray-500">
                                                                    Converts every page for instant 3D flipping &amp; extracts Page 1 as cover
                                                                </p>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Cloudflare R2 Original PDF Backup Toggle */}
                                                    <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-3.5 flex flex-col gap-1">
                                                        <label className="flex items-center gap-2.5 cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                checked={uploadPdfToR2}
                                                                onChange={(e) =>
                                                                    setUploadPdfToR2(e.target.checked)
                                                                }
                                                                className="w-4 h-4 accent-blue-600 rounded"
                                                            />
                                                            <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                                                                <Cloud
                                                                    size={14}
                                                                    className="text-blue-600"
                                                                />
                                                                Save original PDF to Cloudflare R2 for direct download
                                                            </span>
                                                        </label>
                                                        <p className="text-[11px] text-gray-500 pl-6">
                                                            Stored on Cloudflare R2 (up to 100 MB)
                                                        </p>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div>
                                                    <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                        Direct PDF URL
                                                    </label>
                                                    <div className="relative">
                                                        <LinkIcon
                                                            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                                                            size={18}
                                                        />
                                                        <input
                                                            type="url"
                                                            name="pdfLink"
                                                            value={formData.pdfLink}
                                                            onChange={handleInputChange}
                                                            required
                                                            placeholder="https://media.rotaractsusl.org/Magazines/PDFs/issue.pdf or https://.../issue.pdf"
                                                            className="w-full pl-10 p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none transition-all text-sm"
                                                        />
                                                    </div>
                                                    <p className="text-xs text-gray-500 mt-1">
                                                        Renders the PDF directly inside the inbuilt 3D page-flipping viewer.
                                                    </p>
                                                </div>
                                            )}

                                            {/* Cover Image Upload */}
                                            <div>
                                                <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                    Cover Image{" "}
                                                    {sourceType === "pdf_upload" && !editingId && (
                                                        <span className="text-xs font-normal text-gray-400">
                                                            (Optional — defaults to Page 1 of PDF)
                                                        </span>
                                                    )}
                                                </label>
                                                <div className="border-2 border-dashed border-gray-200 rounded-xl p-4 hover:bg-gray-50 transition-colors relative h-24 flex items-center justify-center">
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        onChange={(e) =>
                                                            setSelectedCoverFile(
                                                                e.target.files?.[0] || null
                                                            )
                                                        }
                                                        ref={coverInputRef}
                                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                                    />
                                                    {selectedCoverFile ? (
                                                        <div className="text-center">
                                                            <CheckCircle
                                                                className="mx-auto text-green-500 mb-1"
                                                                size={22}
                                                            />
                                                            <span className="text-xs text-green-600 font-bold">
                                                                {selectedCoverFile.name}
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <div className="text-center text-gray-400">
                                                            <ImageIcon
                                                                className="mx-auto mb-1"
                                                                size={20}
                                                            />
                                                            <span className="text-xs">
                                                                {editingId ||
                                                                sourceType === "pdf_upload"
                                                                    ? "Upload Custom Cover Image (Optional)"
                                                                    : "Upload Cover Image"}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Upload & Conversion Progress Bar */}
                                            {uploading && (
                                                <div className="bg-pink-50/70 border border-pink-100 rounded-xl p-4 space-y-2">
                                                    <div className="flex items-center justify-between text-xs font-bold text-pink-700">
                                                        <span className="flex items-center gap-2">
                                                            <Loader2
                                                                className="animate-spin text-pink-600"
                                                                size={15}
                                                            />
                                                            {uploadMessage}
                                                        </span>
                                                        <span>{uploadProgress}%</span>
                                                    </div>
                                                    <div className="h-2 w-full bg-pink-100 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-pink-600 transition-all duration-200 rounded-full"
                                                            style={{ width: `${uploadProgress}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </form>
                                    </div>

                                    <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                                        <button
                                            type="button"
                                            onClick={() => setIsModalOpen(false)}
                                            disabled={uploading}
                                            className="px-5 py-2.5 text-gray-600 font-bold hover:bg-gray-200 rounded-xl transition-colors text-sm disabled:opacity-50"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            form="magForm"
                                            disabled={uploading}
                                            className="px-6 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 text-sm flex items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                                        >
                                            {uploading
                                                ? "Processing..."
                                                : editingId
                                                ? "Save Changes"
                                                : "Publish 3D Magazine"}
                                        </button>
                                    </div>
                                </motion.div>
                            </motion.div>
                        )}
                    </AnimatePresence>,
                    document.body
                )}
        </div>
    );
}
