"use client";

import { useState, useEffect, useRef } from "react";
import { db } from "@/lib/firebase";
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc } from "firebase/firestore";
import {
    Edit2, Trash2, Plus, Loader2, Search, X,
    Trophy, Users, GraduationCap, Phone, Linkedin,
    Upload, Image as ImageIcon, Sparkles, CheckCircle2, AlertCircle
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { confirmToast } from "@/lib/confirmToast";
import { uploadFileToR2 } from "@/lib/mediaUrl";
import {
    LEADERBOARD_ROLES,
    LEADERBOARD_FACULTIES,
    getDefaultOrderForRole,
    parseLeaderboardFilename,
} from "@/lib/parseLeaderboardFilename";
import { processLeaderboardPhoto } from "@/lib/removeBackground";

const EXECUTIVE_ROLES = LEADERBOARD_ROLES.filter((r) => r.board === "executive");
const DIRECTOR_ROLES = LEADERBOARD_ROLES.filter((r) => r.board === "director");
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const BG_MODE_OPTIONS = [
    { value: "white", label: "White BG (Recommended)" },
    { value: "transparent", label: "Transparent PNG" },
    { value: "original", label: "Original" },
];

const EMPTY_FORM = {
    name: "",
    role: "",
    faculty: "",
    phone: "",
    linkedin: "",
    photo: "",
    positionOrder: 0,
};

function findMatchingMember(existingMembers, row) {
    const normalizedName = (row.name || "").trim().toLowerCase();
    const normalizedRole = (row.role || "").trim().toLowerCase();
    const order = Number(row.positionOrder) || 0;

    // 1. Exact name match always wins
    if (normalizedName) {
        const byName = existingMembers.find(
            (m) => (m.name || "").trim().toLowerCase() === normalizedName
        );
        if (byName) return byName;
    }

    // 2. For Vice President, multiple members share the role; only match by exact Order # if not already handled by name
    if (normalizedRole === "vice president") {
        if (order > 0) {
            return existingMembers.find(
                (m) =>
                    (m.role || "").trim().toLowerCase() === "vice president" &&
                    Number(m.positionOrder) === order
            ) || null;
        }
        return null;
    }

    // 3. For single-slot roles, match by Role + Order (or unique Role)
    if (normalizedRole) {
        const byRoleAndOrder = existingMembers.find(
            (m) =>
                (m.role || "").trim().toLowerCase() === normalizedRole &&
                (order === 0 || Number(m.positionOrder) === order)
        );
        if (byRoleAndOrder) return byRoleAndOrder;

        const sameRoleMembers = existingMembers.filter(
            (m) => (m.role || "").trim().toLowerCase() === normalizedRole
        );
        if (sameRoleMembers.length === 1) return sameRoleMembers[0];
    }

    return null;
}

export default function LeaderboardAdmin() {
    // Data States
    const [members, setMembers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({ total: 0, faculties: 0, positions: 0 });

    // UI States
    const [searchTerm, setSearchTerm] = useState("");
    const [mounted, setMounted] = useState(false);

    // Single Add/Edit Modal & Form States
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [saving, setSaving] = useState(false);
    const [selectedPhotoFile, setSelectedPhotoFile] = useState(null);
    const [processedPhotoFile, setProcessedPhotoFile] = useState(null);
    const [cachedCutoutBlob, setCachedCutoutBlob] = useState(null);
    const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
    const [bgMode, setBgMode] = useState("white");
    const [removingBg, setRemovingBg] = useState(false);
    const [bgProgress, setBgProgress] = useState(0);
    const [bgError, setBgError] = useState("");
    const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
    const photoInputRef = useRef(null);
    const previewUrlRef = useRef("");
    const bgRunIdRef = useRef(0);
    const [form, setForm] = useState(EMPTY_FORM);

    // Bulk Upload Modal States
    const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
    const [bulkRows, setBulkRows] = useState([]);
    const [bulkBgMode, setBulkBgMode] = useState("white");
    const [bulkUpdateExisting, setBulkUpdateExisting] = useState(true);
    const [bulkProcessing, setBulkProcessing] = useState(false);
    const [isDraggingBulk, setIsDraggingBulk] = useState(false);
    const bulkInputRef = useRef(null);
    const bulkRowsRef = useRef([]);

    const setPreviewUrlSafe = (nextUrl) => {
        if (previewUrlRef.current && previewUrlRef.current !== nextUrl) {
            URL.revokeObjectURL(previewUrlRef.current);
        }
        previewUrlRef.current = nextUrl;
        setPhotoPreviewUrl(nextUrl);
    };

    const clearSelectedPhotoFile = () => {
        bgRunIdRef.current += 1;
        setPreviewUrlSafe("");
        setSelectedPhotoFile(null);
        setProcessedPhotoFile(null);
        setCachedCutoutBlob(null);
        setRemovingBg(false);
        setBgProgress(0);
        setBgError("");
        setIsDraggingPhoto(false);
        if (photoInputRef.current) {
            photoInputRef.current.value = "";
        }
    };

    useEffect(() => {
        bulkRowsRef.current = bulkRows;
    }, [bulkRows]);

    useEffect(() => {
        return () => {
            if (previewUrlRef.current) {
                URL.revokeObjectURL(previewUrlRef.current);
            }
            bulkRowsRef.current.forEach((row) => {
                if (row.previewUrl) URL.revokeObjectURL(row.previewUrl);
            });
        };
    }, []);

    useEffect(() => {
        setMounted(true);
        fetchMembers();
    }, []);

    const fetchMembers = async () => {
        setLoading(true);
        try {
            const snap = await getDocs(collection(db, "leaderboard"));
            const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

            setMembers(data);

            const uniqueFaculties = new Set(data.map((m) => m.faculty).filter(Boolean));
            setStats({
                total: data.length,
                faculties: uniqueFaculties.size,
                positions: data.length,
            });
        } catch (error) {
            console.error("Error fetching members:", error);
        }
        setLoading(false);
    };

    const runBgProcessing = async (file, mode, existingCutout = null) => {
        const runId = ++bgRunIdRef.current;
        setBgError("");

        if (mode === "original") {
            setRemovingBg(false);
            setBgProgress(0);
            setProcessedPhotoFile(file);
            setPreviewUrlSafe(URL.createObjectURL(file));
            return;
        }

        setRemovingBg(true);
        setBgProgress(existingCutout ? 100 : 1);
        try {
            const result = await processLeaderboardPhoto(file, {
                mode,
                cachedCutoutBlob: existingCutout,
                onProgress: (pct) => {
                    if (bgRunIdRef.current === runId) {
                        setBgProgress(pct);
                    }
                },
            });
            if (bgRunIdRef.current !== runId) return;

            setCachedCutoutBlob(result.cutoutBlob);
            setProcessedPhotoFile(result.file);
            setPreviewUrlSafe(URL.createObjectURL(result.file));
            setBgProgress(100);
        } catch (error) {
            if (bgRunIdRef.current !== runId) return;
            console.error("Background removal failed:", error);
            setBgError("Background removal failed — keeping original photo.");
            setProcessedPhotoFile(file);
            setPreviewUrlSafe(URL.createObjectURL(file));
            toast.error("Background removal failed. Using original photo.");
        } finally {
            if (bgRunIdRef.current === runId) {
                setRemovingBg(false);
            }
        }
    };

    const handlePhotoFileSelect = (file) => {
        if (!file) return;
        if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
            toast.error("Invalid file type. Please upload JPG, PNG, WebP, GIF, or AVIF.");
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            toast.error("File size exceeds 10MB limit.");
            return;
        }

        setSelectedPhotoFile(file);
        setProcessedPhotoFile(null);
        setCachedCutoutBlob(null);
        setPreviewUrlSafe(URL.createObjectURL(file));

        // Auto-extract member details from filename
        const parsed = parseLeaderboardFilename(file.name);
        if (parsed.matchedFields.length > 0) {
            const appliedLabels = [];
            setForm((prev) => {
                const next = { ...prev };
                const shouldFill = (currentVal) => !editingId || !String(currentVal || "").trim();

                if (parsed.name && shouldFill(prev.name)) {
                    next.name = parsed.name;
                    appliedLabels.push("Name");
                }
                if (parsed.role && shouldFill(prev.role)) {
                    next.role = parsed.role;
                    if (!editingId || !prev.positionOrder) {
                        next.positionOrder = parsed.positionOrder || getDefaultOrderForRole(parsed.role);
                    }
                    appliedLabels.push("Role");
                }
                if (parsed.faculty && shouldFill(prev.faculty)) {
                    next.faculty = parsed.faculty;
                    appliedLabels.push("Faculty");
                }
                if (parsed.phone && shouldFill(prev.phone)) {
                    next.phone = parsed.phone;
                    appliedLabels.push("Phone");
                }
                return next;
            });

            if (appliedLabels.length > 0) {
                toast.info(`Auto-filled from filename: ${appliedLabels.join(", ")}`);
            }
        }

        runBgProcessing(file, bgMode, null);
    };

    const handleBgModeChange = (nextMode) => {
        setBgMode(nextMode);
        if (selectedPhotoFile) {
            runBgProcessing(selectedPhotoFile, nextMode, cachedCutoutBlob);
        }
    };

    const handleEdit = (member) => {
        clearSelectedPhotoFile();
        setEditingId(member.id);

        const derivedOrder =
            getDefaultOrderForRole(member.role || "") || Number(member.positionOrder) || 0;

        setForm({
            name: member.name || "",
            role: member.role || "",
            faculty: member.faculty || "",
            phone: member.phone || "",
            linkedin: member.linkedin || "",
            photo: member.photo || "",
            positionOrder: Number(member.positionOrder) || derivedOrder,
        });
        setIsModalOpen(true);
    };

    const handleDelete = async (id) => {
        if (!(await confirmToast({ message: "Delete this member permanently?", confirmLabel: "Delete" }))) return;
        try {
            await deleteDoc(doc(db, "leaderboard", id));
            setMembers((prev) => {
                const updated = prev.filter((m) => m.id !== id);
                const uniqueFaculties = new Set(updated.map((m) => m.faculty).filter(Boolean));
                setStats({
                    total: updated.length,
                    faculties: uniqueFaculties.size,
                    positions: updated.length,
                });
                return updated;
            });
            toast.success("Member deleted.");
        } catch (error) {
            console.error("Error deleting:", error);
            toast.error("Failed to delete member.");
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        if (saving || removingBg) return;
        setSaving(true);
        try {
            let photoUrl = form.photo || "";
            const fileToUpload = processedPhotoFile || selectedPhotoFile;
            if (fileToUpload) {
                const { url } = await uploadFileToR2(fileToUpload, { folder: "Leaderboard" });
                photoUrl = url;
            }
            const payload = {
                ...form,
                positionOrder: Number(form.positionOrder) || getDefaultOrderForRole(form.role) || 0,
                photo: photoUrl,
            };
            if (editingId) {
                await updateDoc(doc(db, "leaderboard", editingId), payload);
                setMembers((prev) => {
                    const updated = prev.map((m) => (m.id === editingId ? { ...m, ...payload } : m));
                    const uniqueFaculties = new Set(updated.map((m) => m.faculty).filter(Boolean));
                    setStats({
                        total: updated.length,
                        faculties: uniqueFaculties.size,
                        positions: updated.length,
                    });
                    return updated;
                });
                toast.success("Member updated!");
            } else {
                const ref = await addDoc(collection(db, "leaderboard"), payload);
                setMembers((prev) => {
                    const updated = [...prev, { id: ref.id, ...payload }];
                    const uniqueFaculties = new Set(updated.map((m) => m.faculty).filter(Boolean));
                    setStats({
                        total: updated.length,
                        faculties: uniqueFaculties.size,
                        positions: updated.length,
                    });
                    return updated;
                });
                toast.success("Member added!");
            }
            closeModal();
        } catch (error) {
            console.error("Error saving:", error);
            toast.error(error?.message || "Failed to save member.");
        } finally {
            setSaving(false);
        }
    };

    const closeModal = () => {
        clearSelectedPhotoFile();
        setIsModalOpen(false);
        setEditingId(null);
        setForm(EMPTY_FORM);
    };

    const openCreateModal = () => {
        closeModal();
        setIsModalOpen(true);
    };

    // --- Bulk Upload Handlers ---
    const openBulkModal = () => {
        setIsBulkModalOpen(true);
    };

    const closeBulkModal = () => {
        if (bulkProcessing) return;
        bulkRows.forEach((row) => {
            if (row.previewUrl) URL.revokeObjectURL(row.previewUrl);
        });
        setBulkRows([]);
        setIsDraggingBulk(false);
        if (bulkInputRef.current) bulkInputRef.current.value = "";
        setIsBulkModalOpen(false);
    };

    const handleBulkFilesAdd = (fileList) => {
        const incoming = Array.from(fileList || []);
        if (incoming.length === 0) return;

        const validRows = [];
        let skipped = 0;

        incoming.forEach((file, idx) => {
            if (!ACCEPTED_IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
                skipped += 1;
                return;
            }
            const parsed = parseLeaderboardFilename(file.name);
            validRows.push({
                rowId: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
                file,
                originalName: file.name,
                previewUrl: URL.createObjectURL(file),
                name: parsed.name || "",
                role: parsed.role || "",
                positionOrder: parsed.positionOrder || getDefaultOrderForRole(parsed.role) || 0,
                faculty: parsed.faculty || "",
                phone: parsed.phone || "",
                linkedin: "",
                status: "pending", // pending | bg | upload | save | done | error
                statusText: "",
                progress: 0,
            });
        });

        if (skipped > 0) {
            toast.warning(`Skipped ${skipped} unsupported file(s) (must be JPG/PNG/WebP/GIF/AVIF ≤ 10MB).`);
        }
        if (validRows.length > 0) {
            setBulkRows((prev) => [...prev, ...validRows]);
            toast.info(`Added ${validRows.length} photo(s) with details parsed from filenames.`);
        }
        if (bulkInputRef.current) bulkInputRef.current.value = "";
    };

    const updateBulkRow = (rowId, patch) => {
        setBulkRows((prev) => prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)));
    };

    const removeBulkRow = (rowId) => {
        setBulkRows((prev) => {
            const target = prev.find((r) => r.rowId === rowId);
            if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
            return prev.filter((r) => r.rowId !== rowId);
        });
    };

    const handleBulkUploadAll = async () => {
        if (bulkProcessing || bulkRows.length === 0) return;

        const pendingRows = bulkRows.filter((r) => r.status !== "done");
        if (pendingRows.length === 0) {
            toast.info("All rows are already uploaded.");
            return;
        }

        setBulkProcessing(true);
        let successCount = 0;
        let workingMembers = [...members];

        for (const row of pendingRows) {
            if (!row.name.trim()) {
                updateBulkRow(row.rowId, {
                    status: "error",
                    statusText: "Name is required",
                });
                continue;
            }

            try {
                let fileToUpload = row.file;

                if (bulkBgMode !== "original") {
                    updateBulkRow(row.rowId, {
                        status: "bg",
                        progress: 1,
                        statusText: "Removing BG 1%...",
                    });
                    const processed = await processLeaderboardPhoto(row.file, {
                        mode: bulkBgMode,
                        onProgress: (pct) => {
                            updateBulkRow(row.rowId, {
                                status: "bg",
                                progress: pct,
                                statusText: `Removing BG ${pct}%...`,
                            });
                        },
                    });
                    fileToUpload = processed.file;
                    updateBulkRow(row.rowId, {
                        previewUrl: (() => {
                            if (row.previewUrl) URL.revokeObjectURL(row.previewUrl);
                            return URL.createObjectURL(fileToUpload);
                        })(),
                    });
                }

                updateBulkRow(row.rowId, {
                    status: "upload",
                    statusText: "Uploading to R2...",
                });
                const { url } = await uploadFileToR2(fileToUpload, { folder: "Leaderboard" });

                updateBulkRow(row.rowId, {
                    status: "save",
                    statusText: "Saving...",
                });

                const existing = bulkUpdateExisting ? findMatchingMember(workingMembers, row) : null;
                const payload = {
                    name: row.name.trim(),
                    role: row.role || existing?.role || "",
                    faculty: row.faculty || existing?.faculty || "",
                    phone: row.phone.trim() || existing?.phone || "",
                    linkedin: row.linkedin.trim() || existing?.linkedin || "",
                    photo: url,
                    positionOrder:
                        Number(row.positionOrder) ||
                        getDefaultOrderForRole(row.role) ||
                        Number(existing?.positionOrder) ||
                        0,
                };

                if (existing) {
                    await updateDoc(doc(db, "leaderboard", existing.id), payload);
                    workingMembers = workingMembers.map((m) =>
                        m.id === existing.id ? { ...m, ...payload } : m
                    );
                    updateBulkRow(row.rowId, {
                        status: "done",
                        statusText: "Updated ✓",
                    });
                } else {
                    const createdRef = await addDoc(collection(db, "leaderboard"), payload);
                    workingMembers = [...workingMembers, { id: createdRef.id, ...payload }];
                    updateBulkRow(row.rowId, {
                        status: "done",
                        statusText: "Added ✓",
                    });
                }

                successCount += 1;
            } catch (err) {
                console.error(`Bulk upload failed for ${row.originalName}:`, err);
                updateBulkRow(row.rowId, {
                    status: "error",
                    statusText: err?.message || "Upload failed",
                });
            }
        }

        await fetchMembers();
        setBulkProcessing(false);

        if (successCount === pendingRows.length) {
            toast.success(`Uploaded ${successCount} of ${pendingRows.length} members!`);
        } else {
            toast.warning(`Uploaded ${successCount} of ${pendingRows.length} members. Check errors below.`);
        }
    };

    // Filter and Sort
    const filteredMembers = members
        .filter(
            (m) =>
                (m.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                (m.role || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                (m.faculty || "").toLowerCase().includes(searchTerm.toLowerCase())
        )
        .sort((a, b) => (a.positionOrder ?? 999) - (b.positionOrder ?? 999));

    const LoadingSkeleton = () => (
        <div className="space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />
            ))}
        </div>
    );

    const pendingBulkCount = bulkRows.filter((r) => r.status !== "done").length;

    return (
        <div className="space-y-8 max-w-7xl mx-auto pb-20">
            {/* Header */}
            <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Leaderboard Management</h1>
                    <p className="text-gray-500 mt-1 font-medium">
                        Manage executive board members and positions — auto-extracts details from filenames & removes photo backgrounds.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <button
                        onClick={openBulkModal}
                        className="px-5 py-2.5 bg-white text-gray-900 border border-gray-200 font-bold rounded-xl hover:bg-gray-50 transition-all shadow-sm flex items-center gap-2 active:scale-95"
                    >
                        <Sparkles size={18} className="text-pink-600" /> Bulk Upload
                    </button>
                    <button
                        onClick={openCreateModal}
                        className="px-5 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 flex items-center gap-2 active:scale-95"
                    >
                        <Plus size={20} /> Add Member
                    </button>
                </div>
            </header>

            {/* Stats Overview */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[
                    { label: "Total Leaders", value: stats.total, icon: Users, color: "bg-blue-500", lightColor: "bg-blue-50 text-blue-600" },
                    { label: "Faculties Represented", value: stats.faculties, icon: GraduationCap, color: "bg-purple-500", lightColor: "bg-purple-50 text-purple-600" },
                    { label: "Position Types", value: stats.positions, icon: Trophy, color: "bg-amber-500", lightColor: "bg-amber-50 text-amber-600" },
                ].map((stat, idx) => (
                    <motion.div
                        key={idx}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.1 }}
                        className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-5 hover:shadow-md transition-shadow"
                    >
                        <div className={`p-4 rounded-xl ${stat.lightColor}`}>
                            <stat.icon size={28} />
                        </div>
                        <div>
                            <p className="text-sm text-gray-500 font-medium mb-1">{stat.label}</p>
                            <h3 className="text-3xl font-bold text-gray-900">{stat.value}</h3>
                        </div>
                    </motion.div>
                ))}
            </div>

            {/* Search */}
            <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input
                    type="text"
                    placeholder="Search by name, role, or faculty..."
                    className="w-full pl-10 pr-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all shadow-sm"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
            </div>

            {/* Content Area */}
            {loading ? (
                <LoadingSkeleton />
            ) : filteredMembers.length === 0 ? (
                <div className="text-center py-20 bg-gray-50 rounded-3xl border border-dashed border-gray-200">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400">
                        <Users size={32} />
                    </div>
                    <h3 className="text-lg font-bold text-gray-900">No members found</h3>
                    <p className="text-gray-500">Try adjusting your search or add a new member.</p>
                </div>
            ) : (
                <>
                    {/* Desktop Table View */}
                    <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-gray-50/50 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
                                    <th className="p-5 font-bold text-center w-16">#</th>
                                    <th className="p-5 font-bold">Profile</th>
                                    <th className="p-5 font-bold">Role & Faculty</th>
                                    <th className="p-5 font-bold">Contact</th>
                                    <th className="p-5 font-bold text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                <AnimatePresence mode="popLayout">
                                    {filteredMembers.map((member) => (
                                        <motion.tr
                                            key={member.id}
                                            layout
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            exit={{ opacity: 0 }}
                                            className="hover:bg-gray-50/80 transition-colors group"
                                        >
                                            <td className="p-5 text-center font-bold text-gray-400">{member.positionOrder}</td>
                                            <td className="p-5">
                                                <div className="flex items-center gap-4">
                                                    <img
                                                        src={member.photo || "https://via.placeholder.com/100"}
                                                        alt={member.name}
                                                        className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-sm bg-white"
                                                    />
                                                    <span className="font-bold text-gray-900">{member.name}</span>
                                                </div>
                                            </td>
                                            <td className="p-5">
                                                <div className="flex flex-col">
                                                    <span className="font-semibold text-gray-800">{member.role}</span>
                                                    <span className="text-xs text-gray-500">{member.faculty}</span>
                                                </div>
                                            </td>
                                            <td className="p-5">
                                                <div className="flex gap-3 text-gray-400">
                                                    {member.phone && (
                                                        <div className="group/tooltip relative">
                                                            <Phone size={18} className="hover:text-blue-600 transition-colors cursor-help" />
                                                            <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover/tooltip:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
                                                                {member.phone}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {member.linkedin && (
                                                        <a href={member.linkedin} target="_blank" rel="noopener noreferrer" className="hover:text-blue-600 transition-colors">
                                                            <Linkedin size={18} />
                                                        </a>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="p-5 text-right">
                                                <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <button onClick={() => handleEdit(member)} className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors">
                                                        <Edit2 size={16} />
                                                    </button>
                                                    <button onClick={() => handleDelete(member.id)} className="p-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors">
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </motion.tr>
                                    ))}
                                </AnimatePresence>
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile Card View */}
                    <div className="md:hidden grid grid-cols-1 gap-4">
                        <AnimatePresence mode="popLayout">
                            {filteredMembers.map((member) => (
                                <motion.div
                                    key={member.id}
                                    layout
                                    initial={{ opacity: 0, scale: 0.95 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex flex-col gap-4"
                                >
                                    <div className="flex items-start justify-between">
                                        <div className="flex items-center gap-3">
                                            <img
                                                src={member.photo || "https://via.placeholder.com/100"}
                                                alt={member.name}
                                                className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-sm bg-white"
                                            />
                                            <div>
                                                <h3 className="font-bold text-gray-900 text-lg leading-tight">{member.name}</h3>
                                                <span className="text-sm font-medium text-blue-600">{member.role}</span>
                                            </div>
                                        </div>
                                        <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center font-bold text-gray-500 text-xs">
                                            {member.positionOrder}
                                        </div>
                                    </div>

                                    <div className="space-y-2 text-sm text-gray-600">
                                        <div className="flex items-center gap-2 bg-gray-50 p-2 rounded-lg">
                                            <GraduationCap size={16} className="text-purple-500" />
                                            {member.faculty}
                                        </div>
                                        <div className="flex gap-4 px-2">
                                            {member.phone && (
                                                <span className="flex items-center gap-2"><Phone size={14} /> {member.phone}</span>
                                            )}
                                            {member.linkedin && (
                                                <a href={member.linkedin} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-blue-600 font-medium">
                                                    <Linkedin size={14} /> LinkedIn
                                                </a>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex gap-2 pt-2 border-t border-gray-100">
                                        <button onClick={() => handleEdit(member)} className="flex-1 py-2 bg-gray-100 text-gray-700 rounded-lg font-bold hover:bg-gray-200 text-sm">
                                            Edit
                                        </button>
                                        <button onClick={() => handleDelete(member.id)} className="flex-1 py-2 bg-red-50 text-red-600 rounded-lg font-bold hover:bg-red-100 text-sm">
                                            Delete
                                        </button>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                </>
            )}

            {/* Single Add / Edit Member Modal */}
            {mounted && createPortal(
                <AnimatePresence>
                    {isModalOpen && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-black/60 backdrop-blur-md z-[9999] flex items-center justify-center p-4"
                            onClick={() => { if (!saving) closeModal(); }}
                        >
                            <motion.div
                                initial={{ scale: 0.95, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.95, opacity: 0 }}
                                onClick={(e) => e.stopPropagation()}
                                className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]"
                            >
                                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                    <h3 className="text-xl font-bold text-gray-900">
                                        {editingId ? "Edit Member" : "Add Leaderboard Member"}
                                    </h3>
                                    <button
                                        onClick={closeModal}
                                        disabled={saving}
                                        className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-50"
                                    >
                                        <X size={24} />
                                    </button>
                                </div>

                                <div className="p-6 overflow-y-auto">
                                    <form id="memberForm" onSubmit={handleSave} className="space-y-4">
                                        {/* Member Photo (First so filename auto-fills fields below) */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <label className="block text-sm font-bold text-gray-700">Member Photo</label>
                                                <span className="text-[11px] font-medium text-pink-600 flex items-center gap-1">
                                                    <Sparkles size={12} /> Auto-fills details from filename
                                                </span>
                                            </div>
                                            <input
                                                ref={photoInputRef}
                                                type="file"
                                                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                                                className="hidden"
                                                onChange={(e) => handlePhotoFileSelect(e.target.files?.[0] || null)}
                                            />
                                            <div
                                                onClick={() => { if (!removingBg && !saving) photoInputRef.current?.click(); }}
                                                onDragOver={(e) => {
                                                    e.preventDefault();
                                                    setIsDraggingPhoto(true);
                                                }}
                                                onDragLeave={(e) => {
                                                    e.preventDefault();
                                                    setIsDraggingPhoto(false);
                                                }}
                                                onDrop={(e) => {
                                                    e.preventDefault();
                                                    setIsDraggingPhoto(false);
                                                    handlePhotoFileSelect(e.dataTransfer.files?.[0] || null);
                                                }}
                                                className={`w-full p-4 border-2 border-dashed rounded-xl flex items-center gap-4 cursor-pointer transition-colors ${
                                                    isDraggingPhoto
                                                        ? "border-blue-500 bg-blue-50"
                                                        : "border-gray-200 hover:border-blue-400 hover:bg-gray-50"
                                                }`}
                                            >
                                                <div
                                                    className={`relative w-20 h-[86px] rounded-xl overflow-hidden border border-gray-200 flex items-center justify-center shrink-0 ${
                                                        bgMode === "transparent" ? "bg-pink-600" : "bg-white"
                                                    }`}
                                                >
                                                    {(photoPreviewUrl || form.photo) ? (
                                                        <img
                                                            src={photoPreviewUrl || form.photo}
                                                            alt="Member preview"
                                                            className="w-full h-full object-cover"
                                                        />
                                                    ) : (
                                                        <ImageIcon size={26} className="text-gray-400" />
                                                    )}
                                                    {removingBg && (
                                                        <div className="absolute inset-0 bg-black/65 text-white flex flex-col items-center justify-center gap-1 text-[10px] font-bold">
                                                            <Loader2 size={18} className="animate-spin" />
                                                            <span>{bgProgress}%</span>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
                                                        <Upload size={15} className="text-blue-600 shrink-0" />
                                                        <span className="truncate">
                                                            {selectedPhotoFile
                                                                ? selectedPhotoFile.name
                                                                : form.photo
                                                                    ? "Replace photo"
                                                                    : "Click or drag & drop to upload photo"}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-gray-500 mt-0.5">
                                                        {removingBg
                                                            ? `Removing background... ${bgProgress}%`
                                                            : "JPG, PNG, WebP (Max 10MB)"}
                                                    </p>
                                                    {bgError && (
                                                        <p className="text-xs text-amber-600 mt-1">{bgError}</p>
                                                    )}
                                                </div>
                                                {(photoPreviewUrl || form.photo) && !removingBg && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            clearSelectedPhotoFile();
                                                            setForm((f) => ({ ...f, photo: "" }));
                                                        }}
                                                        className="px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors shrink-0"
                                                    >
                                                        Remove
                                                    </button>
                                                )}
                                            </div>

                                            {/* Background Mode Selector */}
                                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                                <span className="text-xs font-semibold text-gray-500">Background:</span>
                                                {BG_MODE_OPTIONS.map((opt) => (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        disabled={removingBg || saving}
                                                        onClick={() => handleBgModeChange(opt.value)}
                                                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                                                            bgMode === opt.value
                                                                ? "bg-gray-900 text-white border-gray-900"
                                                                : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
                                                        } disabled:opacity-50`}
                                                    >
                                                        {opt.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-sm font-bold text-gray-700 mb-1">Full Name</label>
                                            <input
                                                value={form.name}
                                                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                                                required
                                                className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                                            <div className="sm:col-span-5">
                                                <label className="block text-sm font-bold text-gray-700 mb-1">Role</label>
                                                <select
                                                    className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                                                    value={form.role}
                                                    onChange={(e) => {
                                                        const nextRole = e.target.value;
                                                        const nextOrder = getDefaultOrderForRole(nextRole);
                                                        setForm((f) => ({
                                                            ...f,
                                                            role: nextRole,
                                                            positionOrder: nextOrder || f.positionOrder,
                                                        }));
                                                    }}
                                                >
                                                    <option value="">Select Role</option>
                                                    <optgroup label="Executive Board (1–9)">
                                                        {EXECUTIVE_ROLES.map((r) => (
                                                            <option key={r.role} value={r.role}>
                                                                {r.role}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                    <optgroup label="Board of Directors (10–17)">
                                                        {DIRECTOR_ROLES.map((r) => (
                                                            <option key={r.role} value={r.role}>
                                                                {r.role}
                                                            </option>
                                                        ))}
                                                    </optgroup>
                                                </select>
                                            </div>
                                            <div className="sm:col-span-2">
                                                <label className="block text-sm font-bold text-gray-700 mb-1">Order #</label>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={form.positionOrder}
                                                    onChange={(e) =>
                                                        setForm((f) => ({
                                                            ...f,
                                                            positionOrder: Number(e.target.value) || 0,
                                                        }))
                                                    }
                                                    className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                                                />
                                            </div>
                                            <div className="sm:col-span-5">
                                                <label className="block text-sm font-bold text-gray-700 mb-1">Faculty</label>
                                                <select
                                                    className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                                                    value={form.faculty}
                                                    onChange={(e) => setForm((f) => ({ ...f, faculty: e.target.value }))}
                                                >
                                                    <option value="">Select Faculty</option>
                                                    {LEADERBOARD_FACULTIES.map((fac) => (
                                                        <option key={fac.faculty} value={fac.faculty}>
                                                            {fac.faculty}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-sm font-bold text-gray-700 mb-1">Phone</label>
                                                <input
                                                    value={form.phone}
                                                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                                                    className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-sm font-bold text-gray-700 mb-1">LinkedIn URL</label>
                                                <input
                                                    value={form.linkedin}
                                                    onChange={(e) => setForm((f) => ({ ...f, linkedin: e.target.value }))}
                                                    className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                                                />
                                            </div>
                                        </div>
                                    </form>
                                </div>

                                <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                                    <button
                                        onClick={closeModal}
                                        disabled={saving}
                                        className="px-5 py-2.5 text-gray-600 font-bold hover:bg-gray-200 rounded-xl transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        form="memberForm"
                                        disabled={saving || removingBg}
                                        className="px-6 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 text-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {(saving || removingBg) && <Loader2 size={16} className="animate-spin" />}
                                        {removingBg
                                            ? `Removing BG ${bgProgress}%...`
                                            : saving
                                                ? (selectedPhotoFile ? "Uploading..." : "Saving...")
                                                : (editingId ? "Save Changes" : "Add Member")}
                                    </button>
                                </div>
                            </motion.div>
                        </motion.div>
                    )}
                </AnimatePresence>,
                document.body
            )}

            {/* Bulk Upload Modal */}
            {mounted && createPortal(
                <AnimatePresence>
                    {isBulkModalOpen && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-black/60 backdrop-blur-md z-[9999] flex items-center justify-center p-4"
                            onClick={closeBulkModal}
                        >
                            <motion.div
                                initial={{ scale: 0.95, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.95, opacity: 0 }}
                                onClick={(e) => e.stopPropagation()}
                                className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[92vh]"
                            >
                                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                                    <div>
                                        <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                            <Sparkles size={20} className="text-pink-600" />
                                            Bulk Upload Leaderboard Photos
                                        </h3>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            Drop multiple member photos — details are auto-extracted from filenames and backgrounds are removed before uploading to Cloudflare R2.
                                        </p>
                                    </div>
                                    <button
                                        onClick={closeBulkModal}
                                        disabled={bulkProcessing}
                                        className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-50"
                                    >
                                        <X size={24} />
                                    </button>
                                </div>

                                <div className="p-6 overflow-y-auto space-y-5">
                                    {/* Dropzone */}
                                    <input
                                        ref={bulkInputRef}
                                        type="file"
                                        multiple
                                        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                                        className="hidden"
                                        onChange={(e) => handleBulkFilesAdd(e.target.files)}
                                    />
                                    <div
                                        onClick={() => { if (!bulkProcessing) bulkInputRef.current?.click(); }}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            setIsDraggingBulk(true);
                                        }}
                                        onDragLeave={(e) => {
                                            e.preventDefault();
                                            setIsDraggingBulk(false);
                                        }}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            setIsDraggingBulk(false);
                                            if (!bulkProcessing) handleBulkFilesAdd(e.dataTransfer.files);
                                        }}
                                        className={`w-full p-8 border-2 border-dashed rounded-2xl text-center cursor-pointer transition-colors ${
                                            isDraggingBulk
                                                ? "border-pink-500 bg-pink-50"
                                                : "border-gray-200 hover:border-pink-400 hover:bg-gray-50"
                                        }`}
                                    >
                                        <Upload size={28} className="mx-auto text-pink-600 mb-2" />
                                        <p className="font-bold text-gray-900 text-sm">
                                            Click or drag &amp; drop multiple board photos here
                                        </p>
                                        <p className="text-xs text-gray-500 mt-1">
                                            Example: <code>Rtr. Name _ Role _ Faculty of Computing _ 0771234567.jpg</code>
                                        </p>
                                    </div>

                                    {/* Options Row */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs font-bold text-gray-600 mr-1">Background Mode:</span>
                                            {BG_MODE_OPTIONS.map((opt) => (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    disabled={bulkProcessing}
                                                    onClick={() => setBulkBgMode(opt.value)}
                                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                                                        bulkBgMode === opt.value
                                                            ? "bg-gray-900 text-white border-gray-900"
                                                            : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
                                                    } disabled:opacity-50`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                        <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={bulkUpdateExisting}
                                                disabled={bulkProcessing}
                                                onChange={(e) => setBulkUpdateExisting(e.target.checked)}
                                                className="rounded border-gray-300 text-pink-600 focus:ring-pink-500"
                                            />
                                            Update existing member if Role &amp; Order match (or same Name)
                                        </label>
                                    </div>

                                    {/* Review Rows */}
                                    {bulkRows.length > 0 && (
                                        <div className="space-y-3">
                                            {bulkRows.map((row) => (
                                                <div
                                                    key={row.rowId}
                                                    className="p-4 rounded-xl border border-gray-200 bg-white flex flex-col lg:flex-row gap-4 items-start lg:items-center"
                                                >
                                                    {/* Thumbnail */}
                                                    <div
                                                        className={`relative w-16 h-[68px] rounded-xl overflow-hidden border border-gray-200 shrink-0 ${
                                                            bulkBgMode === "transparent" ? "bg-pink-600" : "bg-white"
                                                        }`}
                                                    >
                                                        <img
                                                            src={row.previewUrl}
                                                            alt={row.name || row.originalName}
                                                            className="w-full h-full object-cover"
                                                        />
                                                        {row.status === "bg" && (
                                                            <div className="absolute inset-0 bg-black/65 text-white flex flex-col items-center justify-center text-[10px] font-bold">
                                                                <Loader2 size={14} className="animate-spin mb-0.5" />
                                                                {row.progress}%
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Fields */}
                                                    <div className="flex-1 w-full space-y-2">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <p className="text-[11px] text-gray-400 truncate" title={row.originalName}>
                                                                File: {row.originalName}
                                                            </p>
                                                            {row.status !== "pending" && (
                                                                <span
                                                                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 shrink-0 ${
                                                                        row.status === "done"
                                                                            ? "bg-green-50 text-green-700"
                                                                            : row.status === "error"
                                                                                ? "bg-red-50 text-red-700"
                                                                                : "bg-blue-50 text-blue-700"
                                                                    }`}
                                                                >
                                                                    {row.status === "done" && <CheckCircle2 size={12} />}
                                                                    {row.status === "error" && <AlertCircle size={12} />}
                                                                    {["bg", "upload", "save"].includes(row.status) && (
                                                                        <Loader2 size={12} className="animate-spin" />
                                                                    )}
                                                                    {row.statusText}
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                                            <input
                                                                type="text"
                                                                placeholder="Full Name *"
                                                                disabled={bulkProcessing || row.status === "done"}
                                                                value={row.name}
                                                                onChange={(e) => updateBulkRow(row.rowId, { name: e.target.value })}
                                                                className="sm:col-span-3 px-2.5 py-2 text-xs border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50"
                                                            />
                                                            <select
                                                                disabled={bulkProcessing || row.status === "done"}
                                                                value={row.role}
                                                                onChange={(e) => {
                                                                    const nextRole = e.target.value;
                                                                    updateBulkRow(row.rowId, {
                                                                        role: nextRole,
                                                                        positionOrder:
                                                                            getDefaultOrderForRole(nextRole) || row.positionOrder,
                                                                    });
                                                                }}
                                                                className="sm:col-span-3 px-2.5 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50"
                                                            >
                                                                <option value="">Select Role</option>
                                                                <optgroup label="Executive Board (1–9)">
                                                                    {EXECUTIVE_ROLES.map((r) => (
                                                                        <option key={r.role} value={r.role}>
                                                                            {r.role}
                                                                        </option>
                                                                    ))}
                                                                </optgroup>
                                                                <optgroup label="Board of Directors (10–17)">
                                                                    {DIRECTOR_ROLES.map((r) => (
                                                                        <option key={r.role} value={r.role}>
                                                                            {r.role}
                                                                        </option>
                                                                    ))}
                                                                </optgroup>
                                                            </select>
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                placeholder="#"
                                                                disabled={bulkProcessing || row.status === "done"}
                                                                value={row.positionOrder}
                                                                onChange={(e) =>
                                                                    updateBulkRow(row.rowId, {
                                                                        positionOrder: Number(e.target.value) || 0,
                                                                    })
                                                                }
                                                                className="sm:col-span-1 px-2 py-2 text-xs border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50"
                                                            />
                                                            <select
                                                                disabled={bulkProcessing || row.status === "done"}
                                                                value={row.faculty}
                                                                onChange={(e) => updateBulkRow(row.rowId, { faculty: e.target.value })}
                                                                className="sm:col-span-3 px-2.5 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50"
                                                            >
                                                                <option value="">Select Faculty</option>
                                                                {LEADERBOARD_FACULTIES.map((fac) => (
                                                                    <option key={fac.faculty} value={fac.faculty}>
                                                                        {fac.faculty}
                                                                    </option>
                                                                ))}
                                                            </select>
                                                            <input
                                                                type="text"
                                                                placeholder="Phone"
                                                                disabled={bulkProcessing || row.status === "done"}
                                                                value={row.phone}
                                                                onChange={(e) => updateBulkRow(row.rowId, { phone: e.target.value })}
                                                                className="sm:col-span-2 px-2.5 py-2 text-xs border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50"
                                                            />
                                                        </div>
                                                    </div>

                                                    {/* Remove Button */}
                                                    <button
                                                        type="button"
                                                        disabled={bulkProcessing}
                                                        onClick={() => removeBulkRow(row.rowId)}
                                                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-30 shrink-0"
                                                        title="Remove row"
                                                    >
                                                        <X size={16} />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="p-6 border-t border-gray-100 bg-gray-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <p className="text-xs text-gray-500">
                                        {bulkRows.length} photo(s) queued ({pendingBulkCount} pending). First background removal downloads the AI model (~40 MB) once and caches it in your browser.
                                    </p>
                                    <div className="flex justify-end gap-3">
                                        <button
                                            onClick={closeBulkModal}
                                            disabled={bulkProcessing}
                                            className="px-5 py-2.5 text-gray-600 font-bold hover:bg-gray-200 rounded-xl transition-colors text-sm disabled:opacity-50"
                                        >
                                            Close
                                        </button>
                                        <button
                                            onClick={handleBulkUploadAll}
                                            disabled={bulkProcessing || pendingBulkCount === 0}
                                            className="px-6 py-2.5 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all shadow-lg shadow-gray-900/10 text-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {bulkProcessing && <Loader2 size={16} className="animate-spin" />}
                                            {bulkProcessing
                                                ? "Processing & Uploading..."
                                                : `Remove Backgrounds & Upload All (${pendingBulkCount})`}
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
