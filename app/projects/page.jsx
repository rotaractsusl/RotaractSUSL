'use client';

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/firebase";
import { collection, onSnapshot, query } from "firebase/firestore";
import { images } from '../../assets/images.js';
import Footer from "../components/Footer.jsx";
import NavBar from "../components/Navbar.jsx";
// Installing icons: npm install lucide-react
import { Calendar, MapPin, Clock, CheckCircle, Loader2, CircleDashed } from 'lucide-react';
import MotionWrapper from '../components/MotionWrapper';

const PROJECTS_RETURN_STATE_KEY = 'rotaract_projects_return_state';
const PROJECTS_RESTORE_NOW_KEY = 'rotaract_projects_restore_now';
const PROJECTS_FROM_LIST_KEY = 'rotaract_projects_from_list';

// Module-level cache for instant SPA back-navigation without spinner/layout jump
let cachedProjectsList = null;

function readPendingReturnState() {
    if (typeof window === 'undefined' || !cachedProjectsList) return null;
    try {
        if (sessionStorage.getItem(PROJECTS_RESTORE_NOW_KEY) !== '1') return null;
        const raw = sessionStorage.getItem(PROJECTS_RETURN_STATE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.scrollY === 'number') {
            return {
                scrollY: parsed.scrollY,
                view: parsed.view === 'upcoming' || parsed.view === 'completed' ? parsed.view : null,
            };
        }
    } catch {
        // Ignore storage errors
    }
    return null;
}

export default function ProjectsPage() {
    const router = useRouter();
    // --- 1. Logic: State & Data Fetching ---
    const [initialReturnState] = useState(() => readPendingReturnState());
    const [allProjects, setAllProjects] = useState(() => cachedProjectsList || []);
    const [view, setView] = useState(() => initialReturnState?.view || 'upcoming'); // 'upcoming' or 'completed'
    const [loading, setLoading] = useState(() => cachedProjectsList === null);
    const hasAutoSelectedView = useRef(Boolean(initialReturnState?.view));
    const pendingScrollYRef = useRef(initialReturnState ? initialReturnState.scrollY : null);

    // Helper function to create URL-friendly slug
    const createSlug = (project) => {
        const name = project.title || project.name || 'project';
        const slug = name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')  // Replace non-alphanumeric with hyphens
            .replace(/^-+|-+$/g, '');      // Remove leading/trailing hyphens
        return `${slug}-${project.id}`;
    };

    const handleOpenProject = (project) => {
        try {
            sessionStorage.setItem(
                PROJECTS_RETURN_STATE_KEY,
                JSON.stringify({ scrollY: window.scrollY, view })
            );
            sessionStorage.setItem(PROJECTS_FROM_LIST_KEY, '1');
            sessionStorage.removeItem(PROJECTS_RESTORE_NOW_KEY);
        } catch {
            // Ignore storage errors
        }
        router.push(`/projects/${createSlug(project)}`);
    };

    useEffect(() => {
        const q = query(collection(db, "events"));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const list = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            cachedProjectsList = list;
            setAllProjects(list);

            // Handle restore after a full reload on detail page (when cachedProjectsList was null)
            let restoredFromStorage = false;
            if (pendingScrollYRef.current === null) {
                try {
                    if (sessionStorage.getItem(PROJECTS_RESTORE_NOW_KEY) === '1') {
                        const raw = sessionStorage.getItem(PROJECTS_RETURN_STATE_KEY);
                        if (raw) {
                            const parsed = JSON.parse(raw);
                            if (parsed && typeof parsed.scrollY === 'number') {
                                pendingScrollYRef.current = parsed.scrollY;
                                if (parsed.view === 'upcoming' || parsed.view === 'completed') {
                                    setView(parsed.view);
                                    hasAutoSelectedView.current = true;
                                    restoredFromStorage = true;
                                }
                            }
                        }
                    } else {
                        sessionStorage.removeItem(PROJECTS_RETURN_STATE_KEY);
                        sessionStorage.removeItem(PROJECTS_FROM_LIST_KEY);
                    }
                } catch {
                    // Ignore storage errors
                }
            }

            if (!restoredFromStorage && !hasAutoSelectedView.current) {
                const hasUpcoming = list.some(
                    (p) => (p.status?.toLowerCase() || '') === 'upcoming'
                );
                const hasCompleted = list.some((p) => {
                    const s = p.status?.toLowerCase() || '';
                    return s === 'happened' || s === 'completed' || s === 'past';
                });
                if (!hasUpcoming && hasCompleted) {
                    setView('completed');
                }
                hasAutoSelectedView.current = true;
            }
            setLoading(false);
        });
        return () => unsubscribe();
    }, []);

    // --- 2. Logic: Filtering & Sorting ---
    const filteredProjects = useMemo(() => {
        return allProjects
            .filter(project => {
                const status = project.status?.toLowerCase() || '';
                // If view is upcoming, looking for 'upcoming'
                // If view is completed, looking for 'happened', 'completed', or 'past'
                if (view === 'upcoming') return status === 'upcoming';
                return status === 'happened' || status === 'completed' || status === 'past';
            })
            .sort((a, b) => {
                const dateA = new Date(a.date).getTime();
                const dateB = new Date(b.date).getTime();
                // Upcoming: Soonest first | Completed: Newest first
                return view === 'upcoming' ? dateA - dateB : dateB - dateA;
            });
    }, [allProjects, view]);

    // --- 3. Logic: Column Splitting for your Layout ---
    const leftColumnProjects = filteredProjects.filter((_, index) => index % 2 === 0);
    const rightColumnProjects = filteredProjects.filter((_, index) => index % 2 !== 0);

    // Restore saved scroll position once project cards are rendered
    useEffect(() => {
        if (loading || filteredProjects.length === 0 || pendingScrollYRef.current === null) {
            return;
        }
        const targetY = pendingScrollYRef.current;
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
            pendingScrollYRef.current = null;
            try {
                sessionStorage.removeItem(PROJECTS_RETURN_STATE_KEY);
                sessionStorage.removeItem(PROJECTS_RESTORE_NOW_KEY);
                sessionStorage.removeItem(PROJECTS_FROM_LIST_KEY);
            } catch {
                // Ignore storage errors
            }
        }, 80);

        return () => {
            window.cancelAnimationFrame(raf1);
            window.cancelAnimationFrame(raf2);
            window.clearTimeout(timer);
        };
    }, [loading, filteredProjects.length]);

    return (
        <><div className="bg-gray-100">
            <NavBar currentPage="projects" />

            {/* Hero banner - Preserved your Exact CSS */}
            <section className="px-4 pt-6 md:pt-10 bg-gray-100" >
                <MotionWrapper className="max-w-[1440px] mx-auto px-2 md:px-[54px]">
                    <div className="relative rounded-[43px] overflow-hidden h-[280px] md:h-[396px]">
                        <img src={images.imgRectangle44} alt="Hero projects" className="absolute inset-0 w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center text-center px-6 md:px-12">
                            <h1 className="font-playfair font-medium text-3xl md:text-[47px] text-white mb-3 md:mb-4 leading-tight">
                                {view === 'upcoming' ? 'Upcoming ' : 'Transforming '}
                                <span className="text-pink-600">
                                    {view === 'upcoming' ? 'Initiatives' : 'Vision into Action'}
                                </span>
                            </h1>
                            <p className="font-poppins font-medium text-sm md:text-[16px] text-white leading-normal md:leading-relaxed max-w-[681px]">
                                {view === 'upcoming'
                                    ? "Explore the projects we have planned. Join us in making a difference in the Sabaragamuwa region."
                                    : "Our projects are the living proof of our commitment to Service Above Self. Dive in to witness the dedication behind every success story."
                                }
                            </p>
                        </div>
                    </div>
                </MotionWrapper>
            </section>

            {/* Logic: View Toggle Buttons (Added to fit your style) */}
            <section className="px-4 pt-8 bg-gray-100">
                <MotionWrapper className="max-w-[1440px] mx-auto px-2 md:px-[54px] flex justify-center gap-4">
                    <button
                        onClick={() => setView('upcoming')}
                        className={`flex items-center gap-2 px-6 py-2 rounded-[26px] font-poppins font-medium transition-all
                            ${view === 'upcoming'
                                ? 'bg-pink-600 text-white shadow-lg'
                                : 'bg-white text-[#707070] border border-[#E0E0E0] hover:bg-gray-50'}`}
                    >
                        <Clock size={18} /> Upcoming
                    </button>
                    <button
                        onClick={() => setView('completed')}
                        className={`flex items-center gap-2 px-6 py-2 rounded-[26px] font-poppins font-medium transition-all
                            ${view === 'completed'
                                ? 'bg-pink-600 text-white shadow-lg'
                                : 'bg-white text-[#707070] border border-[#E0E0E0] hover:bg-gray-50'}`}
                    >
                        <CheckCircle size={18} /> Completed
                    </button>
                </MotionWrapper>
            </section>

            {/* Project Cards - Two Column Grid (Your Exact CSS) */}
            <section className="px-4 py-8 md:py-12 bg-gray-100">
                <div className="max-w-[1440px] mx-auto px-2 md:px-[54px]">

                    {/* Loading State */}
                    {loading && (
                        <div className="flex justify-center py-20">
                            <Loader2 className="animate-spin text-pink-600" size={40} />
                        </div>
                    )}

                    {/* Empty State */}
                    {!loading && filteredProjects.length === 0 && (
                        <div className="text-center py-20 text-[#707070] space-y-4">
                            <p className="font-playfair text-xl">No {view} projects found.</p>
                            {view === 'upcoming' &&
                                allProjects.some((p) => {
                                    const s = p.status?.toLowerCase() || '';
                                    return s === 'happened' || s === 'completed' || s === 'past';
                                }) && (
                                    <button
                                        onClick={() => setView('completed')}
                                        className="bg-pink-600 text-white px-6 py-2 rounded-[26px] font-poppins font-medium text-sm hover:bg-[#b51b52] transition"
                                    >
                                        View Completed Projects
                                    </button>
                                )}
                        </div>
                    )}

                    {!loading && filteredProjects.length > 0 && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8">

                            {/* Left Column - Image on Left */}
                            <div className="space-y-6 md:space-y-8">
                                {leftColumnProjects.map((project) => (
                                    <MotionWrapper key={project.id} className="bg-white rounded-[22px] shadow-[0_0_26px_2px_rgba(0,0,0,0.25)] overflow-hidden flex flex-col sm:flex-row h-auto sm:h-[254px]">
                                        {/* Image */}
                                        <div className="w-full sm:w-[254px] h-[254px] flex-shrink-0 bg-[#d9d9d9] rounded-tl-[22px] rounded-bl-none sm:rounded-bl-[22px]">
                                            <img src={project.imageUrl || images.imgRectangle44} alt={project.name} className="w-full h-full object-cover rounded-tl-[22px] rounded-bl-none sm:rounded-bl-[22px]" />
                                        </div>

                                        {/* Content */}
                                        <div className="flex-1 p-5 md:p-6 flex flex-col justify-between">
                                            <div>
                                                <h2 className="font-playfair font-medium text-xl md:text-[28px] text-black mb-3 md:mb-4 line-clamp-2">
                                                    {project.title || project.name}
                                                </h2>

                                                {/* Location & Date */}
                                                <div className="space-y-1 mb-3 md:mb-4">
                                                    <div className="flex items-center gap-2">
                                                        <MapPin className="w-[16px] h-[16px] text-pink-600" />
                                                        <p className="font-poppins text-[13px] text-pink-600">{project.location}</p>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Calendar className="w-[16px] h-[16px] text-pink-600" />
                                                        <p className="font-poppins text-[13px] text-pink-600">{project.date}</p>
                                                    </div>

                                                    {/* Description / Status */}
                                                    <div className="flex items-center gap-2">
                                                        <CircleDashed className="w-[13px] h-[13px] text-[#707070]" />
                                                        <p className="font-poppins text-[13px] text-[#707070] uppercase">
                                                            {project.status}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Button */}
                                            <div>
                                                <button
                                                    onClick={() => handleOpenProject(project)}
                                                    className="bg-pink-600 text-white px-5 py-2 rounded-[26px] font-poppins font-medium text-sm hover:bg-[#b51b52] transition"
                                                >
                                                    See More
                                                </button>
                                            </div>
                                        </div>
                                    </MotionWrapper>
                                ))}
                            </div>

                            {/* Right Column - Image on Right (Your exact CSS for reverse layout) */}
                            <div className="space-y-6 md:space-y-8">
                                {rightColumnProjects.map((project) => (
                                    <MotionWrapper key={project.id} className="bg-white rounded-[22px] shadow-[0_0_26px_2px_rgba(0,0,0,0.25)] overflow-hidden flex flex-col sm:flex-row-reverse h-auto sm:h-[254px]">
                                        {/* Image */}
                                        <div className="w-full sm:w-[254px] h-[254px] flex-shrink-0 bg-[#d9d9d9] rounded-tl-[22px] rounded-bl-none sm:rounded-bl-[22px] sm:rounded-tl-none sm:rounded-tr-[22px]">
                                            <img src={project.imageUrl || images.imgRectangle44} alt={project.name} className="w-full h-full object-cover rounded-tl-[22px] rounded-bl-none sm:rounded-bl-[22px] sm:rounded-tl-none sm:rounded-tr-[22px]" />
                                        </div>

                                        {/* Content */}
                                        <div className="flex-1 p-5 md:p-6 flex flex-col justify-between">
                                            <div>
                                                <h2 className="font-playfair font-medium text-xl md:text-[28px] text-black mb-3 md:mb-4 line-clamp-2">
                                                    {project.title || project.name}
                                                </h2>

                                                {/* Location & Date */}
                                                <div className="space-y-1 mb-3 md:mb-4">
                                                    <div className="flex items-center gap-2">
                                                        <MapPin className="w-[16px] h-[16px] text-pink-600" />
                                                        <p className="font-poppins text-[13px] text-pink-600">{project.location}</p>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Calendar className="w-[16px] h-[16px] text-pink-600" />
                                                        <p className="font-poppins text-[13px] text-pink-600">{project.date}</p>
                                                    </div>

                                                    {/* Description / Status */}
                                                    <div className="flex items-center gap-2">
                                                        <CircleDashed className="w-[13px] h-[13px] text-[#707070]" />
                                                        <p className="font-poppins text-[13px] text-[#707070] uppercase">
                                                            {project.status}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Button */}
                                            <div>
                                                <button
                                                    onClick={() => handleOpenProject(project)}
                                                    className="bg-pink-600 text-white px-5 py-2 rounded-[26px] font-poppins font-medium text-sm hover:bg-[#b51b52] transition"
                                                >
                                                    See More
                                                </button>
                                            </div>
                                        </div>
                                    </MotionWrapper>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </section>
        </div>
            <Footer />
        </>
    );
}