"use client";

import React, { useState, useEffect, useRef } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { DEFAULT_HERO_SLIDES } from "@/lib/heroSlides";
import { uploadFileToR2, deleteR2Media } from "@/lib/mediaUrl";
import { compressImageToWebP } from "@/lib/imageCompression";
import { confirmToast } from "@/lib/confirmToast";
import { toast } from "sonner";
import { motion } from "framer-motion";
import {
    Upload,
    Save,
    Loader2,
    Trash2,
    ArrowUp,
    ArrowDown,
    RotateCcw,
    Image as ImageIcon,
    RefreshCw,
    Eye,
} from "lucide-react";

const ACCEPTED_IMAGE_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const PREVIEW_STACK = [
    { scale: 1, x: 0, y: 0, rotate: 0, opacity: 1, zIndex: 30 },
    { scale: 0.94, x: 14, y: 10, rotate: 4, opacity: 0.9, zIndex: 20 },
    { scale: 0.88, x: -12, y: 18, rotate: -4.5, opacity: 0.72, zIndex: 10 },
];

function createSlideId() {
    return `hero-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSlides(rawSlides) {
    return rawSlides
        .filter((s) => s && typeof s.src === "string" && s.src.trim().length > 0)
        .map((s, idx) => ({
            id: typeof s.id === "string" && s.id ? s.id : createSlideId(),
            src: s.src.trim(),
            alt:
                typeof s.alt === "string" && s.alt.trim()
                    ? s.alt.trim()
                    : typeof s.title === "string" && s.title.trim()
                        ? s.title.trim()
                        : `Hero photo ${idx + 1}`,
            tag: typeof s.tag === "string" ? s.tag : "",
            title: typeof s.title === "string" ? s.title : "",
        }));
}

export default function HeroPhotosAdmin() {
    const [slides, setSlides] = useState([]);
    const [loading, setLoading] = useState(true);
    const [usingDefaults, setUsingDefaults] = useState(false);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadStatus, setUploadStatus] = useState("");
    const [replacingId, setReplacingId] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [previewIndex, setPreviewIndex] = useState(0);

    const fileInputRef = useRef(null);
    const replaceInputRef = useRef(null);
    const replaceTargetIdRef = useRef(null);
    const trackedHeroUrlsRef = useRef(new Set());

    useEffect(() => {
        fetchHeroSlides();
    }, []);

    // Live auto-cycling preview (matches homepage 3.5s interval)
    useEffect(() => {
        if (slides.length <= 1) return;
        const timer = setInterval(() => {
            setPreviewIndex((prev) => (prev + 1) % slides.length);
        }, 3500);
        return () => clearInterval(timer);
    }, [slides.length]);

    const fetchHeroSlides = async () => {
        setLoading(true);
        try {
            const snap = await getDoc(doc(db, "adminSettings", "public"));
            const data = snap.exists() ? snap.data() : {};
            if (Array.isArray(data?.heroSlides) && data.heroSlides.length > 0) {
                const normalized = normalizeSlides(data.heroSlides);
                if (normalized.length > 0) {
                    setSlides(normalized);
                    trackedHeroUrlsRef.current = new Set(normalized.map((s) => s.src));
                    setUsingDefaults(false);
                    setLoading(false);
                    return;
                }
            }
            setSlides(DEFAULT_HERO_SLIDES.map((s) => ({ ...s, id: s.id || createSlideId() })));
            setUsingDefaults(true);
        } catch (err) {
            console.error("Error loading hero slides:", err);
            toast.error("Failed to load hero photos.");
            setSlides(DEFAULT_HERO_SLIDES.map((s) => ({ ...s, id: s.id || createSlideId() })));
            setUsingDefaults(true);
        } finally {
            setLoading(false);
        }
    };

    const validateFile = (file) => {
        if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
            toast.error(`Skipped "${file.name}": unsupported image type.`);
            return false;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            toast.error(`Skipped "${file.name}": exceeds 10MB limit.`);
            return false;
        }
        return true;
    };

    const handleUploadFiles = async (fileList) => {
        const files = Array.from(fileList || []).filter(validateFile);
        if (files.length === 0) return;

        setUploading(true);
        const addedSlides = [];
        try {
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                setUploadStatus(`Optimizing & uploading ${i + 1} of ${files.length} to Cloudflare R2...`);
                const compressed = await compressImageToWebP(file, {
                    maxWidth: 1920,
                    maxHeight: 1920,
                    quality: 0.85,
                });
                const { url } = await uploadFileToR2(compressed.blob, {
                    folder: "Hero",
                    fileName: compressed.fileName,
                });
                trackedHeroUrlsRef.current.add(url);
                addedSlides.push({
                    id: createSlideId(),
                    src: url,
                    alt: file.name.replace(/\.[^/.]+$/, "") || "Rotaract SUSL highlight",
                    tag: "",
                    title: "",
                });
            }

            setSlides((prev) => [...prev, ...addedSlides]);
            setUsingDefaults(false);
            toast.success(
                `Uploaded ${addedSlides.length} photo(s). Remember to click Save Changes!`
            );
        } catch (err) {
            console.error("Hero upload failed:", err);
            toast.error(err?.message || "Failed to upload photo(s).");
        } finally {
            setUploading(false);
            setUploadStatus("");
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const triggerReplacePhoto = (slideId) => {
        replaceTargetIdRef.current = slideId;
        replaceInputRef.current?.click();
    };

    const handleReplaceFile = async (e) => {
        const file = e.target.files?.[0];
        const targetId = replaceTargetIdRef.current;
        if (replaceInputRef.current) replaceInputRef.current.value = "";
        if (!file || !targetId || !validateFile(file)) return;

        setReplacingId(targetId);
        try {
            const compressed = await compressImageToWebP(file, {
                maxWidth: 1920,
                maxHeight: 1920,
                quality: 0.85,
            });
            const { url } = await uploadFileToR2(compressed.blob, {
                folder: "Hero",
                fileName: compressed.fileName,
            });
            trackedHeroUrlsRef.current.add(url);
            setSlides((prev) =>
                prev.map((slide) =>
                    slide.id === targetId
                        ? {
                              ...slide,
                              src: url,
                              alt: slide.title || file.name.replace(/\.[^/.]+$/, "") || slide.alt,
                          }
                        : slide
                )
            );
            setUsingDefaults(false);
            toast.success("Photo replaced. Click Save Changes to publish!");
        } catch (err) {
            console.error("Replace photo failed:", err);
            toast.error(err?.message || "Failed to replace photo.");
        } finally {
            setReplacingId(null);
            replaceTargetIdRef.current = null;
        }
    };

    const updateSlideField = (slideId, field, value) => {
        setSlides((prev) =>
            prev.map((slide) => (slide.id === slideId ? { ...slide, [field]: value } : slide))
        );
    };

    const moveSlide = (index, direction) => {
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= slides.length) return;
        setSlides((prev) => {
            const next = [...prev];
            const [moved] = next.splice(index, 1);
            next.splice(targetIndex, 0, moved);
            return next;
        });
    };

    const removeSlide = (slideId) => {
        setSlides((prev) => {
            const next = prev.filter((s) => s.id !== slideId);
            setPreviewIndex((p) => (next.length === 0 ? 0 : p % next.length));
            return next;
        });
    };

    const handleResetDefaults = async () => {
        const ok = await confirmToast({
            message: "Reset hero photos back to the default slides? (You'll still need to click Save Changes.)",
            confirmLabel: "Reset",
        });
        if (!ok) return;
        setSlides(DEFAULT_HERO_SLIDES.map((s) => ({ ...s, id: createSlideId() })));
        setPreviewIndex(0);
        toast.info("Restored default slides. Click Save Changes to apply.");
    };

    const handleSave = async () => {
        if (saving || uploading || replacingId) return;
        const cleanedSlides = slides
            .filter((s) => s.src && s.src.trim())
            .map((s, idx) => ({
                id: s.id || createSlideId(),
                src: s.src.trim(),
                tag: (s.tag || "").trim(),
                title: (s.title || "").trim(),
                alt: (s.title || s.alt || `Rotaract SUSL highlight ${idx + 1}`).trim(),
            }));

        if (cleanedSlides.length === 0) {
            toast.error("Please keep at least one hero photo before saving.");
            return;
        }

        setSaving(true);
        try {
            await setDoc(
                doc(db, "adminSettings", "public"),
                {
                    heroSlides: cleanedSlides,
                    heroUpdatedAt: new Date().toISOString(),
                },
                { merge: true }
            );

            const activeUrls = new Set(cleanedSlides.map((s) => s.src));
            const removedHeroUrls = Array.from(trackedHeroUrlsRef.current).filter(
                (url) => !activeUrls.has(url)
            );
            trackedHeroUrlsRef.current = activeUrls;
            if (removedHeroUrls.length > 0) {
                void deleteR2Media(removedHeroUrls, { allowedPrefixes: ["Hero/"] });
            }

            setSlides(cleanedSlides);
            setUsingDefaults(false);
            toast.success("Hero photos saved! Homepage updated live.");
        } catch (err) {
            console.error("Failed to save hero slides:", err);
            toast.error(err?.message || "Failed to save hero photos.");
        } finally {
            setSaving(false);
        }
    };

    const visiblePreviewCount = Math.min(3, slides.length);
    const visiblePreviewSlides = Array.from({ length: visiblePreviewCount }, (_, offset) => {
        const slideIndex = (previewIndex + offset) % slides.length;
        return { offset, slideIndex, slide: slides[slideIndex] };
    });

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[50vh]">
                <Loader2 className="animate-spin text-pink-600" size={32} />
            </div>
        );
    }

    return (
        <div className="max-w-7xl mx-auto pb-20 space-y-8 font-poppins">
            {/* Hidden Replace Input */}
            <input
                ref={replaceInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                className="hidden"
                onChange={handleReplaceFile}
            />

            {/* Header */}
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-gray-200 pb-6">
                <div>
                    <h1 className="text-3xl font-bold font-playfair text-gray-900 tracking-tight flex flex-wrap items-center gap-3">
                        Homepage Hero Photos
                        {usingDefaults && (
                            <span className="bg-amber-100 text-amber-800 text-xs font-poppins font-bold px-3 py-1 rounded-full border border-amber-200">
                                Using Default Slides
                            </span>
                        )}
                    </h1>
                    <p className="text-gray-500 mt-1 text-sm">
                        Upload, reorder, and edit captions for the auto-cycling 3D photo deck on the homepage. Changes go live immediately after saving.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={handleResetDefaults}
                        disabled={saving || uploading}
                        className="px-4 py-2.5 bg-white border border-gray-200 text-gray-700 font-semibold rounded-xl hover:bg-gray-50 transition-colors text-sm flex items-center gap-2 disabled:opacity-50"
                    >
                        <RotateCcw size={16} />
                        Reset Defaults
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || uploading || Boolean(replacingId)}
                        className="px-6 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 text-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        {saving ? "Saving..." : "Save Changes"}
                    </button>
                </div>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Left Column — Uploader & Editable Slide List */}
                <div className="lg:col-span-7 space-y-6">
                    {/* Multi-Photo Dropzone */}
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                        className="hidden"
                        onChange={(e) => handleUploadFiles(e.target.files)}
                    />
                    <div
                        onClick={() => {
                            if (!uploading) fileInputRef.current?.click();
                        }}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                        }}
                        onDragLeave={(e) => {
                            e.preventDefault();
                            setIsDragging(false);
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            setIsDragging(false);
                            if (!uploading) handleUploadFiles(e.dataTransfer.files);
                        }}
                        className={`w-full p-8 border-2 border-dashed rounded-2xl text-center cursor-pointer transition-colors ${
                            isDragging
                                ? "border-pink-500 bg-pink-50"
                                : "border-gray-200 bg-white hover:border-pink-400 hover:bg-gray-50"
                        }`}
                    >
                        {uploading ? (
                            <div className="flex flex-col items-center gap-2">
                                <Loader2 size={28} className="animate-spin text-pink-600" />
                                <p className="text-sm font-semibold text-gray-800">{uploadStatus}</p>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center gap-2">
                                <div className="w-12 h-12 rounded-full bg-pink-50 text-pink-600 flex items-center justify-center">
                                    <Upload size={22} />
                                </div>
                                <p className="text-sm font-bold text-gray-900">
                                    Click or drag &amp; drop photos to add
                                </p>
                                <p className="text-xs text-gray-500">
                                    Landscape photos (4:3 / 3:2) look best · JPG, PNG, WebP (Max 10MB each)
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Slide Cards */}
                    {slides.length === 0 ? (
                        <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-gray-200">
                            <ImageIcon size={32} className="mx-auto text-gray-300 mb-2" />
                            <p className="text-sm font-semibold text-gray-600">No hero photos yet</p>
                            <p className="text-xs text-gray-400 mt-1">
                                Upload at least one photo above or click Reset Defaults.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {slides.map((slide, index) => (
                                <div
                                    key={slide.id}
                                    className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm flex flex-col sm:flex-row gap-4 items-start sm:items-center"
                                >
                                    {/* Thumbnail */}
                                    <div className="relative w-full sm:w-36 aspect-[4/3] rounded-xl overflow-hidden bg-gray-100 border border-gray-200 shrink-0">
                                        <img
                                            src={slide.src}
                                            alt={slide.title || `Slide ${index + 1}`}
                                            className="w-full h-full object-cover"
                                        />
                                        <span className="absolute top-2 left-2 bg-black/70 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                                            #{index + 1}
                                        </span>
                                        {replacingId === slide.id && (
                                            <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                                                <Loader2 className="animate-spin text-white" size={20} />
                                            </div>
                                        )}
                                    </div>

                                    {/* Editable Fields */}
                                    <div className="flex-1 w-full space-y-2.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            <div>
                                                <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1">
                                                    Tag (Optional)
                                                </label>
                                                <input
                                                    type="text"
                                                    value={slide.tag}
                                                    onChange={(e) =>
                                                        updateSlideField(slide.id, "tag", e.target.value)
                                                    }
                                                    placeholder="e.g. INCEPTION’26"
                                                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1">
                                                    Title (Optional)
                                                </label>
                                                <input
                                                    type="text"
                                                    value={slide.title}
                                                    onChange={(e) =>
                                                        updateSlideField(slide.id, "title", e.target.value)
                                                    }
                                                    placeholder="e.g. 3rd Installation Ceremony"
                                                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none"
                                                />
                                            </div>
                                        </div>

                                        {/* Row Actions */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                            <button
                                                type="button"
                                                onClick={() => triggerReplacePhoto(slide.id)}
                                                disabled={Boolean(replacingId) || uploading}
                                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                                            >
                                                <RefreshCw size={13} />
                                                Replace Photo
                                            </button>

                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => moveSlide(index, -1)}
                                                    disabled={index === 0}
                                                    title="Move up"
                                                    className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed"
                                                >
                                                    <ArrowUp size={15} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => moveSlide(index, 1)}
                                                    disabled={index === slides.length - 1}
                                                    title="Move down"
                                                    className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed"
                                                >
                                                    <ArrowDown size={15} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => removeSlide(slide.id)}
                                                    title="Delete slide"
                                                    className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Right Column — Live Auto-Cycling 3D Preview */}
                <div className="lg:col-span-5">
                    <div className="lg:sticky lg:top-8 bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-sm font-bold text-gray-800">
                                <Eye size={16} className="text-pink-600" />
                                <span>Live Deck Preview</span>
                            </div>
                            <span className="text-xs text-gray-400 font-medium">
                                Auto-cycles every 3.5s
                            </span>
                        </div>

                        <div className="relative w-full px-4 pt-3 pb-8 overflow-hidden rounded-xl bg-gradient-to-br from-white via-pink-50/40 to-white border border-gray-100">
                            {slides.length === 0 ? (
                                <div className="aspect-[4/3] flex items-center justify-center text-gray-400 text-sm">
                                    Add a photo to preview
                                </div>
                            ) : (
                                <div className="relative w-full aspect-[4/3]">
                                    {visiblePreviewSlides
                                        .slice()
                                        .reverse()
                                        .map(({ offset, slideIndex, slide }) => {
                                            const target = PREVIEW_STACK[offset] || PREVIEW_STACK[2];
                                            return (
                                                <motion.div
                                                    key={slide.id || `${slide.src}-${slideIndex}`}
                                                    style={{ zIndex: target.zIndex }}
                                                    initial={false}
                                                    animate={{
                                                        scale: target.scale,
                                                        x: target.x,
                                                        y: target.y,
                                                        rotate: target.rotate,
                                                        opacity: target.opacity,
                                                    }}
                                                    transition={{
                                                        type: "spring",
                                                        stiffness: 220,
                                                        damping: 26,
                                                    }}
                                                    className="absolute inset-0 rounded-2xl overflow-hidden ring-4 ring-white shadow-xl bg-gray-100"
                                                >
                                                    <img
                                                        src={slide.src}
                                                        alt={slide.title || `Preview ${slideIndex + 1}`}
                                                        className="w-full h-full object-cover"
                                                    />
                                                    {(slide.tag || slide.title || slides.length > 1) && (
                                                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent pt-12 pb-3.5 px-4 flex items-end justify-between gap-2">
                                                            <div className="space-y-1 min-w-0">
                                                                {slide.tag && (
                                                                    <span className="inline-block rounded-full bg-pink-600/90 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                                                                        {slide.tag}
                                                                    </span>
                                                                )}
                                                                {slide.title && (
                                                                    <p className="font-playfair text-sm font-medium text-white truncate">
                                                                        {slide.title}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            {slides.length > 1 && (
                                                                <span className="text-[10px] font-semibold text-white/90 bg-white/15 backdrop-blur-md px-2 py-0.5 rounded-full shrink-0 border border-white/20">
                                                                    {String(slideIndex + 1).padStart(2, "0")} /{" "}
                                                                    {String(slides.length).padStart(2, "0")}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </motion.div>
                                            );
                                        })}
                                </div>
                            )}
                        </div>

                        <p className="text-xs text-gray-500">
                            Stored in Firestore (<code className="text-[11px] bg-gray-100 px-1 py-0.5 rounded">adminSettings/public</code>) with images hosted on Cloudflare R2 (<code className="text-[11px] bg-gray-100 px-1 py-0.5 rounded">Hero/</code>).
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
