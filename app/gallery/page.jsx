'use client';

import React, { useState, useEffect, useMemo, useRef, Suspense, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { images } from '../../assets/images';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import MotionWrapper from '../components/MotionWrapper';
import { toast } from 'sonner';
import {
    ArrowLeft,
    ArrowRight,
    Calendar,
    ChevronLeft,
    ChevronRight,
    Download,
    ExternalLink,
    FolderOpen,
    Grid3X3,
    Images,
    Share2,
    X,
} from 'lucide-react';

// Editorial 12-column mosaic pattern (repeats every 12 photos)
const LAYOUT_PATTERN = [
    'lg:col-span-6', 'lg:col-span-3', 'lg:col-span-3', // Row 1
    'lg:col-span-4', 'lg:col-span-5', 'lg:col-span-3', // Row 2
    'lg:col-span-6', 'lg:col-span-3', 'lg:col-span-3', // Row 3
    'lg:col-span-4', 'lg:col-span-5', 'lg:col-span-3', // Row 4
];

function formatDate(dateStr) {
    if (!dateStr) return '';
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
    });
}

function getDateMs(dateStr) {
    if (!dateStr) return 0;
    const ms = new Date(dateStr).getTime();
    return Number.isNaN(ms) ? 0 : ms;
}

const GALLERY_RETURN_STATE_KEY = 'rotaract_gallery_return_state';
const GALLERY_RESTORE_NOW_KEY = 'rotaract_gallery_restore_now';
const PROJECT_RETURN_TARGET_KEY = 'rotaract_project_return_target';
const PROJECTS_FROM_LIST_KEY = 'rotaract_projects_from_list';
const PROJECTS_RESTORE_NOW_KEY = 'rotaract_projects_restore_now';

let cachedGalleryCollections = null;

function readGalleryReturnState() {
    if (typeof window === 'undefined' || !cachedGalleryCollections) return null;
    try {
        if (sessionStorage.getItem(GALLERY_RESTORE_NOW_KEY) !== '1') return null;
        const raw = sessionStorage.getItem(GALLERY_RETURN_STATE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.scrollY === 'number') {
            return {
                scrollY: parsed.scrollY,
                collectionId: typeof parsed.collectionId === 'string' ? parsed.collectionId : null,
                selectedCategory: typeof parsed.selectedCategory === 'string' ? parsed.selectedCategory : 'All',
                gridScrollY: typeof parsed.gridScrollY === 'number' ? parsed.gridScrollY : null,
            };
        }
    } catch {
        // Ignore storage errors
    }
    return null;
}

function GalleryContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const galleryTopRef = useRef(null);

    const [initialReturnState] = useState(() => readGalleryReturnState());
    const [collections, setCollections] = useState(() => cachedGalleryCollections || []);
    const [loading, setLoading] = useState(() => cachedGalleryCollections === null);
    const [error, setError] = useState(null);

    // View states
    const [activeTab, setActiveTab] = useState('collections'); // 'collections' | 'all'
    const [activeCollectionId, setActiveCollectionId] = useState(
        () => initialReturnState?.collectionId ?? searchParams.get('collection')
    );
    const [selectedCategory, setSelectedCategory] = useState(
        () => initialReturnState?.selectedCategory || 'All'
    );
    const [allPhotosFilterId, setAllPhotosFilterId] = useState('all');

    // Scroll restoration refs (grid scroll for closing a collection, cross-page scroll for returning from /projects/[id])
    const savedGridScrollYRef = useRef(
        initialReturnState?.gridScrollY ?? null
    );
    const pendingCrossPageScrollYRef = useRef(
        initialReturnState ? initialReturnState.scrollY : null
    );
    const pushedCollectionHistoryRef = useRef(false);

    // Lightbox state
    const [lightboxIndex, setLightboxIndex] = useState(null);
    const [downloading, setDownloading] = useState(false);

    useEffect(() => {
        fetchGalleryData();
    }, []);

    // Sync browser Back/Forward with opened collection view
    useEffect(() => {
        const onPopState = () => {
            const params = new URLSearchParams(window.location.search);
            const colId = params.get('collection');
            setLightboxIndex(null);
            if (colId) {
                setActiveCollectionId(colId);
                setActiveTab('collections');
            } else {
                setActiveCollectionId(null);
                pushedCollectionHistoryRef.current = false;
            }
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);

    const fetchGalleryData = async () => {
        try {
            if (!cachedGalleryCollections) {
                setLoading(true);
            }
            setError(null);

            const [customSnap, eventsSnap, r2Data] = await Promise.all([
                getDocs(collection(db, 'gallery')),
                getDocs(collection(db, 'events')),
                fetch('/api/gallery', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ folder: 'Gallery' }),
                })
                    .then((res) => (res.ok ? res.json() : { images: [] }))
                    .catch(() => ({ images: [] })),
            ]);

            const usedUrls = new Set();
            const builtCollections = [];

            // 1. Custom Admin Collections from Firestore `gallery`
            customSnap.forEach((docSnap) => {
                const data = docSnap.data() || {};
                if (data.published === false) return;
                const rawImages = Array.isArray(data.images) ? data.images : [];
                const normalized = rawImages
                    .map((img) => {
                        if (typeof img === 'string' && img.trim()) {
                            return { url: img.trim(), caption: '' };
                        }
                        if (img && typeof img.url === 'string' && img.url.trim()) {
                            return {
                                url: img.url.trim(),
                                caption: typeof img.caption === 'string' ? img.caption : '',
                            };
                        }
                        return null;
                    })
                    .filter(Boolean);

                if (normalized.length === 0) return;
                normalized.forEach((img) => usedUrls.add(img.url));

                builtCollections.push({
                    id: `custom-${docSnap.id}`,
                    source: 'custom',
                    title: data.title || 'Untitled Collection',
                    description: data.description || '',
                    category: data.category || 'General',
                    date: data.date || '',
                    coverUrl: data.coverUrl || normalized[0].url,
                    images: normalized,
                });
            });

            // 2. Synced Project Collections from Firestore `events`
            eventsSnap.forEach((docSnap) => {
                const data = docSnap.data() || {};
                if (!Array.isArray(data.galleryImages) || data.galleryImages.length === 0) return;

                const featured = data.galleryImages
                    .map((img) => {
                        if (typeof img === 'string' && img.trim()) {
                            return { url: img.trim(), caption: '' };
                        }
                        if (img && img.featured === true && typeof img.url === 'string' && img.url.trim()) {
                            return {
                                url: img.url.trim(),
                                caption: typeof img.caption === 'string' ? img.caption : '',
                            };
                        }
                        return null;
                    })
                    .filter(Boolean);

                if (featured.length === 0) return;
                featured.forEach((img) => usedUrls.add(img.url));

                builtCollections.push({
                    id: `event-${docSnap.id}`,
                    eventId: docSnap.id,
                    source: 'project',
                    title: data.title || data.name || 'Untitled Project',
                    description: data.description || '',
                    category: data.avenue || data.category || 'Project',
                    date: data.date || '',
                    coverUrl: data.imageUrl || featured[0].url,
                    images: featured,
                });
            });

            // 3. Standalone R2 Gallery/ images (not already part of a custom or project collection)
            const standaloneR2 = (r2Data.images || [])
                .filter((img) => img?.url && !usedUrls.has(img.url))
                .map((img) => ({
                    url: img.url,
                    caption: '',
                }));

            if (standaloneR2.length > 0) {
                builtCollections.push({
                    id: 'r2-general',
                    source: 'r2',
                    title: 'Club Highlights',
                    description: 'Featured snapshots from Rotaract Club of SUSL.',
                    category: 'Highlights',
                    date: '',
                    coverUrl: standaloneR2[0].url,
                    images: standaloneR2,
                });
            }

            // Sort newest-first by date
            builtCollections.sort((a, b) => getDateMs(b.date) - getDateMs(a.date));
            cachedGalleryCollections = builtCollections;
            setCollections(builtCollections);

            // Handle restore after a full reload on /projects/[id]
            if (pendingCrossPageScrollYRef.current === null) {
                try {
                    if (sessionStorage.getItem(GALLERY_RESTORE_NOW_KEY) === '1') {
                        const raw = sessionStorage.getItem(GALLERY_RETURN_STATE_KEY);
                        if (raw) {
                            const parsed = JSON.parse(raw);
                            if (parsed && typeof parsed.scrollY === 'number') {
                                pendingCrossPageScrollYRef.current = parsed.scrollY;
                                if (typeof parsed.collectionId === 'string') {
                                    setActiveCollectionId(parsed.collectionId);
                                }
                                if (typeof parsed.selectedCategory === 'string') {
                                    setSelectedCategory(parsed.selectedCategory);
                                }
                                if (typeof parsed.gridScrollY === 'number') {
                                    savedGridScrollYRef.current = parsed.gridScrollY;
                                }
                            }
                        }
                    } else {
                        sessionStorage.removeItem(GALLERY_RETURN_STATE_KEY);
                        sessionStorage.removeItem(PROJECT_RETURN_TARGET_KEY);
                    }
                } catch {
                    // Ignore storage errors
                }
            }
        } catch (err) {
            console.error('Error fetching gallery:', err);
            setError(err.message || 'Failed to load gallery.');
        } finally {
            setLoading(false);
        }
    };

    const categories = useMemo(() => {
        const set = new Set();
        collections.forEach((col) => {
            if (col.category) set.add(col.category);
        });
        return ['All', ...Array.from(set)];
    }, [collections]);

    const filteredCollections = useMemo(() => {
        if (selectedCategory === 'All') return collections;
        return collections.filter((col) => col.category === selectedCategory);
    }, [collections, selectedCategory]);

    const activeCollection = useMemo(() => {
        if (!activeCollectionId) return null;
        return collections.find((col) => col.id === activeCollectionId) || null;
    }, [collections, activeCollectionId]);

    const allPhotos = useMemo(() => {
        const seen = new Set();
        const list = [];
        collections.forEach((col) => {
            col.images.forEach((img) => {
                if (seen.has(img.url)) return;
                seen.add(img.url);
                list.push({
                    url: img.url,
                    caption: img.caption || '',
                    collectionId: col.id,
                    collectionTitle: col.title,
                    date: col.date,
                });
            });
        });
        return list;
    }, [collections]);

    const filteredAllPhotos = useMemo(() => {
        if (allPhotosFilterId === 'all') return allPhotos;
        return allPhotos.filter((photo) => photo.collectionId === allPhotosFilterId);
    }, [allPhotos, allPhotosFilterId]);

    // Active full photo list for lightbox navigation
    const activeFullPhotos = useMemo(() => {
        if (activeCollection) {
            return activeCollection.images.map((img) => ({
                url: img.url,
                caption: img.caption || '',
                collectionTitle: activeCollection.title,
            }));
        }
        return filteredAllPhotos;
    }, [activeCollection, filteredAllPhotos]);

    // Restore cross-page scroll when returning from /projects/[id]
    useEffect(() => {
        if (loading || collections.length === 0 || pendingCrossPageScrollYRef.current === null) {
            return;
        }
        const targetY = pendingCrossPageScrollYRef.current;
        let raf1 = 0;
        let raf2 = 0;
        let timer = 0;

        const applyScroll = () => {
            window.scrollTo({ top: targetY, behavior: 'instant' });
        };

        applyScroll();
        raf1 = window.requestAnimationFrame(() => {
            applyScroll();
            raf2 = window.requestAnimationFrame(() => {
                applyScroll();
            });
        });
        timer = window.setTimeout(() => {
            applyScroll();
            pendingCrossPageScrollYRef.current = null;
            try {
                sessionStorage.removeItem(GALLERY_RETURN_STATE_KEY);
                sessionStorage.removeItem(GALLERY_RESTORE_NOW_KEY);
                sessionStorage.removeItem(PROJECT_RETURN_TARGET_KEY);
            } catch {
                // Ignore storage errors
            }
        }, 80);

        return () => {
            window.cancelAnimationFrame(raf1);
            window.cancelAnimationFrame(raf2);
            window.clearTimeout(timer);
        };
    }, [loading, collections.length, activeCollectionId]);

    // Restore Collections grid scroll position when closing an opened collection
    useEffect(() => {
        if (
            loading ||
            activeCollectionId ||
            activeTab !== 'collections' ||
            savedGridScrollYRef.current === null ||
            pendingCrossPageScrollYRef.current !== null
        ) {
            return;
        }
        const targetY = savedGridScrollYRef.current;
        let raf1 = 0;
        let raf2 = 0;
        let timer = 0;

        const applyScroll = () => {
            window.scrollTo({ top: targetY, behavior: 'instant' });
        };

        applyScroll();
        raf1 = window.requestAnimationFrame(() => {
            applyScroll();
            raf2 = window.requestAnimationFrame(() => {
                applyScroll();
            });
        });
        timer = window.setTimeout(() => {
            applyScroll();
            savedGridScrollYRef.current = null;
        }, 60);

        return () => {
            window.cancelAnimationFrame(raf1);
            window.cancelAnimationFrame(raf2);
            window.clearTimeout(timer);
        };
    }, [loading, activeCollectionId, activeTab]);

    const scrollToGalleryTop = () => {
        if (galleryTopRef.current) {
            galleryTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    const openCollection = (id) => {
        if (typeof window !== 'undefined') {
            savedGridScrollYRef.current = window.scrollY;
            window.history.pushState(
                { galleryCollection: id },
                '',
                `/gallery?collection=${encodeURIComponent(id)}`
            );
            pushedCollectionHistoryRef.current = true;
        }
        setActiveCollectionId(id);
        setActiveTab('collections');
        setLightboxIndex(null);
        setTimeout(scrollToGalleryTop, 40);
    };

    const closeCollection = () => {
        if (typeof window !== 'undefined' && pushedCollectionHistoryRef.current) {
            pushedCollectionHistoryRef.current = false;
            window.history.back();
            return;
        }
        setActiveCollectionId(null);
        setLightboxIndex(null);
        if (typeof window !== 'undefined') {
            window.history.replaceState(null, '', '/gallery');
        }
    };

    const handleViewProject = (col) => {
        if (!col?.eventId) return;
        try {
            sessionStorage.setItem(
                GALLERY_RETURN_STATE_KEY,
                JSON.stringify({
                    scrollY: window.scrollY,
                    collectionId: col.id,
                    selectedCategory,
                    gridScrollY: savedGridScrollYRef.current,
                })
            );
            sessionStorage.setItem(PROJECT_RETURN_TARGET_KEY, 'gallery');
            sessionStorage.removeItem(GALLERY_RESTORE_NOW_KEY);
            sessionStorage.removeItem(PROJECTS_FROM_LIST_KEY);
            sessionStorage.removeItem(PROJECTS_RESTORE_NOW_KEY);
        } catch {
            // Ignore storage errors
        }
        router.push(`/projects/${col.eventId}`);
    };

    const switchTab = (tab) => {
        setActiveTab(tab);
        setLightboxIndex(null);
        if (tab === 'all' && activeCollectionId) {
            savedGridScrollYRef.current = null;
            pushedCollectionHistoryRef.current = false;
            setActiveCollectionId(null);
            if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', '/gallery');
            }
        }
    };

    const handleShareCollection = async (col) => {
        const shareUrl =
            typeof window !== 'undefined'
                ? `${window.location.origin}/gallery?collection=${encodeURIComponent(col.id)}`
                : '';
        try {
            await navigator.clipboard.writeText(shareUrl);
            toast.success('Collection link copied to clipboard!');
        } catch {
            toast.error('Could not copy link.');
        }
    };

    const handleDownloadImage = async (imageUrl) => {
        if (!imageUrl || downloading) return;
        try {
            setDownloading(true);
            const response = await fetch(imageUrl);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const blob = await response.blob();
            const objectUrl = URL.createObjectURL(blob);

            const fileNameFromUrl =
                imageUrl.split('/').pop()?.split('?')[0] || `gallery-image-${Date.now()}.jpg`;
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = fileNameFromUrl;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(objectUrl);
        } catch (err) {
            console.error('Download failed:', err);
            window.open(imageUrl, '_blank', 'noopener,noreferrer');
        } finally {
            setDownloading(false);
        }
    };

    const lightboxPhoto =
        lightboxIndex !== null && activeFullPhotos[lightboxIndex]
            ? activeFullPhotos[lightboxIndex]
            : null;

    const goPrevPhoto = useCallback(() => {
        setLightboxIndex((prev) => {
            if (prev === null || activeFullPhotos.length === 0) return null;
            return (prev - 1 + activeFullPhotos.length) % activeFullPhotos.length;
        });
    }, [activeFullPhotos.length]);

    const goNextPhoto = useCallback(() => {
        setLightboxIndex((prev) => {
            if (prev === null || activeFullPhotos.length === 0) return null;
            return (prev + 1) % activeFullPhotos.length;
        });
    }, [activeFullPhotos.length]);

    // Lightbox keyboard navigation
    useEffect(() => {
        if (lightboxIndex === null) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                setLightboxIndex(null);
            } else if (e.key === 'ArrowLeft') {
                goPrevPhoto();
            } else if (e.key === 'ArrowRight') {
                goNextPhoto();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [lightboxIndex, goPrevPhoto, goNextPhoto]);

    return (
        <div className="bg-white min-h-screen flex flex-col">
            <Navbar currentPage="gallery" />

            {/* Hero Banner */}
            <section className="px-4 lg:px-14 pt-4 lg:pt-8 pb-8 lg:pb-10">
                <MotionWrapper className="max-w-[1440px] mx-auto">
                    <div className="relative rounded-[43px] overflow-hidden h-[280px] lg:h-[380px]">
                        <Image
                            src={images.imgRectangle78}
                            alt="Gallery Hero"
                            fill
                            className="object-cover"
                            priority
                        />
                        <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center text-center px-6">
                            <h1 className="font-playfair font-medium text-3xl lg:text-[47px] text-white mb-4 lg:mb-5 leading-tight">
                                <span className="text-pink-600">Moments</span> of Impact
                            </h1>
                            <p className="font-poppins font-medium text-sm lg:text-base text-white/95 leading-relaxed max-w-[681px]">
                                Every picture tells the story of commitment, camaraderie, and service. Explore our curated collections from impactful projects, workshops, and fellowship drives across Rotaract SUSL.
                            </p>
                        </div>
                    </div>
                </MotionWrapper>
            </section>

            {/* Gallery Body */}
            <section ref={galleryTopRef} className="px-4 lg:px-14 pb-20 flex-1 scroll-mt-24">
                <div className="max-w-[1440px] mx-auto">
                    {/* Top Control Bar (hidden when inside an opened collection) */}
                    {!activeCollection && !loading && !error && collections.length > 0 && (
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                            {/* Tab Switcher */}
                            <div className="inline-flex items-center p-1 bg-gray-100 rounded-2xl self-start">
                                <button
                                    type="button"
                                    onClick={() => switchTab('collections')}
                                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-poppins text-sm font-semibold transition-all ${
                                        activeTab === 'collections'
                                            ? 'bg-white text-pink-600 shadow-sm'
                                            : 'text-gray-600 hover:text-gray-900'
                                    }`}
                                >
                                    <FolderOpen size={16} />
                                    Collections
                                </button>
                                <button
                                    type="button"
                                    onClick={() => switchTab('all')}
                                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl font-poppins text-sm font-semibold transition-all ${
                                        activeTab === 'all'
                                            ? 'bg-white text-pink-600 shadow-sm'
                                            : 'text-gray-600 hover:text-gray-900'
                                    }`}
                                >
                                    <Grid3X3 size={16} />
                                    All Photos
                                </button>
                            </div>

                            {/* Category Pills for Collections Tab */}
                            {activeTab === 'collections' && categories.length > 2 && (
                                <div className="flex items-center gap-2 flex-wrap">
                                    {categories.map((cat) => (
                                        <button
                                            key={cat}
                                            type="button"
                                            onClick={() => setSelectedCategory(cat)}
                                            className={`px-3.5 py-1.5 rounded-full font-poppins text-xs font-semibold transition-all border ${
                                                selectedCategory === cat
                                                    ? 'bg-pink-600 text-white border-pink-600 shadow-sm'
                                                    : 'bg-white text-gray-600 border-gray-200 hover:border-pink-400 hover:text-pink-600'
                                            }`}
                                        >
                                            {cat}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Loading Skeleton */}
                    {loading && (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                            {[...Array(6)].map((_, index) => (
                                <div
                                    key={`col-skeleton-${index}`}
                                    className="rounded-3xl border border-gray-100 overflow-hidden bg-white shadow-sm animate-pulse"
                                >
                                    <div className="aspect-[4/3] bg-gray-200" />
                                    <div className="p-5 space-y-2.5">
                                        <div className="h-3 w-20 bg-gray-200 rounded" />
                                        <div className="h-5 w-3/4 bg-gray-200 rounded" />
                                        <div className="h-3.5 w-full bg-gray-100 rounded" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Error State */}
                    {error && (
                        <div className="text-center py-20 bg-red-50/50 rounded-3xl border border-red-100">
                            <p className="font-poppins text-base text-red-600">
                                Error loading gallery: {error}
                            </p>
                        </div>
                    )}

                    {/* Empty State */}
                    {!loading && !error && collections.length === 0 && (
                        <div className="text-center py-24 bg-gray-50 rounded-3xl border border-dashed border-gray-200">
                            <Images className="mx-auto text-gray-300 mb-3" size={48} />
                            <h2 className="font-playfair font-bold text-2xl text-gray-800 mb-1">
                                No Collections Yet
                            </h2>
                            <p className="font-poppins text-sm text-gray-500">
                                Check back soon for photo albums from our latest club moments.
                            </p>
                        </div>
                    )}

                    {/* VIEW 1: Collections Cards Grid */}
                    {!loading &&
                        !error &&
                        !activeCollection &&
                        activeTab === 'collections' &&
                        filteredCollections.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                                {filteredCollections.map((col) => (
                                    <button
                                        key={col.id}
                                        type="button"
                                        onClick={() => openCollection(col.id)}
                                        className="text-left group relative flex flex-col bg-white rounded-[28px] border border-gray-100 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden"
                                    >
                                        {/* Subtle Stacked Card Cover */}
                                        <div className="relative aspect-[4/3] w-full bg-gray-200 overflow-hidden">
                                            <Image
                                                src={col.coverUrl}
                                                alt={col.title}
                                                unoptimized
                                                fill
                                                className="object-cover transition-transform duration-500 group-hover:scale-105"
                                                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/15 opacity-80 group-hover:opacity-95 transition-opacity" />

                                            {/* Top Pills */}
                                            <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                                                <span className="bg-white/90 backdrop-blur-sm text-gray-900 px-3 py-1 rounded-full font-poppins text-[11px] font-bold shadow-sm">
                                                    {col.category}
                                                </span>
                                                <span className="bg-black/60 backdrop-blur-sm text-white px-3 py-1 rounded-full font-poppins text-[11px] font-semibold inline-flex items-center gap-1.5">
                                                    <Images size={12} />
                                                    {col.images.length}{' '}
                                                    {col.images.length === 1 ? 'photo' : 'photos'}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Card Body */}
                                        <div className="p-6 flex flex-col flex-1">
                                            {col.date && (
                                                <div className="flex items-center gap-1.5 text-pink-600 font-poppins text-xs font-semibold uppercase tracking-wide mb-1.5">
                                                    <Calendar size={12} />
                                                    <span>{formatDate(col.date)}</span>
                                                </div>
                                            )}
                                            <h2 className="font-playfair font-bold text-2xl text-gray-900 leading-tight mb-2 group-hover:text-pink-600 transition-colors">
                                                {col.title}
                                            </h2>
                                            {col.description && (
                                                <p className="font-poppins text-sm text-gray-500 line-clamp-2 mb-4 flex-1">
                                                    {col.description}
                                                </p>
                                            )}
                                            <div className="mt-auto pt-3 border-t border-gray-100 flex items-center justify-between text-sm font-poppins font-semibold text-gray-800 group-hover:text-pink-600 transition-colors">
                                                <span>Open Collection</span>
                                                <ArrowRight
                                                    size={16}
                                                    className="transition-transform group-hover:translate-x-1"
                                                />
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}

                    {/* VIEW 2: Opened Single Collection Detail */}
                    {!loading && !error && activeCollection && (
                        <div>
                            <div className="bg-gray-50 border border-gray-200/80 rounded-3xl p-6 sm:p-8 mb-8">
                                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                                    <div className="space-y-3">
                                        <button
                                            type="button"
                                            onClick={closeCollection}
                                            className="inline-flex items-center gap-1.5 text-sm font-poppins font-semibold text-gray-600 hover:text-pink-600 transition-colors"
                                        >
                                            <ArrowLeft size={16} /> All Collections
                                        </button>

                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="bg-pink-600 text-white px-3 py-1 rounded-full font-poppins text-[11px] font-bold">
                                                {activeCollection.category}
                                            </span>
                                            {activeCollection.date && (
                                                <span className="inline-flex items-center gap-1 text-xs font-poppins font-medium text-gray-500 bg-white border border-gray-200 px-3 py-1 rounded-full">
                                                    <Calendar size={12} />
                                                    {formatDate(activeCollection.date)}
                                                </span>
                                            )}
                                            <span className="inline-flex items-center gap-1 text-xs font-poppins font-semibold text-gray-700 bg-white border border-gray-200 px-3 py-1 rounded-full">
                                                <Images size={12} />
                                                {activeCollection.images.length}{' '}
                                                {activeCollection.images.length === 1
                                                    ? 'photo'
                                                    : 'photos'}
                                            </span>
                                        </div>

                                        <h2 className="font-playfair font-bold text-3xl sm:text-4xl text-gray-900">
                                            {activeCollection.title}
                                        </h2>
                                        {activeCollection.description && (
                                            <p className="font-poppins text-sm sm:text-base text-gray-600 max-w-3xl leading-relaxed">
                                                {activeCollection.description}
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => handleShareCollection(activeCollection)}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-gray-200 text-gray-800 hover:border-pink-400 hover:text-pink-600 font-poppins text-xs font-bold shadow-sm transition-colors"
                                        >
                                            <Share2 size={14} /> Share Link
                                        </button>
                                        {activeCollection.source === 'project' &&
                                            activeCollection.eventId && (
                                                <Link
                                                    href={`/projects/${activeCollection.eventId}`}
                                                    onClick={(e) => {
                                                        if (
                                                            !e.metaKey &&
                                                            !e.ctrlKey &&
                                                            !e.shiftKey &&
                                                            !e.altKey &&
                                                            e.button === 0
                                                        ) {
                                                            e.preventDefault();
                                                            handleViewProject(activeCollection);
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-900 text-white hover:bg-gray-800 font-poppins text-xs font-bold shadow-sm transition-colors"
                                                >
                                                    View Project <ExternalLink size={14} />
                                                </Link>
                                            )}
                                    </div>
                                </div>
                            </div>

                            {/* Mosaic Grid */}
                            <div className="grid grid-cols-12 gap-4 lg:gap-6">
                                {activeFullPhotos.map((photo, index) => (
                                    <div
                                        key={`${photo.url}-${index}`}
                                        onClick={() => setLightboxIndex(index)}
                                        className={`col-span-12 ${
                                            LAYOUT_PATTERN[index % LAYOUT_PATTERN.length]
                                        } relative rounded-[32px] lg:rounded-[39px] overflow-hidden bg-[#d9d9d9] h-[250px] lg:h-[321px] group cursor-pointer`}
                                    >
                                        <Image
                                            src={photo.url}
                                            alt={photo.caption || `${activeCollection.title} ${index + 1}`}
                                            unoptimized
                                            fill
                                            className="object-cover transition-transform duration-500 group-hover:scale-105"
                                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                                        />
                                        <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                                            <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                                                <img
                                                    src={images.imgIcons8ExpandArrow481}
                                                    alt="View"
                                                    className="w-6 h-6 brightness-0 invert"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* VIEW 3: All Photos Tab */}
                    {!loading && !error && !activeCollection && activeTab === 'all' && (
                        <div>
                            {/* Horizontal Scrollable Collection Quick Filters */}
                            <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-4">
                                <button
                                    type="button"
                                    onClick={() => setAllPhotosFilterId('all')}
                                    className={`shrink-0 px-3.5 py-1.5 rounded-full font-poppins text-xs font-semibold border transition-all ${
                                        allPhotosFilterId === 'all'
                                            ? 'bg-pink-600 text-white border-pink-600'
                                            : 'bg-white text-gray-600 border-gray-200 hover:border-pink-400 hover:text-pink-600'
                                    }`}
                                >
                                    All
                                </button>
                                {collections.map((col) => (
                                    <button
                                        key={col.id}
                                        type="button"
                                        onClick={() => setAllPhotosFilterId(col.id)}
                                        className={`shrink-0 px-3.5 py-1.5 rounded-full font-poppins text-xs font-semibold border transition-all ${
                                            allPhotosFilterId === col.id
                                                ? 'bg-pink-600 text-white border-pink-600'
                                                : 'bg-white text-gray-600 border-gray-200 hover:border-pink-400 hover:text-pink-600'
                                        }`}
                                    >
                                        {col.title}
                                    </button>
                                ))}
                            </div>

                            <div className="grid grid-cols-12 gap-4 lg:gap-6">
                                {activeFullPhotos.map((photo, index) => (
                                    <div
                                        key={`${photo.url}-${index}`}
                                        onClick={() => setLightboxIndex(index)}
                                        className={`col-span-12 ${
                                            LAYOUT_PATTERN[index % LAYOUT_PATTERN.length]
                                        } relative rounded-[32px] lg:rounded-[39px] overflow-hidden bg-[#d9d9d9] h-[250px] lg:h-[321px] group cursor-pointer`}
                                    >
                                        <Image
                                            src={photo.url}
                                            alt={photo.caption || `${photo.collectionTitle} ${index + 1}`}
                                            unoptimized
                                            fill
                                            className="object-cover transition-transform duration-500 group-hover:scale-105"
                                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-between p-4">
                                            <div className="self-end">
                                                <div className="w-10 h-10 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                                                    <img
                                                        src={images.imgIcons8ExpandArrow481}
                                                        alt="View"
                                                        className="w-5 h-5 brightness-0 invert"
                                                    />
                                                </div>
                                            </div>
                                            <span className="self-start bg-black/55 backdrop-blur-sm text-white text-xs font-poppins font-semibold px-3 py-1 rounded-full">
                                                {photo.collectionTitle}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* Upgraded Lightbox Modal */}
            {lightboxPhoto && (
                <div
                    className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-sm"
                    onClick={() => setLightboxIndex(null)}
                >
                    {/* Top Bar */}
                    <div
                        className="flex items-center justify-between gap-4 px-4 sm:px-6 py-4 text-white shrink-0"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="min-w-0">
                            <p className="font-playfair font-bold text-base sm:text-lg truncate">
                                {lightboxPhoto.collectionTitle}
                            </p>
                            <p className="font-poppins text-xs text-white/70 truncate">
                                {lightboxIndex + 1} / {activeFullPhotos.length}
                                {lightboxPhoto.caption ? ` · ${lightboxPhoto.caption}` : ''}
                            </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => handleDownloadImage(lightboxPhoto.url)}
                                disabled={downloading}
                                title="Download image"
                                aria-label="Download image"
                                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 transition-colors disabled:opacity-50"
                            >
                                <Download size={19} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setLightboxIndex(null)}
                                title="Close (Esc)"
                                aria-label="Close lightbox"
                                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 transition-colors"
                            >
                                <X size={19} />
                            </button>
                        </div>
                    </div>

                    {/* Image Stage */}
                    <div className="relative flex-1 min-h-0 flex items-center justify-center px-4 sm:px-16 pb-6">
                        {activeFullPhotos.length > 1 && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    goPrevPhoto();
                                }}
                                aria-label="Previous photo"
                                className="absolute left-3 sm:left-5 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-pink-600 text-white border border-white/15 flex items-center justify-center transition-colors"
                            >
                                <ChevronLeft size={24} />
                            </button>
                        )}

                        <img
                            src={lightboxPhoto.url}
                            alt={lightboxPhoto.caption || lightboxPhoto.collectionTitle}
                            onClick={(e) => e.stopPropagation()}
                            className="max-w-full max-h-full object-contain rounded-xl select-none"
                        />

                        {activeFullPhotos.length > 1 && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    goNextPhoto();
                                }}
                                aria-label="Next photo"
                                className="absolute right-3 sm:right-5 z-10 w-11 h-11 rounded-full bg-white/10 hover:bg-pink-600 text-white border border-white/15 flex items-center justify-center transition-colors"
                            >
                                <ChevronRight size={24} />
                            </button>
                        )}
                    </div>
                </div>
            )}

            <Footer />
        </div>
    );
}

export default function Gallery() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-white flex flex-col">
                    <Navbar currentPage="gallery" />
                    <div className="flex-1 flex items-center justify-center font-poppins text-sm text-gray-500">
                        Loading gallery...
                    </div>
                    <Footer />
                </div>
            }
        >
            <GalleryContent />
        </Suspense>
    );
}
