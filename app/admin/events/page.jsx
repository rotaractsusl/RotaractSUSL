"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
import {
    Calendar,
    MapPin,
    Edit,
    Trash,
    CheckCircle,
    Plus,
    Users,
    Loader2,
    X,
    Image as ImageIcon,
    Search,
    ArrowRight,
    Star,
    PlayCircle,
    Radio,
    FileText,
    LayoutGrid,
    DollarSign,
    Share2,
    MessageSquare,
    ExternalLink,
    Trash2,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirmToast";
import { uploadFileToR2, deleteR2Media } from "@/lib/mediaUrl";
import { compressImageToWebP } from "@/lib/imageCompression";

const MODAL_TABS = [
    { id: "overview", label: "Overview", icon: LayoutGrid },
    { id: "content", label: "Report & Content", icon: FileText },
    { id: "media", label: "Media Gallery", icon: ImageIcon },
    { id: "relations", label: "Partners & Testimonials", icon: Share2 },
];

function resolveInitialTab(rawTab) {
    const val = (rawTab || "").toLowerCase().trim();
    if (val === "completed") return "completed";
    if (val === "happening" || val === "happening now" || val === "live") return "happening now";
    return "upcoming";
}

function splitGalleryImages(rawGallery) {
    const globalDocs = [];
    const projectDocs = [];
    if (!Array.isArray(rawGallery)) return { globalDocs, projectDocs };

    rawGallery.forEach((item) => {
        if (typeof item === "string" && item.trim()) {
            projectDocs.push({ url: item.trim(), featured: false });
        } else if (item && typeof item === "object" && typeof item.url === "string" && item.url.trim()) {
            if (item.featured) {
                globalDocs.push({ ...item, url: item.url.trim(), featured: true });
            } else {
                projectDocs.push({ ...item, url: item.url.trim(), featured: false });
            }
        }
    });
    return { globalDocs, projectDocs };
}

function sanitizeFolderName(name) {
    return (
        (name || "")
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9\s-]/g, "")
            .replace(/[\s-]+/g, "-")
            .replace(/^-+|-+$/g, "") || "untitled"
    );
}

function EventHandlingContent() {
    const searchParams = useSearchParams();

    // Data States
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({ total: 0, upcoming: 0, happening: 0, completed: 0 });

    // UI States
    const [view, setView] = useState(() => resolveInitialTab(searchParams.get("tab")));
    const [searchTerm, setSearchTerm] = useState("");
    const [mounted, setMounted] = useState(false);

    // Modal & Form States
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalTab, setModalTab] = useState("overview");
    const [isEditing, setIsEditing] = useState(false);
    const [currentEventId, setCurrentEventId] = useState(null);
    const [isMarkingAsDone, setIsMarkingAsDone] = useState(false);

    // Action States
    const [saving, setSaving] = useState(false);
    const [uploadMessage, setUploadMessage] = useState("");
    const [startingEventId, setStartingEventId] = useState(null);
    const [deletingEventId, setDeletingEventId] = useState(null);

    // File States
    const [selectedCoverFile, setSelectedCoverFile] = useState(null);
    const [globalGalleryFiles, setGlobalGalleryFiles] = useState([]);
    const [projectGalleryFiles, setProjectGalleryFiles] = useState([]);

    // Existing URLs (for editing)
    const [existingGlobalImages, setExistingGlobalImages] = useState([]);
    const [existingProjectImages, setExistingProjectImages] = useState([]);

    const coverInputRef = useRef(null);
    const globalInputRef = useRef(null);
    const projectInputRef = useRef(null);

    const [formData, setFormData] = useState({
        title: "",
        location: "",
        date: "",
        category: "",
        budget: "",
        description: "",
        longDescription: "",
        imageUrl: "",
        participants: "",
        partners: [],
        testimonials: [],
        status: "upcoming",
    });

    useEffect(() => {
        setMounted(true);
        fetchEvents();
    }, []);

    const fetchEvents = async () => {
        setLoading(true);
        try {
            const querySnapshot = await getDocs(collection(db, "events"));
            const eventsList = querySnapshot.docs.map((docSnap) => ({
                id: docSnap.id,
                ...docSnap.data(),
            }));

            eventsList.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
            setEvents(eventsList);

            setStats({
                total: eventsList.length,
                upcoming: eventsList.filter((e) => e.status === "upcoming").length,
                happening: eventsList.filter((e) => e.status === "happening now").length,
                completed: eventsList.filter((e) => e.status === "completed").length,
            });
        } catch (error) {
            console.error("Error fetching events:", error);
            toast.error("Failed to load events.");
        } finally {
            setLoading(false);
        }
    };

    // Compress & upload files to Cloudflare R2 in parallel batches
    const uploadFilesInBatches = async (files, folderName, onProgress, concurrency = 4) => {
        const urls = new Array(files.length);
        let done = 0;

        for (let i = 0; i < files.length; i += concurrency) {
            const batch = files.slice(i, i + concurrency);
            await Promise.all(
                batch.map(async (file, batchIdx) => {
                    const compressed = await compressImageToWebP(file, {
                        maxWidth: 1920,
                        maxHeight: 1920,
                        quality: 0.84,
                    });
                    const { url } = await uploadFileToR2(compressed.blob, {
                        folder: `Projects/${folderName}`,
                        fileName: compressed.fileName,
                    });
                    urls[i + batchIdx] = url;
                    done += 1;
                    if (onProgress) onProgress(done, files.length);
                })
            );
        }

        return urls;
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const resetForm = () => {
        setFormData({
            title: "",
            location: "",
            date: "",
            category: "",
            budget: "",
            description: "",
            longDescription: "",
            imageUrl: "",
            participants: "",
            partners: [],
            testimonials: [],
            status: "upcoming",
        });

        setSelectedCoverFile(null);
        setGlobalGalleryFiles([]);
        setProjectGalleryFiles([]);
        setExistingGlobalImages([]);
        setExistingProjectImages([]);

        if (coverInputRef.current) coverInputRef.current.value = "";
        if (globalInputRef.current) globalInputRef.current.value = "";
        if (projectInputRef.current) projectInputRef.current.value = "";

        setModalTab("overview");
        setIsEditing(false);
        setCurrentEventId(null);
        setIsMarkingAsDone(false);
        setUploadMessage("");
        setIsModalOpen(false);
    };

    const openCreateModal = () => {
        resetForm();
        setIsModalOpen(true);
    };

    const populateModalFromEvent = (event, { markDone = false } = {}) => {
        setIsEditing(true);
        setCurrentEventId(event.id);
        setIsMarkingAsDone(markDone);
        setModalTab("overview");

        const { globalDocs, projectDocs } = splitGalleryImages(event.galleryImages);
        setExistingGlobalImages(globalDocs);
        setExistingProjectImages(projectDocs);
        setSelectedCoverFile(null);
        setGlobalGalleryFiles([]);
        setProjectGalleryFiles([]);

        setFormData({
            title: event.title || event.name || "",
            location: event.location || "",
            date: event.date || "",
            category: event.category || event.avenue || "",
            budget: event.budget || "",
            description: event.description || "",
            longDescription: event.longDescription || "",
            imageUrl: event.imageUrl || event.image || "",
            participants: Array.isArray(event.participants)
                ? event.participants.join(", ")
                : "",
            partners: Array.isArray(event.partners) ? [...event.partners] : [],
            testimonials: Array.isArray(event.testimonials)
                ? event.testimonials.map((t) => ({
                      quote: t?.quote || "",
                      author: t?.author || "",
                  }))
                : [],
            status: markDone ? "completed" : event.status || "upcoming",
        });

        setIsModalOpen(true);
    };

    const removeNewFile = (type, index) => {
        if (type === "global") {
            setGlobalGalleryFiles((prev) => prev.filter((_, i) => i !== index));
        } else {
            setProjectGalleryFiles((prev) => prev.filter((_, i) => i !== index));
        }
    };

    const removeExistingImage = (type, index) => {
        if (type === "global") {
            setExistingGlobalImages((prev) => prev.filter((_, i) => i !== index));
        } else {
            setExistingProjectImages((prev) => prev.filter((_, i) => i !== index));
        }
    };

    // Partners & Testimonials helpers
    const addPartner = () => {
        setFormData((prev) => ({ ...prev, partners: [...prev.partners, ""] }));
    };

    const updatePartner = (index, value) => {
        setFormData((prev) => {
            const next = [...prev.partners];
            next[index] = value;
            return { ...prev, partners: next };
        });
    };

    const removePartner = (index) => {
        setFormData((prev) => ({
            ...prev,
            partners: prev.partners.filter((_, i) => i !== index),
        }));
    };

    const addTestimonial = () => {
        setFormData((prev) => ({
            ...prev,
            testimonials: [...prev.testimonials, { quote: "", author: "" }],
        }));
    };

    const updateTestimonial = (index, field, value) => {
        setFormData((prev) => {
            const next = prev.testimonials.map((t, i) =>
                i === index ? { ...t, [field]: value } : t
            );
            return { ...prev, testimonials: next };
        });
    };

    const removeTestimonial = (index) => {
        setFormData((prev) => ({
            ...prev,
            testimonials: prev.testimonials.filter((_, i) => i !== index),
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        const title = formData.title.trim();
        const location = formData.location.trim();
        const date = formData.date.trim();
        const description = formData.description.trim();

        if (!title || !location || !date || !description) {
            setModalTab("overview");
            toast.error("Please fill in Title, Location, Date, and Short Description.");
            return;
        }

        if (!isEditing && !selectedCoverFile && !formData.imageUrl.trim()) {
            setModalTab("overview");
            toast.error("Please upload a cover image or provide an image URL.");
            return;
        }

        setSaving(true);
        setUploadMessage("Preparing save...");

        try {
            const folderName = sanitizeFolderName(title);

            // 1. Cover Image
            let imageUrl = formData.imageUrl.trim();
            if (selectedCoverFile) {
                setUploadMessage("Optimizing & uploading cover image...");
                const compressedCover = await compressImageToWebP(selectedCoverFile, {
                    maxWidth: 1600,
                    maxHeight: 1600,
                    quality: 0.85,
                });
                const { url } = await uploadFileToR2(compressedCover.blob, {
                    folder: `Projects/${folderName}`,
                    fileName: compressedCover.fileName,
                });
                imageUrl = url;
            }

            // 2. Global Gallery Images (featured: true)
            let newGlobalUrls = [];
            if (globalGalleryFiles.length > 0) {
                setUploadMessage(
                    `Uploading featured photos (0 / ${globalGalleryFiles.length})...`
                );
                newGlobalUrls = await uploadFilesInBatches(
                    globalGalleryFiles,
                    folderName,
                    (done, total) =>
                        setUploadMessage(`Uploading featured photos (${done} / ${total})...`)
                );
            }

            // 3. Project-Only Gallery Images (featured: false)
            let newProjectUrls = [];
            if (projectGalleryFiles.length > 0) {
                setUploadMessage(
                    `Uploading project photos (0 / ${projectGalleryFiles.length})...`
                );
                newProjectUrls = await uploadFilesInBatches(
                    projectGalleryFiles,
                    folderName,
                    (done, total) =>
                        setUploadMessage(`Uploading project photos (${done} / ${total})...`)
                );
            }

            const finalGallery = [
                ...existingGlobalImages.map((img) => ({ url: img.url, featured: true })),
                ...newGlobalUrls.map((url) => ({ url, featured: true })),
                ...existingProjectImages.map((img) => ({ url: img.url, featured: false })),
                ...newProjectUrls.map((url) => ({ url, featured: false })),
            ];

            const cleanPartners = formData.partners
                .map((p) => (typeof p === "string" ? p.trim() : ""))
                .filter(Boolean);

            const cleanTestimonials = formData.testimonials
                .map((t) => ({
                    quote: (t?.quote || "").trim(),
                    author: (t?.author || "").trim(),
                }))
                .filter((t) => t.quote || t.author);

            const cleanParticipants = formData.participants
                .split(",")
                .map((email) => email.trim())
                .filter(Boolean);

            setUploadMessage("Saving project...");

            const cleanCategory = formData.category.trim();
            const eventData = {
                title,
                name: title,
                location,
                date,
                category: cleanCategory,
                avenue: cleanCategory,
                budget: formData.budget.trim(),
                description,
                longDescription: formData.longDescription.trim(),
                imageUrl,
                galleryImages: finalGallery,
                partners: cleanPartners,
                testimonials: cleanTestimonials,
                participants: cleanParticipants,
                updatedAt: Timestamp.now(),
            };

            if (isMarkingAsDone) {
                eventData.status = "completed";
                await updateDoc(doc(db, "events", currentEventId), eventData);
                toast.success("Project marked as completed!");
            } else if (isEditing) {
                eventData.status = formData.status || "upcoming";
                await updateDoc(doc(db, "events", currentEventId), eventData);
                toast.success("Project updated successfully!");
            } else {
                eventData.status = "upcoming";
                eventData.createdAt = Timestamp.now();
                await addDoc(collection(db, "events"), eventData);
                toast.success("Project created successfully!");
            }

            resetForm();
            await fetchEvents();
        } catch (error) {
            console.error("Error saving event:", error);
            toast.error(error.message || "Failed to save project. Check console for details.");
        } finally {
            setSaving(false);
            setUploadMessage("");
        }
    };

    const handleDelete = async (id) => {
        if (
            !(await confirmToast({
                message: "Delete this event permanently?",
                confirmLabel: "Delete",
            }))
        ) {
            return;
        }
        const targetEvent = events.find((e) => e.id === id);
        setDeletingEventId(id);
        try {
            await deleteDoc(doc(db, "events", id));
            const nextEvents = events.filter((e) => e.id !== id);
            setEvents(nextEvents);
            setStats({
                total: nextEvents.length,
                upcoming: nextEvents.filter((e) => e.status === "upcoming").length,
                happening: nextEvents.filter((e) => e.status === "happening now").length,
                completed: nextEvents.filter((e) => e.status === "completed").length,
            });

            if (targetEvent) {
                const galleryUrls = Array.isArray(targetEvent.galleryImages)
                    ? targetEvent.galleryImages.map((item) =>
                          typeof item === "string" ? item : item?.url
                      )
                    : [];
                void deleteR2Media(
                    [targetEvent.imageUrl, targetEvent.image, ...galleryUrls],
                    { allowedPrefixes: ["Projects/", "Gallery/"] }
                );
            }

            toast.success("Event deleted successfully.");
        } catch (error) {
            console.error("Error deleting:", error);
            toast.error("Failed to delete event.");
        } finally {
            setDeletingEventId(null);
        }
    };

    const handleStartEvent = async (event) => {
        if (
            !(await confirmToast({
                message: `Start "${event.title || event.name}" now?`,
                description: "This will make the event LIVE and visible under Happening Now.",
                confirmLabel: "Start Event",
            }))
        ) {
            return;
        }

        setStartingEventId(event.id);
        try {
            await updateDoc(doc(db, "events", event.id), {
                status: "happening now",
                updatedAt: Timestamp.now(),
            });
            toast.success(`"${event.title || event.name}" is now LIVE!`, {
                action: {
                    label: "Edit Data",
                    onClick: () => populateModalFromEvent({ ...event, status: "happening now" }),
                },
            });
            await fetchEvents();
        } catch (error) {
            console.error("Error starting event:", error);
            toast.error("Failed to start event.");
        } finally {
            setStartingEventId(null);
        }
    };

    const filteredEvents = events
        .filter((e) => e.status === view)
        .filter((e) => {
            const term = searchTerm.toLowerCase();
            if (!term) return true;
            return (
                (e.title && e.title.toLowerCase().includes(term)) ||
                (e.name && e.name.toLowerCase().includes(term)) ||
                (e.location && e.location.toLowerCase().includes(term)) ||
                (e.category && e.category.toLowerCase().includes(term))
            );
        });

    const LoadingSkeleton = () => (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
                <div key={i} className="h-96 bg-gray-100 rounded-2xl animate-pulse" />
            ))}
        </div>
    );

    const totalGlobalCount = existingGlobalImages.length + globalGalleryFiles.length;
    const totalProjectCount = existingProjectImages.length + projectGalleryFiles.length;

    return (
        <div className="space-y-8 max-w-7xl mx-auto pb-20">
            {/* Header */}
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">
                        Events &amp; Projects
                    </h1>
                    <p className="text-gray-500 mt-1 font-medium">
                        Manage upcoming events, live projects, full reports, galleries, partners, and testimonials in one place.
                    </p>
                </div>
                <button
                    onClick={openCreateModal}
                    className="px-5 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 flex items-center gap-2 active:scale-95 shrink-0"
                >
                    <Plus size={20} /> Add New Project
                </button>
            </header>

            {/* Stats Overview */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                    {
                        label: "Upcoming Events",
                        value: stats.upcoming,
                        icon: Calendar,
                        lightColor: "bg-pink-50 text-pink-600",
                        targetView: "upcoming",
                    },
                    {
                        label: "Happening Now",
                        value: stats.happening,
                        icon: Radio,
                        lightColor: "bg-amber-50 text-amber-600",
                        targetView: "happening now",
                    },
                    {
                        label: "Completed Projects",
                        value: stats.completed,
                        icon: CheckCircle,
                        lightColor: "bg-green-50 text-green-600",
                        targetView: "completed",
                    },
                    {
                        label: "Total Activities",
                        value: stats.total,
                        icon: Users,
                        lightColor: "bg-blue-50 text-blue-600",
                        targetView: null,
                    },
                ].map((stat, idx) => (
                    <motion.button
                        key={idx}
                        type="button"
                        onClick={() => stat.targetView && setView(stat.targetView)}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.08 }}
                        className={`text-left bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-5 hover:shadow-md transition-shadow ${
                            stat.targetView ? "cursor-pointer" : "cursor-default"
                        }`}
                    >
                        <div className={`p-4 rounded-xl ${stat.lightColor}`}>
                            <stat.icon size={28} />
                        </div>
                        <div>
                            <p className="text-sm text-gray-500 font-medium mb-1">{stat.label}</p>
                            <h3 className="text-3xl font-bold text-gray-900">{stat.value}</h3>
                        </div>
                    </motion.button>
                ))}
            </div>

            {/* Controls & Tabs */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 border-b border-gray-200 pb-1">
                <div className="flex gap-8">
                    <button
                        onClick={() => setView("upcoming")}
                        className={`pb-4 px-2 font-bold text-sm uppercase tracking-wide transition-colors relative ${
                            view === "upcoming"
                                ? "text-pink-600"
                                : "text-gray-400 hover:text-gray-600"
                        }`}
                    >
                        Upcoming
                        {view === "upcoming" && (
                            <motion.div
                                layoutId="tab"
                                className="absolute bottom-0 left-0 right-0 h-0.5 bg-pink-600"
                            />
                        )}
                    </button>
                    <button
                        onClick={() => setView("happening now")}
                        className={`pb-4 px-2 font-bold text-sm uppercase tracking-wide transition-colors relative flex items-center gap-2 ${
                            view === "happening now"
                                ? "text-amber-600"
                                : "text-gray-400 hover:text-gray-600"
                        }`}
                    >
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                        Happening Now
                        {view === "happening now" && (
                            <motion.div
                                layoutId="tab"
                                className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-600"
                            />
                        )}
                    </button>
                    <button
                        onClick={() => setView("completed")}
                        className={`pb-4 px-2 font-bold text-sm uppercase tracking-wide transition-colors relative ${
                            view === "completed"
                                ? "text-green-600"
                                : "text-gray-400 hover:text-gray-600"
                        }`}
                    >
                        Completed
                        {view === "completed" && (
                            <motion.div
                                layoutId="tab"
                                className="absolute bottom-0 left-0 right-0 h-0.5 bg-green-600"
                            />
                        )}
                    </button>
                </div>

                <div className="relative w-full md:w-72 mb-4 md:mb-2">
                    <Search
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                        size={18}
                    />
                    <input
                        type="text"
                        placeholder={`Search ${view} projects...`}
                        className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all text-sm"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
            </div>

            {/* Content Grid */}
            {loading ? (
                <LoadingSkeleton />
            ) : filteredEvents.length === 0 ? (
                <div className="text-center py-20 bg-gray-50 rounded-3xl border border-dashed border-gray-200">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
                        <Calendar size={32} />
                    </div>
                    <h3 className="text-lg font-bold text-gray-900">No {view} events found</h3>
                    <p className="text-gray-500">
                        Try adjusting your search or add a new project.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    <AnimatePresence mode="popLayout">
                        {filteredEvents.map((event, i) => (
                            <motion.div
                                key={event.id}
                                layout
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                transition={{ delay: i * 0.04 }}
                                className="group bg-white rounded-2xl shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 border border-gray-100 overflow-hidden flex flex-col h-full"
                            >
                                <div className="h-56 bg-gray-200 relative overflow-hidden">
                                    <img
                                        src={event.imageUrl || event.image}
                                        alt={event.title || event.name}
                                        className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-700"
                                        onError={(e) => {
                                            e.currentTarget.src =
                                                "https://via.placeholder.com/400x200?text=No+Image";
                                        }}
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                                    {event.category && (
                                        <span className="absolute top-4 left-4 bg-white/90 backdrop-blur-md text-gray-800 px-2.5 py-1 rounded-full text-[10px] font-bold shadow-sm">
                                            {event.category}
                                        </span>
                                    )}

                                    <div className="absolute top-4 right-4 flex gap-2">
                                        <span
                                            className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shadow-sm backdrop-blur-md ${
                                                event.status === "upcoming"
                                                    ? "bg-pink-500/90 text-white"
                                                    : event.status === "happening now"
                                                    ? "bg-amber-500/95 text-white flex items-center gap-1.5 ring-2 ring-amber-300/50"
                                                    : "bg-green-500/90 text-white"
                                            }`}
                                        >
                                            {event.status === "happening now" && (
                                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                            )}
                                            {event.status}
                                        </span>
                                    </div>
                                </div>

                                <div className="p-6 flex-1 flex flex-col">
                                    <h3 className="text-xl font-bold text-gray-900 mb-3 leading-tight">
                                        {event.title || event.name}
                                    </h3>

                                    <div className="space-y-2 mb-4">
                                        <div className="flex items-center gap-2 text-sm text-gray-600 font-medium bg-gray-50 px-2.5 py-1.5 rounded-lg w-fit">
                                            <Calendar size={15} className="text-pink-500" />{" "}
                                            {event.date || "TBA"}
                                        </div>
                                        <div className="flex items-center gap-2 text-sm text-gray-600 font-medium bg-gray-50 px-2.5 py-1.5 rounded-lg w-fit">
                                            <MapPin size={15} className="text-blue-500" />{" "}
                                            {event.location || "TBA"}
                                        </div>
                                    </div>

                                    <p className="text-gray-500 text-sm line-clamp-3 mb-5 flex-1 leading-relaxed">
                                        {event.description}
                                    </p>

                                    {view === "completed" &&
                                        Array.isArray(event.participants) &&
                                        event.participants.length > 0 && (
                                            <div className="mb-4 flex items-center gap-2 text-xs font-bold text-blue-700 bg-blue-50 py-2 px-3 rounded-lg border border-blue-100">
                                                <Users size={14} />
                                                {event.participants.length} Members Participated
                                            </div>
                                        )}

                                    <div className="flex gap-2 pt-4 border-t border-gray-100 mt-auto">
                                        {view === "upcoming" && (
                                            <>
                                                <button
                                                    onClick={() => handleStartEvent(event)}
                                                    disabled={startingEventId === event.id}
                                                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold text-xs rounded-lg transition-colors disabled:opacity-50"
                                                    title="Start project and go live"
                                                >
                                                    {startingEventId === event.id ? (
                                                        <Loader2
                                                            size={14}
                                                            className="animate-spin text-amber-600"
                                                        />
                                                    ) : (
                                                        <PlayCircle
                                                            size={14}
                                                            className="text-amber-600"
                                                        />
                                                    )}
                                                    {startingEventId === event.id
                                                        ? "Starting..."
                                                        : "Start"}
                                                </button>
                                                <button
                                                    onClick={() =>
                                                        populateModalFromEvent(event, {
                                                            markDone: true,
                                                        })
                                                    }
                                                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 font-bold text-xs transition-colors"
                                                >
                                                    <CheckCircle size={14} /> Mark Done
                                                </button>
                                            </>
                                        )}
                                        {view === "happening now" && (
                                            <>
                                                <button
                                                    onClick={() => populateModalFromEvent(event)}
                                                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-amber-500 text-white hover:bg-amber-600 font-bold text-xs rounded-lg transition-colors shadow-sm"
                                                    title="Update all project details while live"
                                                >
                                                    <Edit size={14} /> Update Data
                                                </button>
                                                <button
                                                    onClick={() =>
                                                        populateModalFromEvent(event, {
                                                            markDone: true,
                                                        })
                                                    }
                                                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 font-bold text-xs transition-colors"
                                                >
                                                    <CheckCircle size={14} /> Mark Done
                                                </button>
                                            </>
                                        )}
                                        {view === "completed" && (
                                            <Link
                                                href={`/projects/${event.id}`}
                                                target="_blank"
                                                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-gray-100 text-gray-700 hover:bg-gray-200 font-bold text-xs rounded-lg transition-colors"
                                            >
                                                <ExternalLink size={14} /> View Page
                                            </Link>
                                        )}
                                        <button
                                            onClick={() => populateModalFromEvent(event)}
                                            className="p-2.5 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 hover:text-blue-800 transition-colors"
                                            title="Edit project & report"
                                        >
                                            <Edit size={16} />
                                        </button>
                                        <button
                                            onClick={() => handleDelete(event.id)}
                                            disabled={deletingEventId === event.id}
                                            className="p-2.5 bg-red-50 text-red-700 rounded-lg hover:bg-red-100 hover:text-red-800 transition-colors disabled:opacity-50"
                                            title="Delete"
                                        >
                                            {deletingEventId === event.id ? (
                                                <Loader2
                                                    size={16}
                                                    className="animate-spin text-red-600"
                                                />
                                            ) : (
                                                <Trash size={16} />
                                            )}
                                        </button>
                                    </div>
                                </div>
                            </motion.div>
                        ))}
                    </AnimatePresence>
                </div>
            )}

            {/* Unified Tabbed Create / Edit / Complete Modal */}
            {mounted &&
                createPortal(
                    <AnimatePresence>
                        {isModalOpen && (
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="fixed inset-0 bg-black/60 backdrop-blur-md z-[9999] flex items-center justify-center p-4"
                                onClick={() => !saving && setIsModalOpen(false)}
                            >
                                <motion.div
                                    initial={{ scale: 0.96, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 0.96, opacity: 0 }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]"
                                >
                                    {/* Modal Header */}
                                    <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/60">
                                        <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                            {isMarkingAsDone ? (
                                                <>
                                                    <CheckCircle className="text-green-600" />
                                                    Complete Project
                                                </>
                                            ) : isEditing ? (
                                                <>
                                                    <Edit className="text-blue-600" />
                                                    Edit Project &amp; Report
                                                </>
                                            ) : (
                                                <>
                                                    <Plus className="text-pink-600" />
                                                    Create New Project
                                                </>
                                            )}
                                        </h3>
                                        {!saving && (
                                            <button
                                                type="button"
                                                onClick={() => setIsModalOpen(false)}
                                                className="text-gray-400 hover:text-gray-700 p-1 rounded-lg hover:bg-gray-200/70 transition-colors"
                                            >
                                                <X size={22} />
                                            </button>
                                        )}
                                    </div>

                                    {/* Modal Tabs */}
                                    <div className="px-4 sm:px-6 border-b border-gray-100 bg-white flex items-center gap-1 overflow-x-auto shrink-0">
                                        {MODAL_TABS.map((tab) => {
                                            const active = modalTab === tab.id;
                                            return (
                                                <button
                                                    key={tab.id}
                                                    type="button"
                                                    onClick={() => setModalTab(tab.id)}
                                                    className={`flex items-center gap-2 px-3.5 py-3 text-xs sm:text-sm font-bold border-b-2 transition-colors whitespace-nowrap ${
                                                        active
                                                            ? "border-pink-600 text-pink-600"
                                                            : "border-transparent text-gray-500 hover:text-gray-800"
                                                    }`}
                                                >
                                                    <tab.icon size={15} />
                                                    <span>{tab.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {/* Modal Body */}
                                    <div className="p-6 overflow-y-auto flex-1">
                                        <form id="eventForm" onSubmit={handleSubmit} className="space-y-6">
                                            {/* TAB 1: OVERVIEW */}
                                            {modalTab === "overview" && (
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                                    <div className="md:col-span-2">
                                                        <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                            Project Title *
                                                        </label>
                                                        <input
                                                            name="title"
                                                            value={formData.title}
                                                            onChange={handleInputChange}
                                                            required
                                                            className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none text-sm"
                                                        />
                                                    </div>

                                                    {isEditing && (
                                                        <div className="md:col-span-2">
                                                            <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                                Event Status
                                                            </label>
                                                            <select
                                                                name="status"
                                                                value={formData.status || "upcoming"}
                                                                onChange={handleInputChange}
                                                                className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none bg-white font-medium text-gray-800 text-sm"
                                                            >
                                                                <option value="upcoming">Upcoming</option>
                                                                <option value="happening now">
                                                                    Happening Now (Live)
                                                                </option>
                                                                <option value="completed">Completed</option>
                                                            </select>
                                                        </div>
                                                    )}

                                                    <div>
                                                        <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                            Location *
                                                        </label>
                                                        <div className="relative">
                                                            <MapPin
                                                                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                                                                size={17}
                                                            />
                                                            <input
                                                                name="location"
                                                                value={formData.location}
                                                                onChange={handleInputChange}
                                                                required
                                                                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none text-sm"
                                                            />
                                                        </div>
                                                    </div>

                                                    <div>
                                                        <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                            Date *
                                                        </label>
                                                        <div className="relative">
                                                            <Calendar
                                                                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                                                                size={17}
                                                            />
                                                            <input
                                                                type="date"
                                                                name="date"
                                                                value={formData.date}
                                                                onChange={handleInputChange}
                                                                required
                                                                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none text-sm"
                                                            />
                                                        </div>
                                                    </div>

                                                    <div>
                                                        <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                            Category (Optional)
                                                        </label>
                                                        <input
                                                            name="category"
                                                            value={formData.category}
                                                            onChange={handleInputChange}
                                                            placeholder="e.g. Community Service"
                                                            className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none text-sm"
                                                        />
                                                    </div>

                                                    <div>
                                                        <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                            Budget (Optional)
                                                        </label>
                                                        <div className="relative">
                                                            <DollarSign
                                                                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                                                                size={17}
                                                            />
                                                            <input
                                                                name="budget"
                                                                value={formData.budget}
                                                                onChange={handleInputChange}
                                                                placeholder="e.g. 50,000 LKR"
                                                                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none text-sm"
                                                            />
                                                        </div>
                                                    </div>

                                                    {/* Cover Image Upload or URL */}
                                                    <div className="md:col-span-2 space-y-2.5">
                                                        <label className="block text-sm font-bold text-gray-700">
                                                            Cover Image *
                                                        </label>
                                                        <div className="border-2 border-dashed border-gray-200 rounded-xl p-3 hover:bg-gray-50 transition-colors relative">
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
                                                                <div className="h-44 w-full rounded-lg overflow-hidden">
                                                                    <img
                                                                        src={URL.createObjectURL(
                                                                            selectedCoverFile
                                                                        )}
                                                                        alt="Cover preview"
                                                                        className="w-full h-full object-cover"
                                                                    />
                                                                </div>
                                                            ) : formData.imageUrl ? (
                                                                <div className="h-44 w-full rounded-lg overflow-hidden">
                                                                    <img
                                                                        src={formData.imageUrl}
                                                                        alt="Cover preview"
                                                                        className="w-full h-full object-cover"
                                                                    />
                                                                </div>
                                                            ) : (
                                                                <div className="py-7 text-center text-gray-400 text-sm">
                                                                    Click or drop a cover image
                                                                    <ImageIcon className="mx-auto mt-2" />
                                                                </div>
                                                            )}
                                                        </div>
                                                        <input
                                                            type="url"
                                                            name="imageUrl"
                                                            value={formData.imageUrl}
                                                            onChange={handleInputChange}
                                                            placeholder="Or paste an image URL..."
                                                            className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-xs focus:ring-2 focus:ring-pink-500 outline-none"
                                                        />
                                                    </div>

                                                    <div className="md:col-span-2">
                                                        <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                            Short Description *
                                                        </label>
                                                        <textarea
                                                            name="description"
                                                            value={formData.description}
                                                            onChange={handleInputChange}
                                                            required
                                                            rows={3}
                                                            placeholder="Brief summary shown on project cards..."
                                                            className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none text-sm"
                                                        />
                                                    </div>
                                                </div>
                                            )}

                                            {/* TAB 2: REPORT & CONTENT */}
                                            {modalTab === "content" && (
                                                <div className="space-y-6">
                                                    <div>
                                                        <label className="block text-sm font-bold text-gray-700 mb-1.5">
                                                            Detailed Project Report / Article (Optional)
                                                        </label>
                                                        <textarea
                                                            name="longDescription"
                                                            value={formData.longDescription}
                                                            onChange={handleInputChange}
                                                            rows={10}
                                                            placeholder="Write the full project report, outcomes, highlights, and impact shown on the project detail page..."
                                                            className="w-full p-3.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-pink-500 outline-none text-sm leading-relaxed"
                                                        />
                                                    </div>

                                                    <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                                                        <label className="block text-sm font-bold text-blue-900 mb-1 flex items-center gap-2">
                                                            <Users size={16} /> Participants (Optional)
                                                        </label>
                                                        <p className="text-xs text-blue-600 mb-3 font-medium">
                                                            Comma-separated participant email addresses.
                                                        </p>
                                                        <textarea
                                                            name="participants"
                                                            value={formData.participants}
                                                            onChange={handleInputChange}
                                                            rows={3}
                                                            className="w-full p-3 border border-blue-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white"
                                                            placeholder="member1@example.com, member2@example.com..."
                                                        />
                                                    </div>
                                                </div>
                                            )}

                                            {/* TAB 3: MEDIA GALLERY */}
                                            {modalTab === "media" && (
                                                <div className="space-y-6">
                                                    {/* 1. Global (Featured) Gallery Section */}
                                                    <div className="bg-pink-50 p-4 rounded-xl border border-pink-100">
                                                        <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
                                                            <label className="text-sm font-bold text-pink-900 flex items-center gap-2">
                                                                <Star size={16} fill="currentColor" />
                                                                Global Gallery Images ({totalGlobalCount})
                                                            </label>
                                                            <span className="text-[10px] uppercase font-bold text-pink-600 bg-white px-2.5 py-1 rounded-full">
                                                                Shows on Gallery &amp; Project Page
                                                            </span>
                                                        </div>

                                                        {existingGlobalImages.length > 0 && (
                                                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-3">
                                                                {existingGlobalImages.map((img, idx) => (
                                                                    <div
                                                                        key={`eg-${idx}`}
                                                                        className="relative h-20 rounded-lg overflow-hidden group bg-white"
                                                                    >
                                                                        <img
                                                                            src={img.url}
                                                                            alt={`Featured ${idx + 1}`}
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                removeExistingImage(
                                                                                    "global",
                                                                                    idx
                                                                                )
                                                                            }
                                                                            className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                                                        >
                                                                            <X size={12} />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}

                                                        <input
                                                            type="file"
                                                            multiple
                                                            accept="image/*"
                                                            ref={globalInputRef}
                                                            onChange={(e) =>
                                                                setGlobalGalleryFiles((prev) => [
                                                                    ...prev,
                                                                    ...Array.from(e.target.files || []),
                                                                ])
                                                            }
                                                            className="block w-full text-sm text-pink-700 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-pink-100 file:text-pink-700 hover:file:bg-pink-200 mb-3"
                                                        />

                                                        {globalGalleryFiles.length > 0 && (
                                                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                                                                {globalGalleryFiles.map((file, idx) => (
                                                                    <div
                                                                        key={`ng-${idx}`}
                                                                        className="relative h-20 rounded-lg overflow-hidden group border border-pink-200 bg-white"
                                                                    >
                                                                        <img
                                                                            src={URL.createObjectURL(
                                                                                file
                                                                            )}
                                                                            alt={file.name}
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                removeNewFile(
                                                                                    "global",
                                                                                    idx
                                                                                )
                                                                            }
                                                                            className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                                                        >
                                                                            <X size={12} />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* 2. Project-Only Gallery Section */}
                                                    <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
                                                        <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
                                                            <label className="text-sm font-bold text-gray-800 flex items-center gap-2">
                                                                <ImageIcon size={16} />
                                                                Project-Only Images ({totalProjectCount})
                                                            </label>
                                                            <span className="text-[10px] uppercase font-bold text-gray-500 bg-white px-2.5 py-1 rounded-full">
                                                                Only on Project Page
                                                            </span>
                                                        </div>

                                                        {existingProjectImages.length > 0 && (
                                                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-3">
                                                                {existingProjectImages.map((img, idx) => (
                                                                    <div
                                                                        key={`ep-${idx}`}
                                                                        className="relative h-20 rounded-lg overflow-hidden group bg-white"
                                                                    >
                                                                        <img
                                                                            src={img.url}
                                                                            alt={`Project ${idx + 1}`}
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                removeExistingImage(
                                                                                    "project",
                                                                                    idx
                                                                                )
                                                                            }
                                                                            className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                                                        >
                                                                            <X size={12} />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}

                                                        <input
                                                            type="file"
                                                            multiple
                                                            accept="image/*"
                                                            ref={projectInputRef}
                                                            onChange={(e) =>
                                                                setProjectGalleryFiles((prev) => [
                                                                    ...prev,
                                                                    ...Array.from(e.target.files || []),
                                                                ])
                                                            }
                                                            className="block w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-gray-200 file:text-gray-700 hover:file:bg-gray-300 mb-3"
                                                        />

                                                        {projectGalleryFiles.length > 0 && (
                                                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                                                                {projectGalleryFiles.map((file, idx) => (
                                                                    <div
                                                                        key={`np-${idx}`}
                                                                        className="relative h-20 rounded-lg overflow-hidden group border border-gray-200 bg-white"
                                                                    >
                                                                        <img
                                                                            src={URL.createObjectURL(
                                                                                file
                                                                            )}
                                                                            alt={file.name}
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                removeNewFile(
                                                                                    "project",
                                                                                    idx
                                                                                )
                                                                            }
                                                                            className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                                                        >
                                                                            <X size={12} />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {/* TAB 4: PARTNERS & TESTIMONIALS */}
                                            {modalTab === "relations" && (
                                                <div className="space-y-6">
                                                    {/* Partners */}
                                                    <div className="p-5 bg-gray-50 border border-gray-200 rounded-2xl">
                                                        <div className="flex justify-between items-center mb-4">
                                                            <h4 className="font-bold text-gray-800 flex items-center gap-2 text-sm">
                                                                <Share2
                                                                    className="text-orange-500"
                                                                    size={17}
                                                                />
                                                                Partners &amp; Sponsors
                                                            </h4>
                                                            <button
                                                                type="button"
                                                                onClick={addPartner}
                                                                className="text-xs font-bold bg-white border border-gray-200 hover:bg-gray-100 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1"
                                                            >
                                                                <Plus size={14} /> Add Partner
                                                            </button>
                                                        </div>
                                                        <div className="space-y-2">
                                                            {formData.partners.map((partner, idx) => (
                                                                <div key={idx} className="flex gap-2">
                                                                    <input
                                                                        type="text"
                                                                        value={partner}
                                                                        onChange={(e) =>
                                                                            updatePartner(
                                                                                idx,
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        placeholder="Partner Name"
                                                                        className="flex-1 p-2.5 bg-white border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-pink-500"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            removePartner(idx)
                                                                        }
                                                                        className="p-2.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl"
                                                                    >
                                                                        <Trash2 size={16} />
                                                                    </button>
                                                                </div>
                                                            ))}
                                                            {formData.partners.length === 0 && (
                                                                <p className="text-xs text-gray-400 italic">
                                                                    No partners listed.
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Testimonials */}
                                                    <div className="p-5 bg-gray-50 border border-gray-200 rounded-2xl">
                                                        <div className="flex justify-between items-center mb-4">
                                                            <h4 className="font-bold text-gray-800 flex items-center gap-2 text-sm">
                                                                <MessageSquare
                                                                    className="text-green-600"
                                                                    size={17}
                                                                />
                                                                Testimonials
                                                            </h4>
                                                            <button
                                                                type="button"
                                                                onClick={addTestimonial}
                                                                className="text-xs font-bold bg-white border border-gray-200 hover:bg-gray-100 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1"
                                                            >
                                                                <Plus size={14} /> Add Testimonial
                                                            </button>
                                                        </div>
                                                        <div className="space-y-3">
                                                            {formData.testimonials.map((t, idx) => (
                                                                <div
                                                                    key={idx}
                                                                    className="p-4 bg-white rounded-xl border border-gray-200 relative space-y-2.5"
                                                                >
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            removeTestimonial(idx)
                                                                        }
                                                                        className="absolute top-2.5 right-2.5 p-1 text-gray-300 hover:text-red-500 transition-colors"
                                                                    >
                                                                        <X size={16} />
                                                                    </button>
                                                                    <textarea
                                                                        value={t.quote}
                                                                        onChange={(e) =>
                                                                            updateTestimonial(
                                                                                idx,
                                                                                "quote",
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        placeholder="Quote text..."
                                                                        rows={2}
                                                                        className="w-full p-2.5 pr-8 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-pink-500"
                                                                    />
                                                                    <input
                                                                        type="text"
                                                                        value={t.author}
                                                                        onChange={(e) =>
                                                                            updateTestimonial(
                                                                                idx,
                                                                                "author",
                                                                                e.target.value
                                                                            )
                                                                        }
                                                                        placeholder="Author Name"
                                                                        className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm font-semibold text-gray-700 outline-none focus:ring-2 focus:ring-pink-500"
                                                                    />
                                                                </div>
                                                            ))}
                                                            {formData.testimonials.length === 0 && (
                                                                <p className="text-xs text-gray-400 italic">
                                                                    No testimonials added.
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </form>
                                    </div>

                                    {/* Modal Footer */}
                                    <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between gap-3 shrink-0">
                                        <div>
                                            {saving && (
                                                <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 bg-blue-50 py-1.5 px-3 rounded-lg border border-blue-100">
                                                    <Loader2 size={13} className="animate-spin" />
                                                    <span>{uploadMessage || "Saving..."}</span>
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <button
                                                type="button"
                                                disabled={saving}
                                                onClick={() => setIsModalOpen(false)}
                                                className="px-5 py-2.5 text-gray-600 font-bold hover:bg-gray-200 rounded-xl transition-colors text-sm disabled:opacity-50"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                form="eventForm"
                                                disabled={saving}
                                                className={`px-6 py-2.5 text-white font-bold rounded-xl transition-all shadow-lg text-sm flex items-center gap-2 disabled:opacity-60 ${
                                                    isMarkingAsDone
                                                        ? "bg-gradient-to-r from-green-600 to-emerald-600 hover:to-emerald-700"
                                                        : "bg-gray-900 hover:bg-gray-800"
                                                }`}
                                            >
                                                {saving ? (
                                                    <Loader2 className="animate-spin" size={16} />
                                                ) : (
                                                    <ArrowRight size={16} />
                                                )}
                                                {saving
                                                    ? "Saving..."
                                                    : isMarkingAsDone
                                                    ? "Complete Project"
                                                    : isEditing
                                                    ? "Save Changes"
                                                    : "Create Project"}
                                            </button>
                                        </div>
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

export default function EventHandling() {
    return (
        <Suspense
            fallback={
                <div className="flex items-center justify-center py-20">
                    <Loader2 className="animate-spin text-pink-600" size={32} />
                </div>
            }
        >
            <EventHandlingContent />
        </Suspense>
    );
}
