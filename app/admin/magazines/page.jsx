"use client";

import { useState, useEffect, useRef } from "react";
import {
    collection,
    addDoc,
    getDocs,
    getDoc,
    setDoc,
    doc,
    deleteDoc,
    updateDoc,
    Timestamp,
    orderBy,
    query,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { convertPdfToImages, dataUrlToBlob, isValidPdfUrlCandidate } from "@/lib/pdfToImages";
import {
    AUTHORIZED_DRIVE_EMAIL,
    connectGoogleDrivePopup,
    getDriveSession,
    clearDriveSession,
} from "@/lib/googleDriveAuth";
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
    HardDrive,
    ExternalLink,
    Settings2,
    LogOut,
    Save,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import Link from "next/link";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirmToast";

const CLOUDINARY_UPLOAD_URL = "https://api.cloudinary.com/v1_1/dvqoiqzxe/image/upload";
const CLOUDINARY_UPLOAD_PRESET = "projects";

export default function MagazineManagement() {
    // Data States
    const [magazines, setMagazines] = useState([]);
    const [loading, setLoading] = useState(true);

    // Google Drive States
    const [driveSession, setDriveSession] = useState(null);
    const [driveConnecting, setDriveConnecting] = useState(false);
    const [showDriveSettings, setShowDriveSettings] = useState(false);
    const [driveFolderInput, setDriveFolderInput] = useState("");
    const [savingDriveSettings, setSavingDriveSettings] = useState(false);
    const [uploadToDrive, setUploadToDrive] = useState(true);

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
        setDriveSession(getDriveSession());
        fetchMagazines();
        fetchDriveConfig();
    }, []);

    const fetchDriveConfig = async () => {
        try {
            const snap = await getDoc(doc(db, "adminSettings", "googleDrive"));
            if (snap.exists()) {
                setDriveFolderInput(snap.data().folderUrl || snap.data().folderId || "");
            }
        } catch (error) {
            console.error("Error fetching Google Drive config:", error);
        }
    };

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

    const handleConnectGoogleDrive = async () => {
        setDriveConnecting(true);
        try {
            const session = await connectGoogleDrivePopup();
            setDriveSession(getDriveSession() || session);
            setUploadToDrive(true);
            toast.success(`Connected to Google Drive (${session.email})`);
        } catch (error) {
            console.error("Google Drive connect error:", error);
            if (error.code === "auth/popup-closed-by-user") {
                toast.error("Google sign-in popup was closed.");
            } else {
                toast.error(error.message || "Failed to connect Google Drive.");
            }
        } finally {
            setDriveConnecting(false);
        }
    };

    const handleDisconnectGoogleDrive = () => {
        clearDriveSession();
        setDriveSession(null);
        toast.info("Google Drive session disconnected.");
    };

    const handleSaveDriveFolder = async (e) => {
        e.preventDefault();
        setSavingDriveSettings(true);
        try {
            await setDoc(
                doc(db, "adminSettings", "googleDrive"),
                {
                    folderUrl: driveFolderInput.trim(),
                    folderId: driveFolderInput.trim(),
                    updatedAt: Timestamp.now(),
                },
                { merge: true }
            );
            toast.success("Google Drive folder setting saved!");
            setShowDriveSettings(false);
        } catch (error) {
            console.error("Error saving Drive folder:", error);
            toast.error("Failed to save folder setting.");
        } finally {
            setSavingDriveSettings(false);
        }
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

    // Upload a File or Blob to Cloudinary
    const uploadImageToCloudinary = async (fileOrBlob, folder = "Magazines") => {
        const formDataUpload = new FormData();
        formDataUpload.append("file", fileOrBlob);
        formDataUpload.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
        formDataUpload.append("folder", folder);

        const res = await fetch(CLOUDINARY_UPLOAD_URL, {
            method: "POST",
            body: formDataUpload,
        });

        const data = await res.json();
        if (data.secure_url) {
            return data.secure_url;
        } else {
            throw new Error(data.error?.message || "Image upload failed");
        }
    };

    // Upload an array of rendered page Data URLs to Cloudinary in parallel batches
    const uploadRenderedPagesToCloudinary = async (pageDataUrls, startPct = 40, endPct = 85) => {
        const uploadedUrls = new Array(pageDataUrls.length);
        const concurrency = 3;
        let completed = 0;

        for (let i = 0; i < pageDataUrls.length; i += concurrency) {
            const batch = pageDataUrls.slice(i, i + concurrency);
            await Promise.all(
                batch.map(async (dataUrl, batchIdx) => {
                    const pageIndex = i + batchIdx;
                    const blob = dataUrlToBlob(dataUrl);
                    const url = await uploadImageToCloudinary(blob, "Magazines/Pages");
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

    // Upload original PDF to Google Drive via /api/google-drive/upload
    const uploadPdfToGoogleDrive = async (pdfFile, issueTitle) => {
        const activeSession = getDriveSession();
        const form = new FormData();
        form.append("file", pdfFile);
        form.append("title", issueTitle);
        if (activeSession?.accessToken) {
            form.append("accessToken", activeSession.accessToken);
        }
        if (driveFolderInput.trim()) {
            form.append("folderId", driveFolderInput.trim());
        }

        const res = await fetch("/api/google-drive/upload", {
            method: "POST",
            body: form,
        });

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || "Google Drive upload failed");
        }
        return data;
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
                toast.error("Please enter a valid PDF URL or Google Drive PDF link.");
                return;
            }
            if (!editingId && !selectedCoverFile) {
                toast.error("Please select a cover image.");
                return;
            }
        }

        let cleanUrl = formData.pdfLink.trim();
        if (cleanUrl.includes("drive.google.com/file/d/")) {
            cleanUrl = cleanUrl.replace(/\/view(\?.*)?$/, "/preview");
        }
        const activeDriveSession = getDriveSession();
        const shouldUploadDrive =
            sourceType === "pdf_upload" &&
            selectedPdfFile &&
            uploadToDrive &&
            (Boolean(activeDriveSession?.accessToken) || Boolean(driveFolderInput.trim()));

        if (
            sourceType === "pdf_upload" &&
            selectedPdfFile &&
            uploadToDrive &&
            !activeDriveSession?.accessToken &&
            !driveFolderInput.trim()
        ) {
            toast.warning(
                `Google Drive is not connected for ${AUTHORIZED_DRIVE_EMAIL}. Publishing 3D pages without uploading PDF to Drive.`
            );
        }

        setUploading(true);
        setUploadProgress(5);
        setUploadMessage(editingId ? "Updating magazine..." : "Preparing magazine...");

        try {
            let coverUrl = null;
            let uploadedPages = null;
            let driveResult = null;
            let pageAspectRatio = existingMag?.pageAspectRatio || 0.7071;

            // 1. Render PDF pages to high-res 3D images & upload
            if (sourceType === "pdf_upload" && selectedPdfFile) {
                setUploadMessage("Rendering PDF pages for 3D viewer...");
                const rendered = await convertPdfToImages(selectedPdfFile, {
                    maxHeight: 1650,
                    quality: 0.86,
                    onProgress: (info) => {
                        setUploadProgress(Math.round((info.current / info.total) * 38));
                        setUploadMessage(
                            `Rendering PDF page ${info.current} of ${info.total}...`
                        );
                    },
                });

                pageAspectRatio = rendered.aspectRatio || 0.7071;
                uploadedPages = await uploadRenderedPagesToCloudinary(rendered.pages, 40, 82);

                if (!selectedCoverFile && !editingId && uploadedPages.length > 0) {
                    coverUrl = uploadedPages[0];
                }

                // 2. Upload original PDF to Google Drive
                if (shouldUploadDrive) {
                    setUploadProgress(86);
                    setUploadMessage("Uploading PDF to Google Drive...");
                    try {
                        driveResult = await uploadPdfToGoogleDrive(
                            selectedPdfFile,
                            formData.title.trim()
                        );
                    } catch (driveErr) {
                        console.error("Google Drive upload failed:", driveErr);
                        toast.error(`Google Drive upload skipped: ${driveErr.message}`);
                    }
                }
            }

            // 3. Upload custom cover image if selected
            if (selectedCoverFile) {
                setUploadProgress(94);
                setUploadMessage("Uploading cover image...");
                coverUrl = await uploadImageToCloudinary(selectedCoverFile, "Magazines");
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
                if (driveResult) {
                    magazineData.pdfUrl = driveResult.directPdfUrl;
                    magazineData.driveFileId = driveResult.fileId;
                    magazineData.driveWebViewLink = driveResult.webViewLink;
                    magazineData.driveDownloadUrl = driveResult.webContentLink;
                }
            } else {
                magazineData.pdfUrl = cleanUrl;
            }

            if (coverUrl) {
                magazineData.coverUrl = coverUrl;
            }

            if (editingId) {
                await updateDoc(doc(db, "magazines", editingId), magazineData);
                toast.success(
                    driveResult
                        ? "Magazine updated & PDF uploaded to Google Drive!"
                        : "Magazine updated successfully!"
                );
                setMagazines((prev) =>
                    prev.map((m) =>
                        m.id === editingId
                            ? {
                                  ...m,
                                  ...magazineData,
                                  coverUrl: coverUrl || m.coverUrl,
                                  pages: uploadedPages || m.pages,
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
                    driveResult
                        ? "3D Magazine published & PDF saved to Google Drive!"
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
        try {
            await deleteDoc(doc(db, "magazines", id));
            setMagazines((prev) => prev.filter((m) => m.id !== id));
            toast.success("Magazine deleted.");
        } catch (error) {
            console.error("Error deleting:", error);
            toast.error("Failed to delete magazine.");
        }
    };

    const isDriveConnected = Boolean(driveSession?.accessToken);

    return (
        <div className="space-y-8 max-w-7xl mx-auto pb-20">
            {/* Header */}
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">
                        Magazine Management
                    </h1>
                    <p className="text-gray-500 mt-1 font-medium">
                        Publish interactive 3D page-flipping digital magazines &amp; archive PDFs to Google Drive.
                    </p>
                </div>
                <button
                    onClick={openCreateModal}
                    className="px-5 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 flex items-center gap-2 active:scale-95"
                >
                    <Plus size={20} /> Publish New Issue
                </button>
            </header>

            {/* Google Drive Connection Banner */}
            <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start sm:items-center gap-4">
                        <div
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                                isDriveConnected
                                    ? "bg-green-50 text-green-600 border border-green-200"
                                    : "bg-blue-50 text-blue-600 border border-blue-200"
                            }`}
                        >
                            <HardDrive size={24} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="font-bold text-gray-900 text-base">
                                    Google Drive PDF Storage
                                </h2>
                                {isDriveConnected ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-green-100 text-green-700">
                                        <CheckCircle size={12} /> Connected ({driveSession.email})
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700">
                                        Not Connected
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-gray-500 mt-1">
                                Special Google Login with Drive access restricted to{" "}
                                <span className="font-mono font-semibold text-gray-700">
                                    {AUTHORIZED_DRIVE_EMAIL}
                                </span>
                                . Uploaded PDFs are archived in the{" "}
                                <span className="font-semibold text-gray-700">
                                    RotaractSUSL Magazines
                                </span>{" "}
                                folder.
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setShowDriveSettings((s) => !s)}
                            className="px-3.5 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
                        >
                            <Settings2 size={15} />
                            Folder Settings
                        </button>

                        {isDriveConnected ? (
                            <button
                                type="button"
                                onClick={handleDisconnectGoogleDrive}
                                className="px-4 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
                            >
                                <LogOut size={15} />
                                Disconnect
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleConnectGoogleDrive}
                                disabled={driveConnecting}
                                className="px-4 py-2 bg-white border border-gray-300 hover:border-pink-500 hover:bg-pink-50/40 text-gray-900 rounded-xl text-xs font-bold shadow-sm flex items-center gap-2 transition-all disabled:opacity-60"
                            >
                                {driveConnecting ? (
                                    <Loader2 className="animate-spin text-pink-600" size={15} />
                                ) : (
                                    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                                        <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                                    </svg>
                                )}
                                <span>
                                    {driveConnecting
                                        ? "Connecting..."
                                        : `Connect Google Drive (${AUTHORIZED_DRIVE_EMAIL})`}
                                </span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Collapsible Shared Folder Settings */}
                {showDriveSettings && (
                    <form
                        onSubmit={handleSaveDriveFolder}
                        className="mt-4 pt-4 border-t border-gray-100 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
                    >
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-gray-700 mb-1">
                                Target Google Drive Folder URL or ID (Optional)
                            </label>
                            <input
                                type="text"
                                value={driveFolderInput}
                                onChange={(e) => setDriveFolderInput(e.target.value)}
                                placeholder="https://drive.google.com/drive/folders/... (leave blank to auto-create 'RotaractSUSL Magazines')"
                                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-pink-500 outline-none"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={savingDriveSettings}
                            className="px-4 py-2 bg-gray-900 text-white rounded-xl text-xs font-bold hover:bg-gray-800 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                            {savingDriveSettings ? (
                                <Loader2 className="animate-spin" size={14} />
                            ) : (
                                <Save size={14} />
                            )}
                            Save Folder
                        </button>
                    </form>
                )}
            </div>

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
                                        {mag.driveFileId && (
                                            <span className="bg-blue-600 text-white px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm inline-flex items-center gap-1">
                                                <HardDrive size={11} /> Drive PDF
                                            </span>
                                        )}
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
                                            {(mag.driveWebViewLink || isValidPdfUrlCandidate(mag.pdfUrl)) && (
                                                <a
                                                    href={mag.driveWebViewLink || mag.pdfUrl}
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
                                                        Direct PDF / Drive Link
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

                                                    {/* Google Drive Backup Toggle */}
                                                    <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                        <label className="flex items-center gap-2.5 cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                checked={uploadToDrive}
                                                                onChange={(e) =>
                                                                    setUploadToDrive(e.target.checked)
                                                                }
                                                                className="w-4 h-4 accent-blue-600 rounded"
                                                            />
                                                            <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                                                                <HardDrive
                                                                    size={14}
                                                                    className="text-blue-600"
                                                                />
                                                                Upload original PDF to Google Drive (
                                                                {AUTHORIZED_DRIVE_EMAIL})
                                                            </span>
                                                        </label>

                                                        {!isDriveConnected && !driveFolderInput.trim() && (
                                                            <button
                                                                type="button"
                                                                onClick={handleConnectGoogleDrive}
                                                                disabled={driveConnecting}
                                                                className="text-xs font-bold text-blue-700 hover:text-blue-900 underline shrink-0"
                                                            >
                                                                {driveConnecting
                                                                    ? "Connecting..."
                                                                    : "Connect Drive Now"}
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div>
                                                    <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                        Direct PDF URL or Google Drive Share Link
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
                                                            placeholder="https://drive.google.com/file/d/.../view or https://.../issue.pdf"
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
