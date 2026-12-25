"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
    collection,
    addDoc,
    getDocs,
    doc,
    updateDoc,
    deleteDoc,
    Timestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { uploadFileToR2, deleteR2Media } from "@/lib/mediaUrl";
import { compressImageToWebP } from "@/lib/imageCompression";
import { confirmToast } from "@/lib/confirmToast";
import { toast } from "sonner";
import {
    Images,
    Plus,
    Edit,
    Trash2,
    Loader2,
    X,
    Upload,
    Star,
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    Eye,
    EyeOff,
    FolderOpen,
    Calendar,
    ArrowRight,
} from "lucide-react";

const CATEGORY_OPTIONS = [
    "Fellowship",
    "Club Service",
    "Community Service",
    "Professional Development",
    "International Service",
    "Public Image",
    "General",
];

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

function slugify(value) {
    return (value || "")
        .toString()
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
}

function getTodayDate() {
    return new Date().toISOString().split("T")[0];
}

function formatDate(dateStr) {
    if (!dateStr) return "No date";
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return dateStr;
    return parsed.toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

function normalizeImages(rawImages) {
    if (!Array.isArray(rawImages)) return [];
    return rawImages
        .map((img) => {
            if (typeof img === "string") {
                return { url: img.trim(), caption: "" };
            }
            if (img && typeof img.url === "string" && img.url.trim()) {
                return {
                    url: img.url.trim(),
                    caption: typeof img.caption === "string" ? img.caption : "",
                };
            }
            return null;
        })
        .filter(Boolean);
}

export default function AdminGalleryCollections() {
    const [collections, setCollections] = useState([]);
    const [projectCollections, setProjectCollections] = useState([]);
    const [loading, setLoading] = useState(true);

    // Modal state
    const [mounted, setMounted] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0 });
    const [isDragging, setIsDragging] = useState(false);

    const fileInputRef = useRef(null);
    const sessionFolderSlugRef = useRef("");

    const [formData, setFormData] = useState({
        title: "",
        description: "",
        category: "Fellowship",
        date: getTodayDate(),
        published: true,
        coverUrl: "",
        images: [],
    });

    useEffect(() => {
        setMounted(true);
        fetchAllCollections();
    }, []);

    const fetchAllCollections = async () => {
        setLoading(true);
        try {
            const [gallerySnap, eventsSnap] = await Promise.all([
                getDocs(collection(db, "gallery")),
                getDocs(collection(db, "events")),
            ]);

            const customList = gallerySnap.docs
                .map((docSnap) => {
                    const data = docSnap.data() || {};
                    const imgs = normalizeImages(data.images);
                    return {
                        id: docSnap.id,
                        title: data.title || "Untitled Collection",
                        description: data.description || "",
                        category: data.category || "General",
                        date: data.date || "",
                        coverUrl: data.coverUrl || imgs[0]?.url || "",
                        images: imgs,
                        published: data.published !== false,
                        createdAtMs: data.createdAt?.toMillis?.() || 0,
                    };
                })
                .sort((a, b) => {
                    const da = a.date ? new Date(a.date).getTime() : a.createdAtMs;
                    const dbMs = b.date ? new Date(b.date).getTime() : b.createdAtMs;
                    return dbMs - da;
                });

            const syncedProjects = eventsSnap.docs
                .map((docSnap) => {
                    const data = docSnap.data() || {};
                    const rawGallery = Array.isArray(data.galleryImages)
                        ? data.galleryImages
                        : [];
                    const featured = rawGallery.filter(
                        (img) =>
                            (typeof img === "string" && img.trim()) ||
                            (img && img.featured === true && img.url)
                    );
                    if (featured.length === 0) return null;
                    const firstUrl =
                        typeof featured[0] === "string" ? featured[0] : featured[0].url;
                    return {
                        id: docSnap.id,
                        title: data.title || data.name || "Untitled Project",
                        date: data.date || "",
                        category: data.avenue || data.category || "Project",
                        coverUrl: data.imageUrl || firstUrl || "",
                        count: featured.length,
                    };
                })
                .filter(Boolean)
                .sort((a, b) => {
                    const da = a.date ? new Date(a.date).getTime() : 0;
                    const dbMs = b.date ? new Date(b.date).getTime() : 0;
                    return dbMs - da;
                });

            setCollections(customList);
            setProjectCollections(syncedProjects);
        } catch (error) {
            console.error("Error loading gallery collections:", error);
            toast.error("Failed to load gallery collections.");
        } finally {
            setLoading(false);
        }
    };

    const resetForm = () => {
        setFormData({
            title: "",
            description: "",
            category: "Fellowship",
            date: getTodayDate(),
            published: true,
            coverUrl: "",
            images: [],
        });
        setEditingId(null);
        setUploading(false);
        setUploadProgress({ current: 0, total: 0 });
        setIsDragging(false);
        sessionFolderSlugRef.current = "";
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const openCreateModal = () => {
        resetForm();
        setIsModalOpen(true);
    };

    const openEditModal = (col) => {
        const imgs = normalizeImages(col.images);
        const existingFolderMatch = imgs
            .map((img) => img.url.match(/\/Gallery\/([^/]+)\//i)?.[1])
            .find(Boolean);
        sessionFolderSlugRef.current = existingFolderMatch || slugify(col.title) || "";
        setFormData({
            title: col.title || "",
            description: col.description || "",
            category: col.category || "General",
            date: col.date || getTodayDate(),
            published: col.published !== false,
            coverUrl: col.coverUrl || imgs[0]?.url || "",
            images: imgs,
        });
        setEditingId(col.id);
        setUploadProgress({ current: 0, total: 0 });
        setIsModalOpen(true);
    };

    const handleUploadFiles = async (fileList) => {
        const files = Array.from(fileList || []).filter((file) => {
            if (!file.type.startsWith("image/")) {
                toast.error(`Skipped "${file.name}" — only image files are allowed.`);
                return false;
            }
            if (file.size > MAX_IMAGE_BYTES) {
                toast.error(`Skipped "${file.name}" — exceeds 15 MB limit.`);
                return false;
            }
            return true;
        });

        if (files.length === 0) return;

        if (!sessionFolderSlugRef.current) {
            sessionFolderSlugRef.current = slugify(formData.title) || `collection-${Date.now()}`;
        }
        const folder = `Gallery/${sessionFolderSlugRef.current}`;

        setUploading(true);
        setUploadProgress({ current: 0, total: files.length });

        const uploaded = [];
        const concurrency = 3;
        let completed = 0;

        try {
            for (let i = 0; i < files.length; i += concurrency) {
                const batch = files.slice(i, i + concurrency);
                const batchResults = await Promise.all(
                    batch.map(async (file) => {
                        try {
                            const compressed = await compressImageToWebP(file, {
                                maxWidth: 1920,
                                maxHeight: 1920,
                                quality: 0.84,
                            });
                            const { url } = await uploadFileToR2(compressed.blob, {
                                folder,
                                fileName: compressed.fileName,
                            });
                            return { url, caption: "" };
                        } catch (err) {
                            console.error(`Upload failed for ${file.name}:`, err);
                            toast.error(`Failed to upload "${file.name}": ${err.message}`);
                            return null;
                        } finally {
                            completed += 1;
                            setUploadProgress({ current: completed, total: files.length });
                        }
                    })
                );
                batchResults.forEach((res) => {
                    if (res) uploaded.push(res);
                });
            }

            if (uploaded.length > 0) {
                setFormData((prev) => {
                    const nextImages = [...prev.images, ...uploaded];
                    return {
                        ...prev,
                        images: nextImages,
                        coverUrl: prev.coverUrl || nextImages[0]?.url || "",
                    };
                });
                toast.success(
                    `Uploaded ${uploaded.length} photo${uploaded.length === 1 ? "" : "s"} to Cloudflare R2.`
                );
            }
        } finally {
            setUploading(false);
            setUploadProgress({ current: 0, total: 0 });
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        if (uploading || saving) return;
        handleUploadFiles(e.dataTransfer?.files);
    };

    const handleRemoveImage = (index) => {
        setFormData((prev) => {
            const removed = prev.images[index];
            const nextImages = prev.images.filter((_, i) => i !== index);
            const nextCover =
                removed?.url === prev.coverUrl ? nextImages[0]?.url || "" : prev.coverUrl;
            return {
                ...prev,
                images: nextImages,
                coverUrl: nextCover,
            };
        });
    };

    const handleMoveImage = (index, direction) => {
        setFormData((prev) => {
            const targetIdx = index + direction;
            if (targetIdx < 0 || targetIdx >= prev.images.length) return prev;
            const nextImages = [...prev.images];
            const temp = nextImages[index];
            nextImages[index] = nextImages[targetIdx];
            nextImages[targetIdx] = temp;
            return { ...prev, images: nextImages };
        });
    };

    const handleSave = async (e) => {
        e.preventDefault();
        const trimmedTitle = formData.title.trim();
        if (!trimmedTitle) {
            toast.error("Please enter a collection title.");
            return;
        }
        if (formData.images.length === 0) {
            toast.error("Please upload at least one photo to the collection.");
            return;
        }

        setSaving(true);
        try {
            const payload = {
                title: trimmedTitle,
                description: formData.description.trim(),
                category: formData.category || "General",
                date: formData.date || getTodayDate(),
                coverUrl: formData.coverUrl || formData.images[0].url,
                images: formData.images.map((img) => ({
                    url: img.url,
                    caption: (img.caption || "").trim(),
                })),
                published: Boolean(formData.published),
                updatedAt: Timestamp.now(),
            };

            if (editingId) {
                await updateDoc(doc(db, "gallery", editingId), payload);
                toast.success("Collection updated!");
            } else {
                payload.createdAt = Timestamp.now();
                await addDoc(collection(db, "gallery"), payload);
                toast.success("Collection created!");
            }

            setIsModalOpen(false);
            resetForm();
            await fetchAllCollections();
        } catch (error) {
            console.error("Error saving collection:", error);
            toast.error(error.message || "Failed to save collection.");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (col) => {
        const confirmed = await confirmToast({
            message: `Delete collection "${col.title}"?`,
            confirmLabel: "Delete",
        });
        if (!confirmed) return;

        try {
            await deleteDoc(doc(db, "gallery", col.id));
            setCollections((prev) => prev.filter((item) => item.id !== col.id));

            const mediaToDelete = [
                col.coverUrl,
                ...(Array.isArray(col.images) ? col.images.map((img) => img?.url) : []),
            ];
            void deleteR2Media(mediaToDelete, { allowedPrefixes: ["Gallery/"] });

            toast.success("Collection deleted.");
        } catch (error) {
            console.error("Error deleting collection:", error);
            toast.error("Failed to delete collection.");
        }
    };

    const progressPct =
        uploadProgress.total > 0
            ? Math.round((uploadProgress.current / uploadProgress.total) * 100)
            : 0;

    return (
        <div className="space-y-10 max-w-7xl mx-auto pb-20">
            {/* Header */}
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">
                        Gallery Collections
                    </h1>
                    <p className="text-gray-500 mt-1 font-medium">
                        Create custom photo albums stored on Cloudflare R2. Project albums with featured photos sync automatically.
                    </p>
                </div>
                <button
                    onClick={openCreateModal}
                    className="px-5 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 flex items-center gap-2 active:scale-95 shrink-0"
                >
                    <Plus size={20} /> New Collection
                </button>
            </header>

            {loading ? (
                <div className="flex justify-center py-20">
                    <Loader2 className="animate-spin text-pink-600" size={40} />
                </div>
            ) : (
                <>
                    {/* Section 1: Custom Admin Collections */}
                    <section className="space-y-5">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <Images className="text-pink-600" size={22} />
                                <h2 className="text-xl font-bold text-gray-900">
                                    Custom Collections
                                </h2>
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-pink-50 text-pink-600">
                                    {collections.length}
                                </span>
                            </div>
                        </div>

                        {collections.length === 0 ? (
                            <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-gray-200 px-6">
                                <div className="w-16 h-16 bg-pink-50 rounded-2xl flex items-center justify-center mx-auto mb-4 text-pink-600">
                                    <FolderOpen size={30} />
                                </div>
                                <h3 className="text-lg font-bold text-gray-900 mb-1">
                                    No custom collections yet
                                </h3>
                                <p className="text-gray-500 text-sm max-w-md mx-auto mb-5">
                                    Create standalone albums for fellowship moments, workshops, or club highlights not tied to an event.
                                </p>
                                <button
                                    onClick={openCreateModal}
                                    className="px-4 py-2 bg-pink-600 text-white rounded-xl text-sm font-bold hover:bg-pink-700 transition-colors inline-flex items-center gap-2"
                                >
                                    <Plus size={16} /> Create First Collection
                                </button>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                {collections.map((col) => (
                                    <div
                                        key={col.id}
                                        className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col hover:shadow-lg transition-all group"
                                    >
                                        <div className="relative h-52 bg-gray-100 overflow-hidden">
                                            {col.coverUrl ? (
                                                <img
                                                    src={col.coverUrl}
                                                    alt={col.title}
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-gray-300">
                                                    <Images size={40} />
                                                </div>
                                            )}
                                            <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                                                <span className="bg-white/95 backdrop-blur-sm text-gray-800 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm">
                                                    {col.category}
                                                </span>
                                                <span
                                                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm inline-flex items-center gap-1 ${
                                                        col.published
                                                            ? "bg-emerald-600 text-white"
                                                            : "bg-gray-700 text-white"
                                                    }`}
                                                >
                                                    {col.published ? (
                                                        <>
                                                            <Eye size={11} /> Published
                                                        </>
                                                    ) : (
                                                        <>
                                                            <EyeOff size={11} /> Draft
                                                        </>
                                                    )}
                                                </span>
                                            </div>
                                            <div className="absolute bottom-3 right-3 bg-black/70 backdrop-blur-sm text-white px-2.5 py-1 rounded-full text-[11px] font-semibold">
                                                {col.images.length}{" "}
                                                {col.images.length === 1 ? "photo" : "photos"}
                                            </div>
                                        </div>

                                        <div className="p-5 flex flex-col flex-1">
                                            <div className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                                                <Calendar size={12} />
                                                <span>{formatDate(col.date)}</span>
                                            </div>
                                            <h3 className="text-lg font-bold text-gray-900 line-clamp-1 mb-1">
                                                {col.title}
                                            </h3>
                                            <p className="text-sm text-gray-500 line-clamp-2 mb-4 flex-1">
                                                {col.description || "Standalone gallery collection."}
                                            </p>

                                            <div className="pt-3.5 border-t border-gray-100 flex items-center justify-between gap-2">
                                                <Link
                                                    href={`/gallery?collection=custom-${col.id}`}
                                                    target="_blank"
                                                    className="text-xs font-bold text-pink-600 hover:underline inline-flex items-center gap-1"
                                                >
                                                    View Live <ExternalLink size={12} />
                                                </Link>
                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditModal(col)}
                                                        title="Edit collection"
                                                        className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                    >
                                                        <Edit size={16} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(col)}
                                                        title="Delete collection"
                                                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Section 2: Synced Project Collections (Read-Only) */}
                    <section className="space-y-5 pt-4 border-t border-gray-200/70">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                                <FolderOpen className="text-gray-700" size={20} />
                                <h2 className="text-xl font-bold text-gray-900">
                                    Synced Project Albums
                                </h2>
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-gray-100 text-gray-700">
                                    {projectCollections.length}
                                </span>
                            </div>
                            <Link
                                href="/admin/events"
                                className="text-xs font-bold text-pink-600 hover:underline inline-flex items-center gap-1"
                            >
                                Manage in Events &amp; Projects <ArrowRight size={13} />
                            </Link>
                        </div>

                        {projectCollections.length === 0 ? (
                            <p className="text-sm text-gray-500">
                                No events currently have featured gallery photos.
                            </p>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                                {projectCollections.map((ev) => (
                                    <div
                                        key={ev.id}
                                        className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col"
                                    >
                                        <div className="relative h-36 bg-gray-100">
                                            {ev.coverUrl && (
                                                <img
                                                    src={ev.coverUrl}
                                                    alt={ev.title}
                                                    className="w-full h-full object-cover"
                                                />
                                            )}
                                            <span className="absolute bottom-2 right-2 bg-black/70 text-white px-2 py-0.5 rounded-full text-[10px] font-semibold">
                                                {ev.count} {ev.count === 1 ? "photo" : "photos"}
                                            </span>
                                        </div>
                                        <div className="p-4 flex flex-col flex-1">
                                            <p className="text-[11px] font-medium text-gray-400">
                                                {formatDate(ev.date)}
                                            </p>
                                            <h3 className="text-sm font-bold text-gray-900 line-clamp-1 mt-0.5">
                                                {ev.title}
                                            </h3>
                                            <Link
                                                href={`/gallery?collection=event-${ev.id}`}
                                                target="_blank"
                                                className="mt-3 text-xs font-semibold text-pink-600 hover:underline inline-flex items-center gap-1"
                                            >
                                                Open Album <ExternalLink size={11} />
                                            </Link>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                </>
            )}

            {/* Create / Edit Collection Modal */}
            {mounted &&
                createPortal(
                    <AnimatePresence>
                        {isModalOpen && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
                                onClick={() => !saving && !uploading && setIsModalOpen(false)}
                            >
                                <motion.div
                                    initial={{ scale: 0.96, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 0.96, opacity: 0 }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
                                >
                                    <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                                        <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                            <Images className="text-pink-600" size={20} />
                                            {editingId ? "Edit Collection" : "New Gallery Collection"}
                                        </h3>
                                        {!saving && !uploading && (
                                            <button
                                                type="button"
                                                onClick={() => setIsModalOpen(false)}
                                                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 rounded-lg transition-colors"
                                            >
                                                <X size={20} />
                                            </button>
                                        )}
                                    </div>

                                    <form
                                        id="galleryCollectionForm"
                                        onSubmit={handleSave}
                                        className="flex-1 overflow-y-auto p-6 space-y-5"
                                    >
                                        {/* Metadata */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div className="sm:col-span-2">
                                                <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                    Collection Title *
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    value={formData.title}
                                                    onChange={(e) =>
                                                        setFormData((prev) => ({
                                                            ...prev,
                                                            title: e.target.value,
                                                        }))
                                                    }
                                                    placeholder="e.g. Annual Fellowship Night 2026"
                                                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-pink-500 outline-none"
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                    Date *
                                                </label>
                                                <input
                                                    type="date"
                                                    required
                                                    value={formData.date}
                                                    onChange={(e) =>
                                                        setFormData((prev) => ({
                                                            ...prev,
                                                            date: e.target.value,
                                                        }))
                                                    }
                                                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-pink-500 outline-none"
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                    Category
                                                </label>
                                                <select
                                                    value={formData.category}
                                                    onChange={(e) =>
                                                        setFormData((prev) => ({
                                                            ...prev,
                                                            category: e.target.value,
                                                        }))
                                                    }
                                                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:ring-2 focus:ring-pink-500 outline-none"
                                                >
                                                    {CATEGORY_OPTIONS.map((cat) => (
                                                        <option key={cat} value={cat}>
                                                            {cat}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div className="sm:col-span-2">
                                                <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                    Description (Optional)
                                                </label>
                                                <textarea
                                                    rows={2}
                                                    value={formData.description}
                                                    onChange={(e) =>
                                                        setFormData((prev) => ({
                                                            ...prev,
                                                            description: e.target.value,
                                                        }))
                                                    }
                                                    placeholder="Brief caption or story behind this collection..."
                                                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-pink-500 outline-none resize-none"
                                                />
                                            </div>

                                            <div className="sm:col-span-2">
                                                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={formData.published}
                                                        onChange={(e) =>
                                                            setFormData((prev) => ({
                                                                ...prev,
                                                                published: e.target.checked,
                                                            }))
                                                        }
                                                        className="w-4 h-4 accent-pink-600 rounded"
                                                    />
                                                    <span className="text-sm font-semibold text-gray-700">
                                                        Published (visible on public /gallery page)
                                                    </span>
                                                </label>
                                            </div>
                                        </div>

                                        {/* Multi-Photo Uploader */}
                                        <div>
                                            <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                Collection Photos * ({formData.images.length})
                                            </label>
                                            <div
                                                onDragOver={(e) => {
                                                    e.preventDefault();
                                                    setIsDragging(true);
                                                }}
                                                onDragLeave={() => setIsDragging(false)}
                                                onDrop={handleDrop}
                                                className={`relative border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${
                                                    isDragging
                                                        ? "border-pink-500 bg-pink-50"
                                                        : "border-gray-200 bg-gray-50/70 hover:bg-pink-50/40 hover:border-pink-300"
                                                }`}
                                            >
                                                <input
                                                    ref={fileInputRef}
                                                    type="file"
                                                    accept="image/*"
                                                    multiple
                                                    disabled={uploading || saving}
                                                    onChange={(e) => handleUploadFiles(e.target.files)}
                                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                                                />
                                                {uploading ? (
                                                    <div className="space-y-2.5 max-w-sm mx-auto">
                                                        <Loader2
                                                            className="animate-spin text-pink-600 mx-auto"
                                                            size={26}
                                                        />
                                                        <p className="text-sm font-bold text-gray-800">
                                                            Uploading photo {uploadProgress.current} of{" "}
                                                            {uploadProgress.total}...
                                                        </p>
                                                        <div className="h-2 w-full bg-pink-100 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-pink-600 transition-all duration-200 rounded-full"
                                                                style={{ width: `${progressPct}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="space-y-1 text-gray-500">
                                                        <Upload
                                                            className="mx-auto text-pink-600"
                                                            size={26}
                                                        />
                                                        <p className="text-sm font-bold text-gray-800">
                                                            Click or drag &amp; drop multiple photos
                                                        </p>
                                                        <p className="text-xs text-gray-500">
                                                            Uploaded directly to Cloudflare R2 (max 15 MB per image)
                                                        </p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Uploaded Photos Manager Grid */}
                                        {formData.images.length > 0 && (
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                                {formData.images.map((img, idx) => {
                                                    const isCover = img.url === formData.coverUrl;
                                                    return (
                                                        <div
                                                            key={`${img.url}-${idx}`}
                                                            className={`relative rounded-xl overflow-hidden bg-gray-100 border-2 group ${
                                                                isCover
                                                                    ? "border-pink-600 shadow-md"
                                                                    : "border-transparent"
                                                            }`}
                                                        >
                                                            <div className="aspect-[4/3] w-full">
                                                                <img
                                                                    src={img.url}
                                                                    alt={`Photo ${idx + 1}`}
                                                                    className="w-full h-full object-cover"
                                                                />
                                                            </div>

                                                            {isCover && (
                                                                <span className="absolute top-1.5 left-1.5 bg-pink-600 text-white px-2 py-0.5 rounded-full text-[10px] font-bold shadow">
                                                                    Cover
                                                                </span>
                                                            )}

                                                            <div className="p-1.5 bg-white border-t border-gray-100 flex items-center justify-between gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setFormData((prev) => ({
                                                                            ...prev,
                                                                            coverUrl: img.url,
                                                                        }))
                                                                    }
                                                                    title="Set as cover photo"
                                                                    className={`p-1 rounded-md transition-colors ${
                                                                        isCover
                                                                            ? "text-pink-600 bg-pink-50"
                                                                            : "text-gray-400 hover:text-amber-500 hover:bg-amber-50"
                                                                    }`}
                                                                >
                                                                    <Star
                                                                        size={14}
                                                                        fill={
                                                                            isCover
                                                                                ? "currentColor"
                                                                                : "none"
                                                                        }
                                                                    />
                                                                </button>
                                                                <div className="flex items-center gap-0.5">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleMoveImage(idx, -1)
                                                                        }
                                                                        disabled={idx === 0}
                                                                        title="Move left"
                                                                        className="p-1 text-gray-400 hover:text-gray-800 disabled:opacity-25 rounded"
                                                                    >
                                                                        <ChevronLeft size={14} />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleMoveImage(idx, 1)
                                                                        }
                                                                        disabled={
                                                                            idx ===
                                                                            formData.images.length -
                                                                                1
                                                                        }
                                                                        title="Move right"
                                                                        className="p-1 text-gray-400 hover:text-gray-800 disabled:opacity-25 rounded"
                                                                    >
                                                                        <ChevronRight size={14} />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handleRemoveImage(idx)
                                                                        }
                                                                        title="Remove photo"
                                                                        className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                                    >
                                                                        <Trash2 size={14} />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </form>

                                    <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3">
                                        <button
                                            type="button"
                                            disabled={saving || uploading}
                                            onClick={() => setIsModalOpen(false)}
                                            className="px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-200 rounded-xl transition-colors disabled:opacity-50"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            form="galleryCollectionForm"
                                            disabled={saving || uploading}
                                            className="px-6 py-2 bg-gray-900 text-white text-sm font-bold rounded-xl hover:bg-gray-800 transition-colors flex items-center gap-2 disabled:opacity-60"
                                        >
                                            {saving && <Loader2 className="animate-spin" size={16} />}
                                            {saving
                                                ? "Saving..."
                                                : editingId
                                                ? "Save Changes"
                                                : "Create Collection"}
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
