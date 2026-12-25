"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
    ArrowLeft,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    Minus,
    Plus,
    Maximize2,
    Minimize2,
    LayoutGrid,
    Volume2,
    VolumeX,
    Play,
    Pause,
    BookOpen,
    FileText,
    Download,
    Share2,
    Keyboard,
    Sun,
    Moon,
    Coffee,
    MoreHorizontal,
    X,
    Hand,
    Check,
    Loader2,
} from "lucide-react";
import { toast } from "sonner";

/**
 * Synthesizes a soft, natural paper page-turn sound using the Web Audio API.
 */
function playPageFlipSound(audioCtxRef) {
    try {
        if (typeof window === "undefined") return;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
            ctx.resume();
        }

        const duration = 0.2 + Math.random() * 0.05;
        const sampleRate = ctx.sampleRate;
        const frameCount = Math.floor(sampleRate * duration);
        const buffer = ctx.createBuffer(1, frameCount, sampleRate);
        const data = buffer.getChannelData(0);

        let b0 = 0,
            b1 = 0,
            b2 = 0;
        for (let i = 0; i < frameCount; i++) {
            const t = i / frameCount;
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.95 * b2 + white * 0.048;
            const pink = (b0 + b1 + b2 + white * 0.18) * 0.65;
            const envelope = Math.sin(Math.PI * Math.pow(t, 0.72)) * (1 - 0.3 * t);
            data[i] = pink * envelope * 0.3;
        }

        const noiseSource = ctx.createBufferSource();
        noiseSource.buffer = buffer;

        const pitchShift = 0.92 + Math.random() * 0.16;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(880 * pitchShift, ctx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(
            2300 * pitchShift,
            ctx.currentTime + duration * 0.55
        );
        filter.frequency.exponentialRampToValueAtTime(640 * pitchShift, ctx.currentTime + duration);
        filter.Q.setValueAtTime(1.25, ctx.currentTime);

        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(0.01, ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 0.04);
        gainNode.gain.exponentialRampToValueAtTime(0.004, ctx.currentTime + duration);

        noiseSource.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(ctx.destination);

        noiseSource.start();
    } catch {
        // Ignore audio context autoplay restrictions
    }
}

const THEMES = {
    paper: {
        id: "paper",
        label: "Studio Paper",
        stageBg: "bg-[#f6f5f2]",
        stageGradient:
            "radial-gradient(ellipse 85% 75% at 50% 48%, #ffffff 0%, #f5f4f0 56%, #ebe8e1 100%)",
        headerBg: "bg-white/85 border-stone-200/80 text-stone-900",
        pillBg: "bg-white/90 border-stone-200/90 text-stone-900 shadow-[0_10px_30px_rgba(15,23,42,0.08)]",
        chipBg: "bg-stone-100/90 border-stone-200/80 text-stone-700",
        btnHover: "hover:bg-stone-900/[0.06] text-stone-600 hover:text-stone-950",
        subText: "text-stone-500",
        divider: "bg-stone-200/90",
        sideArrow:
            "bg-white/90 hover:bg-pink-600 text-stone-700 hover:text-white border-stone-200/90 shadow-[0_6px_20px_rgba(15,23,42,0.09)]",
        drawerBg: "bg-white/95 border-stone-200 text-stone-900",
        menuBg: "bg-white border-stone-200 text-stone-800 shadow-[0_16px_40px_rgba(15,23,42,0.12)]",
        trackBg: "bg-stone-200",
        thumbHover: "hover:bg-stone-100",
        kbdBg: "bg-stone-100 border-stone-200 text-pink-700",
        statusPill:
            "bg-white/95 border-stone-200 text-stone-800 shadow-[0_8px_24px_rgba(15,23,42,0.1)]",
        isLight: true,
    },
    linen: {
        id: "linen",
        label: "Warm Linen",
        stageBg: "bg-[#efeae0]",
        stageGradient:
            "radial-gradient(ellipse 85% 75% at 50% 48%, #faf6ee 0%, #eee7da 58%, #e3dac9 100%)",
        headerBg: "bg-[#faf7f0]/90 border-stone-300/70 text-stone-900",
        pillBg: "bg-[#faf7f0]/90 border-stone-300/75 text-stone-900 shadow-[0_10px_30px_rgba(68,51,28,0.1)]",
        chipBg: "bg-stone-900/[0.05] border-stone-300/70 text-stone-700",
        btnHover: "hover:bg-stone-900/[0.06] text-stone-600 hover:text-stone-950",
        subText: "text-stone-500",
        divider: "bg-stone-300/80",
        sideArrow:
            "bg-[#faf7f0]/90 hover:bg-pink-600 text-stone-700 hover:text-white border-stone-300/80 shadow-[0_6px_20px_rgba(68,51,28,0.12)]",
        drawerBg: "bg-[#faf7f0]/95 border-stone-300/80 text-stone-900",
        menuBg: "bg-[#fdfbf7] border-stone-300/80 text-stone-800 shadow-[0_16px_40px_rgba(68,51,28,0.14)]",
        trackBg: "bg-stone-300/80",
        thumbHover: "hover:bg-stone-900/[0.05]",
        kbdBg: "bg-stone-200/70 border-stone-300 text-pink-700",
        statusPill:
            "bg-[#faf7f0]/95 border-stone-300/80 text-stone-800 shadow-[0_8px_24px_rgba(68,51,28,0.12)]",
        isLight: true,
    },
    ink: {
        id: "ink",
        label: "Midnight Ink",
        stageBg: "bg-[#111215]",
        stageGradient:
            "radial-gradient(ellipse 85% 75% at 50% 48%, #1d2027 0%, #13151a 58%, #0c0d10 100%)",
        headerBg: "bg-[#16181e]/90 border-white/10 text-stone-100",
        pillBg: "bg-[#16181e]/90 border-white/10 text-stone-100 shadow-[0_12px_36px_rgba(0,0,0,0.45)]",
        chipBg: "bg-white/[0.07] border-white/10 text-stone-200",
        btnHover: "hover:bg-white/10 text-stone-300 hover:text-white",
        subText: "text-stone-400",
        divider: "bg-white/10",
        sideArrow:
            "bg-[#16181e]/85 hover:bg-pink-600 text-stone-200 hover:text-white border-white/[0.12] shadow-[0_8px_24px_rgba(0,0,0,0.45)]",
        drawerBg: "bg-[#14161c]/95 border-white/10 text-stone-100",
        menuBg: "bg-[#1b1e26] border-white/[0.12] text-stone-100 shadow-[0_18px_44px_rgba(0,0,0,0.55)]",
        trackBg: "bg-white/15",
        thumbHover: "hover:bg-white/[0.07]",
        kbdBg: "bg-white/[0.08] border-white/[0.12] text-pink-400",
        statusPill:
            "bg-[#1b1e26]/95 border-white/[0.12] text-stone-100 shadow-[0_10px_28px_rgba(0,0,0,0.5)]",
        isLight: false,
    },
};

const THEME_ORDER = ["paper", "linen", "ink"];

export default function FlipBookViewer({
    pages = [],
    aspectRatio = 0.7071,
    title = "Digital Magazine",
    date = "",
    pdfUrl = "",
    backHref = "/magazine",
    onBack = null,
}) {
    const containerRef = useRef(null);
    const stageRef = useRef(null);
    const bookMountRef = useRef(null);
    const flipInstanceRef = useRef(null);
    const pageImagesRef = useRef([]);
    const audioCtxRef = useRef(null);
    const currentPageRef = useRef(0);
    const soundEnabledRef = useRef(true);
    const scrubberTrackRef = useRef(null);
    const moreMenuRef = useRef(null);

    // Core viewer states
    const [currentPage, setCurrentPage] = useState(0);
    const [viewMode, setViewMode] = useState("auto"); // 'auto' | 'spread' | 'single'
    const [isMobileViewport, setIsMobileViewport] = useState(false);
    const [dims, setDims] = useState({ pageWidth: 420, pageHeight: 594 });

    // Zoom & Pan states
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDraggingPan, setIsDraggingPan] = useState(false);
    const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

    // UI / Feature states
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [isAutoPlaying, setIsAutoPlaying] = useState(false);
    const [showThumbnails, setShowThumbnails] = useState(false);
    const [showShortcuts, setShowShortcuts] = useState(false);
    const [downloadingPdf, setDownloadingPdf] = useState(false);
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [themeKey, setThemeKey] = useState("paper");
    const [showCornerHint, setShowCornerHint] = useState(true);

    // Quick page jump input
    const [isEditingPage, setIsEditingPage] = useState(false);
    const [pageInputValue, setPageInputValue] = useState("");

    // Scrubber live hover thumbnail preview
    const [hoverPreview, setHoverPreview] = useState(null); // { pageIdx, percent }

    const theme = THEMES[themeKey] || THEMES.paper;
    const totalPages = pages.length;
    const safeRatio = aspectRatio > 0.3 && aspectRatio < 2.2 ? aspectRatio : 0.7071;

    useEffect(() => {
        currentPageRef.current = currentPage;
    }, [currentPage]);

    useEffect(() => {
        soundEnabledRef.current = soundEnabled;
    }, [soundEnabled]);

    // Auto-dismiss first-visit corner hint after 4.5s
    useEffect(() => {
        const timer = setTimeout(() => {
            setShowCornerHint(false);
        }, 4500);
        return () => clearTimeout(timer);
    }, []);

    // Close More dropdown on outside click
    useEffect(() => {
        if (!showMoreMenu) return;
        const handleClickOutside = (e) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
                setShowMoreMenu(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [showMoreMenu]);

    // Hydrate only the visible spread + nearby buffer pages on demand
    const hydratePageWindow = useCallback(
        (centerIdx) => {
            const imgs = pageImagesRef.current;
            if (!pages.length || !imgs.length) return;
            const start = Math.max(0, centerIdx - 2);
            const end = Math.min(pages.length - 1, centerIdx + 4);
            for (let i = start; i <= end; i++) {
                const img = imgs[i];
                if (img && !img.hasAttribute("src")) {
                    img.loading = "eager";
                    img.src = pages[i];
                }
            }
        },
        [pages]
    );

    useEffect(() => {
        hydratePageWindow(currentPage);
    }, [currentPage, hydratePageWindow]);

    // Determine 2-page spread vs 1-page view
    const isSpreadMode = useMemo(() => {
        if (totalPages <= 1) return false;
        if (viewMode === "single") return false;
        if (viewMode === "spread") return true;
        return !isMobileViewport;
    }, [viewMode, isMobileViewport, totalPages]);

    const isFrontCoverClosed = isSpreadMode && totalPages > 1 && currentPage === 0;
    const isBackCoverClosed =
        isSpreadMode && totalPages > 1 && totalPages % 2 === 0 && currentPage === totalPages - 1;
    const isBookOpenSpread = isSpreadMode && !isFrontCoverClosed && !isBackCoverClosed;

    // Maximize book dimensions inside the full-viewport stage
    const updateStageDimensions = useCallback(() => {
        if (!stageRef.current) return;
        const rect = stageRef.current.getBoundingClientRect();
        const isSmall = rect.width < 768;
        const horizontalPadding = isSmall ? 24 : 108;
        const verticalPadding = isSmall ? 84 : 96;

        const availW = Math.max(240, rect.width - horizontalPadding);
        const availH = Math.max(260, rect.height - verticalPadding);

        const mobile = rect.width < 820;
        setIsMobileViewport(mobile);

        const effectiveSpread =
            totalPages > 1 && (viewMode === "spread" || (viewMode === "auto" && !mobile));

        let pageH = availH;
        let pageW = Math.floor(pageH * safeRatio);

        const maxBookW = effectiveSpread ? pageW * 2 : pageW;
        if (maxBookW > availW) {
            pageW = Math.floor(effectiveSpread ? availW / 2 : availW);
            pageH = Math.floor(pageW / safeRatio);
        }

        pageW = Math.max(190, pageW);
        pageH = Math.max(250, pageH);

        setDims((prev) => {
            if (Math.abs(prev.pageWidth - pageW) < 4 && Math.abs(prev.pageHeight - pageH) < 4) {
                return prev;
            }
            return { pageWidth: pageW, pageHeight: pageH };
        });
    }, [safeRatio, totalPages, viewMode]);

    useEffect(() => {
        updateStageDimensions();
        if (!stageRef.current) return;

        let timeoutId = null;
        const observer = new ResizeObserver(() => {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(updateStageDimensions, 90);
        });
        observer.observe(stageRef.current);

        return () => {
            clearTimeout(timeoutId);
            observer.disconnect();
        };
    }, [updateStageDimensions]);

    // Initialize / Rebuild StPageFlip instance safely outside React's virtual DOM
    useEffect(() => {
        if (!bookMountRef.current || pages.length === 0) return;

        let isCancelled = false;
        let instance = null;

        async function initFlipBook() {
            const { PageFlip } = await import("page-flip");
            if (isCancelled || !bookMountRef.current) return;

            if (flipInstanceRef.current) {
                try {
                    flipInstanceRef.current.destroy();
                } catch {
                    // Ignore cleanup error
                }
                flipInstanceRef.current = null;
            }

            const host = bookMountRef.current;
            host.innerHTML = "";

            const bookEl = document.createElement("div");
            bookEl.className = "flipbook-instance select-none";
            host.appendChild(bookEl);

            const startPageIndex = Math.min(currentPageRef.current, pages.length - 1);
            const initialWindowStart = Math.max(0, startPageIndex - 2);
            const initialWindowEnd = Math.min(pages.length - 1, startPageIndex + 4);
            const createdImages = new Array(pages.length);

            const pageElements = pages.map((pageSrc, idx) => {
                const isFrontCover = idx === 0;
                const isBackCover = idx === pages.length - 1 && pages.length > 1;
                const isHardCover = isSpreadMode && (isFrontCover || isBackCover);
                const shouldLoadNow = idx >= initialWindowStart && idx <= initialWindowEnd;

                const itemEl = document.createElement("div");
                itemEl.className = "stf__item overflow-hidden bg-white";
                itemEl.dataset.density = isHardCover ? "hard" : "soft";

                const inner = document.createElement("div");
                inner.className = "relative w-full h-full bg-white select-none overflow-hidden";

                // Clean edge-to-edge magazine page artwork (hydrated on demand around current spread)
                const img = document.createElement("img");
                img.alt = `${title} - Page ${idx + 1}`;
                img.draggable = false;
                img.decoding = "async";
                img.loading = shouldLoadNow ? "eager" : "lazy";
                img.dataset.src = pageSrc;
                if (shouldLoadNow) {
                    img.src = pageSrc;
                }
                img.className =
                    "w-full h-full object-contain bg-white pointer-events-none select-none";
                createdImages[idx] = img;
                inner.appendChild(img);

                // Soft printed spine curvature & gutter shading
                const spineOverlay = document.createElement("div");
                spineOverlay.className = "flipbook-spine-overlay absolute inset-0 pointer-events-none";
                inner.appendChild(spineOverlay);

                // Subtle satin sheen on hard covers
                if (isHardCover) {
                    const coverSheen = document.createElement("div");
                    coverSheen.className =
                        "flipbook-cover-sheen absolute inset-0 pointer-events-none";
                    inner.appendChild(coverSheen);
                }

                itemEl.appendChild(inner);
                bookEl.appendChild(itemEl);
                return itemEl;
            });

            pageImagesRef.current = createdImages;

            instance = new PageFlip(bookEl, {
                width: dims.pageWidth,
                height: dims.pageHeight,
                size: "fixed",
                minWidth: 190,
                maxWidth: 1800,
                minHeight: 250,
                maxHeight: 2200,
                maxShadowOpacity: 0.45,
                showCover: isSpreadMode,
                mobileScrollSupport: false,
                usePortrait: !isSpreadMode,
                flippingTime: 680,
                startPage: startPageIndex,
                drawShadow: true,
                autoSize: true,
                showPageCorners: true,
                swipeDistance: 26,
                clickEventForward: true,
                useMouseEvents: true,
            });

            instance.loadFromHTML(pageElements);

            instance.on("flip", (e) => {
                const newPage = typeof e.data === "number" ? e.data : 0;
                hydratePageWindow(newPage);
                setCurrentPage(newPage);
                setShowCornerHint(false);
                if (soundEnabledRef.current) {
                    playPageFlipSound(audioCtxRef);
                }
            });

            flipInstanceRef.current = instance;
        }

        initFlipBook();

        return () => {
            isCancelled = true;
            pageImagesRef.current = [];
            if (instance) {
                try {
                    instance.destroy();
                } catch {
                    // Ignore cleanup error
                }
            }
        };
    }, [pages, dims.pageWidth, dims.pageHeight, isSpreadMode, title, hydratePageWindow]);

    // Navigation helpers
    const flipPrev = useCallback(() => {
        if (!flipInstanceRef.current) return;
        hydratePageWindow(Math.max(0, currentPageRef.current - 2));
        setShowCornerHint(false);
        flipInstanceRef.current.flipPrev();
    }, [hydratePageWindow]);

    const flipNext = useCallback(() => {
        if (!flipInstanceRef.current) return;
        hydratePageWindow(Math.min(totalPages - 1, currentPageRef.current + 2));
        setShowCornerHint(false);
        flipInstanceRef.current.flipNext();
    }, [hydratePageWindow, totalPages]);

    const goToPage = useCallback(
        (pageIdx) => {
            if (!flipInstanceRef.current) return;
            const clamped = Math.max(0, Math.min(totalPages - 1, pageIdx));
            hydratePageWindow(clamped);
            setShowCornerHint(false);
            try {
                flipInstanceRef.current.flip(clamped);
            } catch {
                flipInstanceRef.current.turnToPage(clamped);
                setCurrentPage(clamped);
            }
        },
        [totalPages, hydratePageWindow]
    );

    // Auto-flip slideshow
    useEffect(() => {
        if (!isAutoPlaying || totalPages <= 1) return;
        const interval = setInterval(() => {
            if (!flipInstanceRef.current) return;
            const curr = currentPageRef.current;
            if (curr >= totalPages - 1) {
                flipInstanceRef.current.turnToPage(0);
                setCurrentPage(0);
                setIsAutoPlaying(false);
            } else {
                flipInstanceRef.current.flipNext();
            }
        }, 3800);

        return () => clearInterval(interval);
    }, [isAutoPlaying, totalPages]);

    // Zoom & Pan controls
    const handleZoomIn = useCallback(() => {
        setZoom((z) => Math.min(2.75, Number((z + 0.25).toFixed(2))));
    }, []);

    const handleZoomOut = useCallback(() => {
        setZoom((z) => {
            const next = Math.max(1, Number((z - 0.25).toFixed(2)));
            if (next === 1) setPan({ x: 0, y: 0 });
            return next;
        });
    }, []);

    const handleZoomReset = useCallback(() => {
        setZoom(1);
        setPan({ x: 0, y: 0 });
    }, []);

    const handleWheelStage = useCallback((e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        if (e.deltaY < 0) {
            setZoom((z) => Math.min(2.75, Number((z + 0.15).toFixed(2))));
        } else {
            setZoom((z) => {
                const next = Math.max(1, Number((z - 0.15).toFixed(2)));
                if (next === 1) setPan({ x: 0, y: 0 });
                return next;
            });
        }
    }, []);

    const handleDoubleClickStage = useCallback(
        (e) => {
            if (e.target.closest("button, a, input")) return;
            e.preventDefault();
            if (zoom > 1) {
                handleZoomReset();
            } else {
                setZoom(1.75);
            }
        },
        [zoom, handleZoomReset]
    );

    const handlePointerDownStage = useCallback(
        (e) => {
            if (zoom <= 1 || e.target.closest("button, a, input")) return;
            setIsDraggingPan(true);
            dragStartRef.current = {
                x: e.clientX,
                y: e.clientY,
                panX: pan.x,
                panY: pan.y,
            };
        },
        [zoom, pan]
    );

    const handlePointerMoveStage = useCallback(
        (e) => {
            if (!isDraggingPan || zoom <= 1) return;
            const dx = e.clientX - dragStartRef.current.x;
            const dy = e.clientY - dragStartRef.current.y;
            const maxOffset = 380 * (zoom - 1);
            setPan({
                x: Math.max(-maxOffset, Math.min(maxOffset, dragStartRef.current.panX + dx)),
                y: Math.max(-maxOffset, Math.min(maxOffset, dragStartRef.current.panY + dy)),
            });
        },
        [isDraggingPan, zoom]
    );

    const handlePointerUpStage = useCallback(() => {
        setIsDraggingPan(false);
    }, []);

    // Fullscreen toggle
    const toggleFullscreen = useCallback(async () => {
        if (!containerRef.current) return;
        try {
            if (!document.fullscreenElement) {
                await containerRef.current.requestFullscreen();
                setIsFullscreen(true);
            } else {
                await document.exitFullscreen();
                setIsFullscreen(false);
            }
        } catch {
            setIsFullscreen((prev) => !prev);
        }
    }, []);

    useEffect(() => {
        const onFsChange = () => {
            setIsFullscreen(Boolean(document.fullscreenElement));
        };
        document.addEventListener("fullscreenchange", onFsChange);
        return () => document.removeEventListener("fullscreenchange", onFsChange);
    }, []);

    const cycleTheme = useCallback(() => {
        setThemeKey((prev) => THEME_ORDER[(THEME_ORDER.indexOf(prev) + 1) % THEME_ORDER.length]);
    }, []);

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (["INPUT", "TEXTAREA"].includes(e.target?.tagName)) return;
            if (e.key === "ArrowRight") {
                e.preventDefault();
                flipNext();
            } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                flipPrev();
            } else if (e.key === "Home") {
                e.preventDefault();
                goToPage(0);
            } else if (e.key === "End") {
                e.preventDefault();
                goToPage(totalPages - 1);
            } else if (e.key === "+" || e.key === "=") {
                e.preventDefault();
                handleZoomIn();
            } else if (e.key === "-") {
                e.preventDefault();
                handleZoomOut();
            } else if (e.key === "0") {
                e.preventDefault();
                handleZoomReset();
            } else if (e.key.toLowerCase() === "f") {
                e.preventDefault();
                toggleFullscreen();
            } else if (e.key.toLowerCase() === "g") {
                e.preventDefault();
                setShowThumbnails((prev) => !prev);
            } else if (e.key.toLowerCase() === "m") {
                e.preventDefault();
                setSoundEnabled((prev) => !prev);
            } else if (e.key.toLowerCase() === "t") {
                e.preventDefault();
                cycleTheme();
            } else if (e.key === " ") {
                e.preventDefault();
                setIsAutoPlaying((prev) => !prev);
            } else if (e.key === "?") {
                e.preventDefault();
                setShowShortcuts((prev) => !prev);
            } else if (e.key === "Escape") {
                setShowThumbnails(false);
                setShowShortcuts(false);
                setShowMoreMenu(false);
                setIsEditingPage(false);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [
        flipNext,
        flipPrev,
        goToPage,
        totalPages,
        handleZoomIn,
        handleZoomOut,
        handleZoomReset,
        toggleFullscreen,
        cycleTheme,
    ]);

    // Human-readable current page label
    const pageLabel = useMemo(() => {
        if (totalPages === 0) return "0 / 0";
        if (!isSpreadMode) return `${currentPage + 1} / ${totalPages}`;
        if (isFrontCoverClosed) return `Cover · 1 / ${totalPages}`;
        if (isBackCoverClosed) return `Back · ${totalPages} / ${totalPages}`;
        const rightPage = Math.min(totalPages, currentPage + 2);
        if (currentPage + 1 === rightPage) return `${currentPage + 1} / ${totalPages}`;
        return `${currentPage + 1}–${rightPage} / ${totalPages}`;
    }, [currentPage, totalPages, isSpreadMode, isFrontCoverClosed, isBackCoverClosed]);

    const formattedDate = useMemo(() => {
        if (!date) return "";
        const parsed = new Date(date);
        if (Number.isNaN(parsed.getTime())) return "";
        return parsed.toLocaleDateString("en-US", { month: "short", year: "numeric" });
    }, [date]);

    // Reading progress percentage
    const progressPercent = useMemo(() => {
        if (totalPages <= 1) return 100;
        return Math.min(100, Math.max(0, (currentPage / (totalPages - 1)) * 100));
    }, [currentPage, totalPages]);

    // Dynamic physical page-stack thickness on left and right edges
    const { leftStackPx, rightStackPx } = useMemo(() => {
        if (!isSpreadMode || totalPages <= 2) return { leftStackPx: 0, rightStackPx: 0 };
        const maxThickness = Math.min(10, Math.max(4, Math.round(totalPages * 0.36)));
        const progress = currentPage / Math.max(1, totalPages - 1);
        return {
            leftStackPx: isFrontCoverClosed ? 0 : Math.max(2, Math.round(progress * maxThickness)),
            rightStackPx: isBackCoverClosed
                ? 0
                : Math.max(2, Math.round((1 - progress) * maxThickness)),
        };
    }, [isSpreadMode, totalPages, currentPage, isFrontCoverClosed, isBackCoverClosed]);

    // Smooth cover centering without corner-grab snapping
    const closedCoverOffsetPx = useMemo(() => {
        if (!isSpreadMode || totalPages <= 1) return 0;
        if (isFrontCoverClosed) return -Math.round(dims.pageWidth / 2);
        if (isBackCoverClosed) return Math.round(dims.pageWidth / 2);
        return 0;
    }, [isSpreadMode, totalPages, isFrontCoverClosed, isBackCoverClosed, dims.pageWidth]);

    const handleDownloadPdf = () => {
        if (!pdfUrl || downloadingPdf) return;
        const safeName =
            (title || "Rotaract-SUSL-Magazine")
                .trim()
                .replace(/[^a-zA-Z0-9\s_-]/g, "")
                .replace(/\s+/g, "-") || "Rotaract-SUSL-Magazine";
        const fileName = safeName.toLowerCase().endsWith(".pdf") ? safeName : `${safeName}.pdf`;

        const isManagedR2Pdf =
            pdfUrl.includes("/Magazines/PDFs/") && pdfUrl.toLowerCase().split("?")[0].endsWith(".pdf");

        setDownloadingPdf(true);
        try {
            if (isManagedR2Pdf) {
                // Stream directly from Cloudflare R2 via Content-Disposition: attachment
                const downloadUrl = `/api/magazine-download?url=${encodeURIComponent(
                    pdfUrl
                )}&name=${encodeURIComponent(fileName)}`;
                const link = document.createElement("a");
                link.href = downloadUrl;
                link.download = fileName;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                toast.success(`Downloading ${fileName}...`);
            } else {
                window.open(pdfUrl, "_blank", "noopener,noreferrer");
            }
        } catch (err) {
            console.error("Direct PDF download failed, opening in new tab:", err);
            window.open(pdfUrl, "_blank", "noopener,noreferrer");
        } finally {
            setTimeout(() => setDownloadingPdf(false), 1200);
        }
    };

    const handleShare = async () => {
        const shareUrl = typeof window !== "undefined" ? window.location.href : "";
        if (navigator.share) {
            try {
                await navigator.share({
                    title: `${title} | Rotaract Club of SUSL`,
                    text: `Read "${title}" from the Rotaract Club of SUSL.`,
                    url: shareUrl,
                });
                return;
            } catch {
                // Fallback to clipboard copy
            }
        }
        try {
            await navigator.clipboard.writeText(shareUrl);
            toast.success("Magazine link copied to clipboard!");
        } catch {
            toast.error("Could not copy link");
        }
    };

    const handlePageJumpSubmit = (e) => {
        e.preventDefault();
        const parsed = parseInt(pageInputValue, 10);
        if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= totalPages) {
            goToPage(parsed - 1);
        }
        setIsEditingPage(false);
    };

    const handleScrubberMouseMove = (e) => {
        if (!scrubberTrackRef.current || totalPages <= 1) return;
        const rect = scrubberTrackRef.current.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const pageIdx = Math.round(ratio * (totalPages - 1));
        setHoverPreview({ pageIdx, percent: ratio * 100 });
    };

    const bookVisualWidth = isSpreadMode ? dims.pageWidth * 2 : dims.pageWidth;
    const shadowWidth =
        isFrontCoverClosed || isBackCoverClosed ? dims.pageWidth * 0.92 : bookVisualWidth * 0.96;

    const ThemeIcon = themeKey === "linen" ? Coffee : themeKey === "ink" ? Moon : Sun;

    return (
        <div
            ref={containerRef}
            className={`relative h-[100dvh] w-full flex flex-col select-none overflow-hidden transition-colors duration-300 ${theme.stageBg}`}
        >
            {/* Clean Editorial Studio Vignette */}
            <div
                className="absolute inset-0 pointer-events-none transition-all duration-500"
                style={{ background: theme.stageGradient }}
            />

            {/* Unified Slim Top Bar */}
            <header
                className={`relative h-14 shrink-0 px-3 sm:px-5 border-b backdrop-blur-xl z-30 flex items-center justify-between gap-2 sm:gap-4 transition-colors duration-300 ${theme.headerBg}`}
            >
                {/* Left: Back + Issue Identity */}
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    {onBack ? (
                        <button
                            type="button"
                            onClick={onBack}
                            aria-label="Back to Magazine Library"
                            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-poppins font-medium transition-colors shrink-0 ${theme.btnHover}`}
                        >
                            <ArrowLeft size={16} />
                            <span className="hidden sm:inline">Library</span>
                        </button>
                    ) : (
                        <Link
                            href={backHref}
                            aria-label="Back to Magazine Library"
                            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs font-poppins font-medium transition-colors shrink-0 ${theme.btnHover}`}
                        >
                            <ArrowLeft size={16} />
                            <span className="hidden sm:inline">Library</span>
                        </Link>
                    )}

                    <div className={`w-px h-5 shrink-0 ${theme.divider}`} />

                    <div className="min-w-0">
                        <h1 className="font-playfair font-bold text-sm sm:text-base truncate leading-tight">
                            {title}
                        </h1>
                        {(formattedDate || totalPages > 0) && (
                            <p
                                className={`hidden sm:block font-poppins text-[11px] leading-tight truncate mt-0.5 ${theme.subText}`}
                            >
                                {formattedDate}
                                {formattedDate && totalPages > 0 ? " · " : ""}
                                {totalPages > 0 ? `${totalPages} pages` : ""}
                            </p>
                        )}
                    </div>
                </div>

                {/* Right: Minimal, Uncrowded Actions */}
                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    {/* Spread / Single Page Toggle */}
                    <button
                        type="button"
                        onClick={() => setViewMode(isSpreadMode ? "single" : "spread")}
                        title={isSpreadMode ? "Switch to single page" : "Switch to 2-page spread"}
                        className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-poppins font-medium transition-colors ${theme.btnHover}`}
                    >
                        {isSpreadMode ? <FileText size={15} /> : <BookOpen size={15} />}
                        <span>{isSpreadMode ? "Single" : "Spread"}</span>
                    </button>

                    {/* Pages Overview Drawer Toggle */}
                    <button
                        type="button"
                        onClick={() => setShowThumbnails((prev) => !prev)}
                        title="Pages overview (G)"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-poppins font-semibold transition-all ${
                            showThumbnails
                                ? "bg-pink-600 text-white shadow-sm"
                                : theme.btnHover
                        }`}
                    >
                        <LayoutGrid size={15} />
                        <span className="hidden sm:inline">Pages</span>
                    </button>

                    <div className={`hidden sm:block w-px h-5 mx-1 ${theme.divider}`} />

                    {/* Backdrop Theme Switcher */}
                    <button
                        type="button"
                        onClick={cycleTheme}
                        title={`Surface: ${theme.label} (T)`}
                        aria-label={`Switch backdrop theme (current: ${theme.label})`}
                        className={`p-2 rounded-xl transition-colors ${theme.btnHover}`}
                    >
                        <ThemeIcon size={16} />
                    </button>

                    {/* Download Original PDF */}
                    {pdfUrl && (
                        <button
                            type="button"
                            onClick={handleDownloadPdf}
                            disabled={downloadingPdf}
                            title="Download Magazine PDF"
                            aria-label="Download Magazine PDF"
                            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-pink-600 hover:bg-pink-700 disabled:opacity-65 text-white text-xs font-poppins font-semibold transition-colors shadow-sm shrink-0"
                        >
                            {downloadingPdf ? (
                                <Loader2 size={14} className="animate-spin" />
                            ) : (
                                <Download size={14} />
                            )}
                            <span className="hidden sm:inline">
                                {downloadingPdf ? "Downloading..." : "Download PDF"}
                            </span>
                            <span className="sm:hidden">PDF</span>
                        </button>
                    )}

                    {/* Share (Desktop) */}
                    <button
                        type="button"
                        onClick={handleShare}
                        title="Share issue"
                        aria-label="Share issue"
                        className={`hidden sm:inline-flex p-2 rounded-xl transition-colors ${theme.btnHover}`}
                    >
                        <Share2 size={16} />
                    </button>

                    {/* More Menu Popover */}
                    <div ref={moreMenuRef} className="relative">
                        <button
                            type="button"
                            onClick={() => setShowMoreMenu((prev) => !prev)}
                            title="More options"
                            aria-label="More reader options"
                            aria-expanded={showMoreMenu}
                            className={`p-2 rounded-xl transition-colors ${
                                showMoreMenu
                                    ? theme.isLight
                                        ? "bg-stone-900/[0.08] text-stone-950"
                                        : "bg-white/15 text-white"
                                    : theme.btnHover
                            }`}
                        >
                            <MoreHorizontal size={17} />
                        </button>

                        <AnimatePresence>
                            {showMoreMenu && (
                                <motion.div
                                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                                    transition={{ duration: 0.14 }}
                                    className={`absolute right-0 mt-2 w-56 rounded-2xl border p-1.5 z-50 font-poppins text-xs ${theme.menuBg}`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setViewMode(isSpreadMode ? "single" : "spread");
                                            setShowMoreMenu(false);
                                        }}
                                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${theme.btnHover}`}
                                    >
                                        <span className="flex items-center gap-2.5 font-medium">
                                            {isSpreadMode ? (
                                                <FileText size={14} />
                                            ) : (
                                                <BookOpen size={14} />
                                            )}
                                            {isSpreadMode ? "Single Page View" : "2-Page Spread View"}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAutoPlaying((p) => !p);
                                            setShowMoreMenu(false);
                                        }}
                                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${theme.btnHover}`}
                                    >
                                        <span className="flex items-center gap-2.5 font-medium">
                                            {isAutoPlaying ? (
                                                <Pause size={14} className="text-pink-600" />
                                            ) : (
                                                <Play size={14} />
                                            )}
                                            {isAutoPlaying ? "Pause Slideshow" : "Auto-Flip Slideshow"}
                                        </span>
                                        {isAutoPlaying && (
                                            <Check size={14} className="text-pink-600" />
                                        )}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setSoundEnabled((s) => !s)}
                                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${theme.btnHover}`}
                                    >
                                        <span className="flex items-center gap-2.5 font-medium">
                                            {soundEnabled ? (
                                                <Volume2 size={14} />
                                            ) : (
                                                <VolumeX size={14} />
                                            )}
                                            Paper Flip Sound
                                        </span>
                                        <span
                                            className={`text-[10px] font-semibold uppercase tracking-wide ${
                                                soundEnabled ? "text-pink-600" : theme.subText
                                            }`}
                                        >
                                            {soundEnabled ? "On" : "Off"}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowMoreMenu(false);
                                            handleShare();
                                        }}
                                        className={`sm:hidden w-full flex items-center gap-2.5 px-3 py-2 rounded-xl font-medium transition-colors ${theme.btnHover}`}
                                    >
                                        <Share2 size={14} />
                                        Share Issue
                                    </button>

                                    <div className={`h-px my-1 ${theme.divider}`} />

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowMoreMenu(false);
                                            setShowShortcuts(true);
                                        }}
                                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${theme.btnHover}`}
                                    >
                                        <span className="flex items-center gap-2.5 font-medium">
                                            <Keyboard size={14} />
                                            Keyboard Shortcuts
                                        </span>
                                        <span className={`text-[11px] font-mono ${theme.subText}`}>
                                            ?
                                        </span>
                                    </button>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>

                    {/* Fullscreen Toggle */}
                    <button
                        type="button"
                        onClick={toggleFullscreen}
                        title={isFullscreen ? "Exit fullscreen (F)" : "Fullscreen (F)"}
                        aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                        className={`p-2 rounded-xl transition-colors ${theme.btnHover}`}
                    >
                        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                    </button>
                </div>
            </header>

            {/* Maximized Reading Stage */}
            <main
                ref={stageRef}
                onWheel={handleWheelStage}
                onDoubleClick={handleDoubleClickStage}
                onPointerDown={handlePointerDownStage}
                onPointerMove={handlePointerMoveStage}
                onPointerUp={handlePointerUpStage}
                onPointerLeave={handlePointerUpStage}
                className={`relative flex-1 min-h-0 flex items-center justify-center overflow-hidden ${
                    zoom > 1 ? (isDraggingPan ? "cursor-grabbing" : "cursor-grab") : ""
                }`}
            >
                {/* Floating Left Navigation Arrow */}
                {zoom <= 1 && (
                    <button
                        type="button"
                        onClick={flipPrev}
                        disabled={currentPage <= 0}
                        aria-label="Previous Page"
                        className={`absolute left-3 sm:left-5 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full border backdrop-blur-md flex items-center justify-center transition-all duration-200 disabled:opacity-0 disabled:pointer-events-none hover:scale-105 active:scale-95 ${theme.sideArrow}`}
                    >
                        <ChevronLeft size={20} />
                    </button>
                )}

                {/* Floating Right Navigation Arrow */}
                {zoom <= 1 && (
                    <button
                        type="button"
                        onClick={flipNext}
                        disabled={currentPage >= totalPages - 1}
                        aria-label="Next Page"
                        className={`absolute right-3 sm:right-5 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full border backdrop-blur-md flex items-center justify-center transition-all duration-200 disabled:opacity-0 disabled:pointer-events-none hover:scale-105 active:scale-95 ${theme.sideArrow}`}
                    >
                        <ChevronRight size={20} />
                    </button>
                )}

                {/* Contextual Top-Center Status Pill (Zoom or Auto-Flip only) */}
                <AnimatePresence>
                    {(zoom > 1 || isAutoPlaying) && (
                        <motion.div
                            initial={{ opacity: 0, y: -10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            transition={{ duration: 0.18 }}
                            className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2"
                        >
                            {zoom > 1 && (
                                <div
                                    className={`flex items-center gap-2 border px-3.5 py-1.5 rounded-full text-xs font-poppins backdrop-blur-xl ${theme.statusPill}`}
                                >
                                    <Hand size={13} className="text-pink-600" />
                                    <span className="font-medium">
                                        {Math.round(zoom * 100)}% · Drag to pan
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleZoomReset}
                                        className="text-pink-600 hover:text-pink-700 font-semibold underline ml-0.5"
                                    >
                                        Reset
                                    </button>
                                </div>
                            )}

                            {isAutoPlaying && (
                                <div
                                    className={`flex items-center gap-2 border px-3.5 py-1.5 rounded-full text-xs font-poppins backdrop-blur-xl ${theme.statusPill}`}
                                >
                                    <span className="relative flex h-2 w-2">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-pink-400 opacity-75" />
                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-pink-600" />
                                    </span>
                                    <span className="font-medium">Auto-flipping</span>
                                    <button
                                        type="button"
                                        onClick={() => setIsAutoPlaying(false)}
                                        className="text-pink-600 hover:text-pink-700 font-semibold underline ml-0.5"
                                    >
                                        Pause
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Auto-Dismissing First-Visit Corner Hint */}
                <AnimatePresence>
                    {showCornerHint && currentPage === 0 && totalPages > 1 && zoom === 1 && (
                        <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 6 }}
                            transition={{ duration: 0.3 }}
                            className="absolute bottom-[74px] left-1/2 -translate-x-1/2 z-20 pointer-events-none"
                        >
                            <div
                                className={`border px-3.5 py-1.5 rounded-full text-xs font-poppins font-medium backdrop-blur-xl whitespace-nowrap ${theme.statusPill}`}
                            >
                                Drag a corner or use arrow keys to flip
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* 3D Magazine Wrapper (Zoom + Pan + Smooth Closed-Cover Centering) */}
                <div
                    className="relative flex items-center justify-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                        transform: `translate3d(${pan.x + closedCoverOffsetPx}px, ${pan.y}px, 0) scale(${zoom})`,
                        transformOrigin: "center center",
                    }}
                >
                    {/* Soft Studio Contact Shadow */}
                    <div
                        className="absolute -bottom-5 rounded-full pointer-events-none transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{
                            width: shadowWidth,
                            height: 22,
                            left: isFrontCoverClosed
                                ? dims.pageWidth + dims.pageWidth * 0.04
                                : isBackCoverClosed
                                ? dims.pageWidth * 0.04
                                : bookVisualWidth * 0.02,
                            background: theme.isLight
                                ? "radial-gradient(ellipse at center, rgba(15, 23, 42, 0.16) 0%, rgba(15, 23, 42, 0.05) 55%, rgba(15, 23, 42, 0) 80%)"
                                : "radial-gradient(ellipse at center, rgba(0, 0, 0, 0.65) 0%, rgba(0, 0, 0, 0.24) 55%, rgba(0, 0, 0, 0) 80%)",
                            filter: "blur(6px)",
                        }}
                    />

                    {/* Magazine Book Container */}
                    <div
                        className="relative rounded-[2px]"
                        style={{
                            width: bookVisualWidth,
                            height: dims.pageHeight,
                            filter: theme.isLight
                                ? "drop-shadow(0 16px 32px rgba(15, 23, 42, 0.12))"
                                : "drop-shadow(0 24px 44px rgba(0, 0, 0, 0.52))",
                        }}
                    >
                        {/* Physical Archival Left Page Stack */}
                        {isBookOpenSpread && leftStackPx > 0 && (
                            <div
                                className="flipbook-paper-stack-left absolute top-[2px] bottom-[2px] rounded-l-[2px] pointer-events-none transition-all duration-300"
                                style={{
                                    left: -leftStackPx,
                                    width: leftStackPx,
                                }}
                            />
                        )}

                        {/* Physical Archival Right Page Stack */}
                        {isBookOpenSpread && rightStackPx > 0 && (
                            <div
                                className="flipbook-paper-stack-right absolute top-[2px] bottom-[2px] rounded-r-[2px] pointer-events-none transition-all duration-300"
                                style={{
                                    right: -rightStackPx,
                                    width: rightStackPx,
                                }}
                            />
                        )}

                        {/* Soft Center Binding Gutter Shadow */}
                        {isBookOpenSpread && (
                            <div
                                className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-7 z-20 pointer-events-none"
                                style={{
                                    background:
                                        "linear-gradient(to right, rgba(0,0,0,0) 0%, rgba(15,23,42,0.09) 36%, rgba(15,23,42,0.2) 48%, rgba(255,255,255,0.14) 50%, rgba(15,23,42,0.2) 52%, rgba(15,23,42,0.09) 64%, rgba(0,0,0,0) 100%)",
                                }}
                            />
                        )}

                        {/* Imperative StPageFlip Mount Host (must remain empty of React children) */}
                        <div
                            ref={bookMountRef}
                            className={`w-full h-full ${zoom > 1 ? "pointer-events-none" : ""}`}
                        />
                    </div>
                </div>

                {/* Minimal Floating Bottom Control Pill */}
                <div className="absolute bottom-4 inset-x-3 sm:inset-x-6 z-20 flex justify-center pointer-events-none">
                    <div
                        className={`pointer-events-auto w-full max-w-2xl flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 rounded-2xl border backdrop-blur-xl transition-colors duration-300 ${theme.pillBg}`}
                    >
                        {/* Left: Compact Navigation & Clickable Page Counter */}
                        <div className="flex items-center gap-0.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => goToPage(0)}
                                disabled={currentPage <= 0}
                                title="Front Cover (Home)"
                                aria-label="First page"
                                className={`hidden sm:inline-flex p-1.5 rounded-xl transition-colors disabled:opacity-30 disabled:pointer-events-none ${theme.btnHover}`}
                            >
                                <ChevronsLeft size={15} />
                            </button>
                            <button
                                type="button"
                                onClick={flipPrev}
                                disabled={currentPage <= 0}
                                title="Previous Page (←)"
                                aria-label="Previous page"
                                className={`p-1.5 rounded-xl transition-colors disabled:opacity-30 disabled:pointer-events-none ${theme.btnHover}`}
                            >
                                <ChevronLeft size={16} />
                            </button>

                            {isEditingPage ? (
                                <form onSubmit={handlePageJumpSubmit} className="mx-1">
                                    <input
                                        type="number"
                                        min={1}
                                        max={totalPages}
                                        autoFocus
                                        value={pageInputValue}
                                        onChange={(e) => setPageInputValue(e.target.value)}
                                        onBlur={() => setIsEditingPage(false)}
                                        placeholder={`${currentPage + 1}`}
                                        className="w-16 px-2 py-1 text-center text-xs font-poppins font-semibold rounded-lg bg-pink-600/10 border border-pink-600 text-current outline-none"
                                    />
                                </form>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPageInputValue(String(currentPage + 1));
                                        setIsEditingPage(true);
                                    }}
                                    title="Click to jump to a page"
                                    className={`mx-0.5 px-2.5 py-1 rounded-xl border text-xs font-poppins font-semibold whitespace-nowrap transition-colors hover:border-pink-600/60 ${theme.chipBg}`}
                                >
                                    {pageLabel}
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={flipNext}
                                disabled={currentPage >= totalPages - 1}
                                title="Next Page (→)"
                                aria-label="Next page"
                                className={`p-1.5 rounded-xl transition-colors disabled:opacity-30 disabled:pointer-events-none ${theme.btnHover}`}
                            >
                                <ChevronRight size={16} />
                            </button>
                            <button
                                type="button"
                                onClick={() => goToPage(totalPages - 1)}
                                disabled={currentPage >= totalPages - 1}
                                title="Back Cover (End)"
                                aria-label="Last page"
                                className={`hidden sm:inline-flex p-1.5 rounded-xl transition-colors disabled:opacity-30 disabled:pointer-events-none ${theme.btnHover}`}
                            >
                                <ChevronsRight size={15} />
                            </button>
                        </div>

                        {/* Center: Scrubber Track with Live Hover Thumbnail Preview */}
                        <div
                            ref={scrubberTrackRef}
                            onMouseMove={handleScrubberMouseMove}
                            onMouseLeave={() => setHoverPreview(null)}
                            className="relative flex-1 hidden sm:flex items-center px-1.5 py-2"
                        >
                            <AnimatePresence>
                                {hoverPreview && pages[hoverPreview.pageIdx] && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 6, scale: 0.94 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: 4, scale: 0.94 }}
                                        transition={{ duration: 0.12 }}
                                        className="absolute bottom-full mb-3 -translate-x-1/2 pointer-events-none z-40"
                                        style={{
                                            left: `${Math.max(10, Math.min(90, hoverPreview.percent))}%`,
                                        }}
                                    >
                                        <div
                                            className={`border rounded-xl p-1.5 flex flex-col items-center ${theme.menuBg}`}
                                        >
                                            <div
                                                className="w-20 bg-white rounded-md overflow-hidden shadow-sm border border-black/5"
                                                style={{ aspectRatio: safeRatio }}
                                            >
                                                <img
                                                    src={pages[hoverPreview.pageIdx]}
                                                    alt={`Preview Page ${hoverPreview.pageIdx + 1}`}
                                                    className="w-full h-full object-cover"
                                                />
                                            </div>
                                            <span
                                                className={`mt-1 text-[10px] font-poppins font-semibold ${theme.subText}`}
                                            >
                                                {hoverPreview.pageIdx === 0
                                                    ? "Cover"
                                                    : hoverPreview.pageIdx === totalPages - 1 &&
                                                      totalPages > 1
                                                    ? "Back"
                                                    : `Page ${hoverPreview.pageIdx + 1}`}
                                            </span>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            <div
                                className={`relative w-full h-1 rounded-full overflow-hidden ${theme.trackBg}`}
                            >
                                <div
                                    className="absolute inset-y-0 left-0 bg-pink-600 rounded-full transition-all duration-200"
                                    style={{ width: `${progressPercent}%` }}
                                />
                            </div>

                            <input
                                type="range"
                                aria-label="Scrub through magazine pages"
                                min={0}
                                max={Math.max(0, totalPages - 1)}
                                value={currentPage}
                                onChange={(e) => goToPage(Number(e.target.value))}
                                className="flipbook-scrubber absolute inset-x-1.5 w-[calc(100%-0.75rem)] h-5 cursor-pointer"
                            />
                        </div>

                        {/* Right: Compact Zoom Controls */}
                        <div
                            className={`hidden sm:flex items-center rounded-xl p-0.5 border shrink-0 ${theme.chipBg}`}
                        >
                            <button
                                type="button"
                                onClick={handleZoomOut}
                                disabled={zoom <= 1}
                                title="Zoom out (-)"
                                aria-label="Zoom out"
                                className={`p-1 rounded-lg transition-colors disabled:opacity-30 ${theme.btnHover}`}
                            >
                                <Minus size={13} />
                            </button>
                            <button
                                type="button"
                                onClick={handleZoomReset}
                                title="Reset zoom (0)"
                                className="px-1.5 text-[11px] font-poppins font-semibold min-w-[40px] text-center hover:text-pink-600 transition-colors"
                            >
                                {Math.round(zoom * 100)}%
                            </button>
                            <button
                                type="button"
                                onClick={handleZoomIn}
                                disabled={zoom >= 2.75}
                                title="Zoom in (+)"
                                aria-label="Zoom in"
                                className={`p-1 rounded-lg transition-colors disabled:opacity-30 ${theme.btnHover}`}
                            >
                                <Plus size={13} />
                            </button>
                        </div>
                    </div>
                </div>
            </main>

            {/* Ultra-Thin Bottom Hairline Reading Progress */}
            <div className={`relative h-[2px] w-full shrink-0 ${theme.trackBg}`}>
                <div
                    className="h-full bg-pink-600 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                />
            </div>

            {/* Responsive Page Overview Drawer (Desktop Right Slide-Over / Mobile Bottom Sheet) */}
            <AnimatePresence>
                {showThumbnails && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            onClick={() => setShowThumbnails(false)}
                            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]"
                        />

                        <motion.aside
                            initial={isMobileViewport ? { y: "100%" } : { x: "100%" }}
                            animate={isMobileViewport ? { y: 0 } : { x: 0 }}
                            exit={isMobileViewport ? { y: "100%" } : { x: "100%" }}
                            transition={{ type: "spring", damping: 32, stiffness: 360 }}
                            aria-label="Page overview"
                            className={`fixed z-50 flex flex-col border backdrop-blur-2xl shadow-2xl ${
                                isMobileViewport
                                    ? "inset-x-0 bottom-0 max-h-[72vh] rounded-t-3xl border-b-0"
                                    : "inset-y-0 right-0 w-[340px] lg:w-[380px] border-y-0 border-r-0"
                            } ${theme.drawerBg}`}
                        >
                            <div
                                className={`flex items-center justify-between px-5 py-3.5 border-b shrink-0 ${
                                    theme.isLight ? "border-stone-200/80" : "border-white/10"
                                }`}
                            >
                                <div className="flex items-center gap-2 font-poppins text-sm font-semibold">
                                    <LayoutGrid size={15} className="text-pink-600" />
                                    <span>All Pages</span>
                                    <span
                                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                            theme.isLight
                                                ? "bg-pink-50 text-pink-600"
                                                : "bg-pink-600/20 text-pink-400"
                                        }`}
                                    >
                                        {totalPages}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowThumbnails(false)}
                                    aria-label="Close page overview"
                                    className={`p-1.5 rounded-xl transition-colors ${theme.btnHover}`}
                                >
                                    <X size={17} />
                                </button>
                            </div>

                            <div
                                className={`p-4 overflow-y-auto grid gap-4 ${
                                    isMobileViewport ? "grid-cols-3" : "grid-cols-2"
                                }`}
                            >
                                {pages.map((thumbSrc, idx) => {
                                    const isActive =
                                        idx === currentPage ||
                                        (isSpreadMode &&
                                            currentPage > 0 &&
                                            idx === currentPage + 1 &&
                                            !isBackCoverClosed);
                                    return (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => {
                                                goToPage(idx);
                                                setShowThumbnails(false);
                                            }}
                                            className={`group flex flex-col items-center rounded-2xl p-2 transition-all ${
                                                isActive
                                                    ? theme.isLight
                                                        ? "bg-pink-50/80"
                                                        : "bg-pink-600/15"
                                                    : theme.thumbHover
                                            }`}
                                        >
                                            <div
                                                className={`w-full bg-white rounded-lg overflow-hidden shadow-sm transition-all ${
                                                    isActive
                                                        ? "ring-2 ring-pink-600 shadow-md"
                                                        : "ring-1 ring-black/10 group-hover:ring-pink-600/40"
                                                }`}
                                                style={{ aspectRatio: safeRatio }}
                                            >
                                                <img
                                                    loading="lazy"
                                                    decoding="async"
                                                    src={thumbSrc}
                                                    alt={`Page ${idx + 1}`}
                                                    className="w-full h-full object-cover"
                                                />
                                            </div>
                                            <span
                                                className={`mt-2 text-[11px] font-poppins ${
                                                    isActive
                                                        ? "text-pink-600 font-semibold"
                                                        : `${theme.subText} font-medium`
                                                }`}
                                            >
                                                {idx === 0
                                                    ? "Cover"
                                                    : idx === totalPages - 1 && totalPages > 1
                                                    ? "Back"
                                                    : `Page ${idx + 1}`}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>

            {/* Theme-Aware Keyboard Shortcuts Modal */}
            <AnimatePresence>
                {showShortcuts && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4"
                        onClick={() => setShowShortcuts(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.96, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.96, opacity: 0 }}
                            transition={{ duration: 0.16 }}
                            className={`border rounded-3xl p-6 max-w-sm w-full space-y-4 ${theme.menuBg}`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div
                                className={`flex items-center justify-between border-b pb-3 ${
                                    theme.isLight ? "border-stone-200/80" : "border-white/10"
                                }`}
                            >
                                <div className="flex items-center gap-2">
                                    <Keyboard size={17} className="text-pink-600" />
                                    <h3 className="font-playfair font-bold text-lg">
                                        Keyboard Shortcuts
                                    </h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowShortcuts(false)}
                                    aria-label="Close shortcuts"
                                    className={`p-1 rounded-xl transition-colors ${theme.btnHover}`}
                                >
                                    <X size={17} />
                                </button>
                            </div>
                            <div className="space-y-2.5 text-xs font-poppins">
                                {[
                                    ["← / →", "Flip Previous / Next Page"],
                                    ["Home / End", "Jump to Cover / Back Cover"],
                                    ["Space", "Play / Pause Auto-Flip"],
                                    ["+ / - / 0", "Zoom In / Out / Reset"],
                                    ["Ctrl + Scroll", "Smooth Mouse Wheel Zoom"],
                                    ["Double-Click", "Quick Toggle Zoom"],
                                    ["G", "Toggle Page Overview"],
                                    ["T", "Switch Backdrop Theme"],
                                    ["M", "Mute / Unmute Flip Sound"],
                                    ["F", "Toggle Fullscreen"],
                                    ["?", "Show Keyboard Shortcuts"],
                                ].map(([keyLabel, desc]) => (
                                    <div
                                        key={keyLabel}
                                        className="flex items-center justify-between gap-3"
                                    >
                                        <span className={theme.subText}>{desc}</span>
                                        <kbd
                                            className={`px-2 py-0.5 border rounded-lg font-mono text-[11px] shrink-0 ${theme.kbdBg}`}
                                        >
                                            {keyLabel}
                                        </kbd>
                                    </div>
                                ))}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
