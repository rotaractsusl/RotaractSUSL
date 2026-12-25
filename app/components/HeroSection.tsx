"use client";

import React, { useState, useEffect } from "react";
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useReducedMotion,
} from "framer-motion";
import { ArrowRight } from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { DEFAULT_HERO_SLIDES, type HeroSlide } from "@/lib/heroSlides";

export type { HeroSlide };

const STACK_TRANSFORMS = [
  { scale: 1, x: 0, y: 0, rotate: 0, opacity: 1, zIndex: 30 },
  { scale: 0.94, x: 24, y: 16, rotate: 4, opacity: 0.9, zIndex: 20 },
  { scale: 0.88, x: -20, y: 28, rotate: -4.5, opacity: 0.72, zIndex: 10 },
];

export default function HeroSection({
  slides: initialSlides,
}: {
  slides?: HeroSlide[];
}) {
  const [slides, setSlides] = useState<HeroSlide[]>(
    initialSlides && initialSlides.length > 0 ? initialSlides : DEFAULT_HERO_SLIDES
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const prefersReducedMotion = useReducedMotion();

  // Subscribe to Firestore adminSettings/public for live hero slides updates
  useEffect(() => {
    if (initialSlides && initialSlides.length > 0) return;

    const unsubscribe = onSnapshot(
      doc(db, "adminSettings", "public"),
      (snapshot) => {
        if (!snapshot.exists()) return;
        const data = snapshot.data();
        if (!Array.isArray(data?.heroSlides)) return;

        const validSlides: HeroSlide[] = data.heroSlides
          .filter(
            (item: any) =>
              item && typeof item.src === "string" && item.src.trim().length > 0
          )
          .map((item: any, idx: number) => ({
            id: typeof item.id === "string" && item.id ? item.id : `slide-${idx}`,
            src: item.src.trim(),
            alt:
              typeof item.alt === "string" && item.alt.trim()
                ? item.alt.trim()
                : typeof item.title === "string" && item.title.trim()
                  ? item.title.trim()
                  : `Rotaract SUSL highlight ${idx + 1}`,
            tag: typeof item.tag === "string" ? item.tag.trim() : "",
            title: typeof item.title === "string" ? item.title.trim() : "",
          }));

        if (validSlides.length > 0) {
          setSlides(validSlides);
          setActiveIndex((prev) => (prev >= validSlides.length ? 0 : prev));
        }
      },
      (err) => {
        console.warn("Could not load hero slides from Firestore:", err);
      }
    );

    return () => unsubscribe();
  }, [initialSlides]);

  const total = slides.length;

  // Gentle 3D tilt parallax on desktop pointer hover
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springConfig = { stiffness: 260, damping: 24, mass: 0.6 };
  const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-5, 5]), springConfig);
  const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [5, -5]), springConfig);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(nx);
    pointerY.set(ny);
  };

  const resetTilt = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  // Auto-change continuously every 3.5s (no manual controls needed)
  useEffect(() => {
    if (total <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, 3500);
    return () => clearInterval(timer);
  }, [total]);

  const visibleCount = Math.min(3, total);
  const visibleSlides = Array.from({ length: visibleCount }, (_, offset) => {
    const slideIndex = (activeIndex + offset) % total;
    return {
      offset,
      slideIndex,
      slide: slides[slideIndex],
    };
  });

  return (
    <section className="relative overflow-x-clip bg-white px-4 lg:px-16 min-h-[calc(100svh-80px)] md:min-h-[calc(100svh-96px)] flex items-center py-8 lg:py-12">
      <div className="max-w-[1440px] mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
        {/* Left Column — Headline, Description, CTAs & Metrics */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-5 space-y-6"
        >
          {/* Heading */}
          <motion.h1
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12 }}
            className="font-playfair font-medium text-4xl sm:text-5xl lg:text-[54px] leading-[1.12] tracking-tight"
          >
            <span className="text-pink-600">Serve. Grow. Lead.</span>
            <br />
            <span className="text-gray-950 text-3xl sm:text-4xl lg:text-[42px]">
              Make Your Mark.
            </span>
          </motion.h1>

          {/* Description */}
          <motion.p
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.2 }}
            className="font-poppins text-[15px] text-[#343434] leading-relaxed max-w-lg"
          >
            We&apos;re the Rotaract Club of SUSL, a vibrant community of students
            committed to creating lasting change, one project at a time. Dive
            into our impactful service projects, sharpen your professional
            skills, and connect with future leaders.{" "}
            <span className="font-bold text-gray-950">
              Your journey to global impact starts right here.
            </span>
          </motion.p>

          {/* CTAs */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.28 }}
            className="flex flex-wrap items-center gap-4 pt-1"
          >
            <a
              href="/about"
              className="group inline-flex items-center gap-2 bg-pink-600 text-white px-7 py-3.5 rounded-full font-poppins font-medium text-sm shadow-lg shadow-pink-600/25 hover:bg-pink-700 hover:shadow-pink-600/35 transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0"
            >
              <span>Learn More</span>
              <ArrowRight
                size={16}
                className="transition-transform duration-200 group-hover:translate-x-1"
              />
            </a>
            <a
              href="/join"
              className="inline-flex items-center justify-center border border-gray-900 text-gray-950 px-7 py-3.5 rounded-full font-poppins font-medium text-sm hover:bg-gray-950 hover:text-white transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0"
            >
              Join Us
            </a>
          </motion.div>

          {/* Compact Trust Strip */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.38 }}
            className="pt-4 border-t border-gray-200/80 max-w-md flex items-center justify-between gap-4"
          >
            <div className="flex flex-col">
              <span className="font-prata text-2xl text-pink-600 leading-none">
                3+
              </span>
              <span className="font-poppins text-xs font-medium text-gray-500 mt-1">
                Years
              </span>
            </div>
            <div className="h-8 w-px bg-gray-200" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="font-prata text-2xl text-pink-600 leading-none">
                100+
              </span>
              <span className="font-poppins text-xs font-medium text-gray-500 mt-1">
                Projects
              </span>
            </div>
            <div className="h-8 w-px bg-gray-200" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="font-prata text-2xl text-pink-600 leading-none">
                1000+
              </span>
              <span className="font-poppins text-xs font-medium text-gray-500 mt-1">
                Members
              </span>
            </div>
          </motion.div>
        </motion.div>

        {/* Right Column — Auto-Cycling 3D Photo Card Stack */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.65, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7 flex flex-col items-center"
          onMouseLeave={resetTilt}
        >
          <div className="relative w-full max-w-[580px] px-4 sm:px-8 pt-2 pb-10">
            {/* Soft Pink Ambient Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-4 rounded-full bg-gradient-to-tr from-pink-200/45 via-rose-100/35 to-fuchsia-100/25 blur-3xl -z-10"
            />
            {/* Decorative Floating Dots */}
            <motion.span
              aria-hidden="true"
              animate={prefersReducedMotion ? undefined : { y: [0, -8, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
              className="hidden sm:block absolute top-1 right-2 w-3.5 h-3.5 rounded-full bg-pink-500/80 shadow-sm pointer-events-none"
            />
            <motion.span
              aria-hidden="true"
              animate={prefersReducedMotion ? undefined : { y: [0, 8, 0] }}
              transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}
              className="hidden sm:block absolute bottom-12 left-1 w-2.5 h-2.5 rounded-full bg-pink-300 pointer-events-none"
            />

            {/* 3D Perspective Deck */}
            <div
              className="relative w-full aspect-[4/3]"
              style={{ perspective: 1200 }}
              onMouseMove={handleMouseMove}
            >
              {visibleSlides
                .slice()
                .reverse()
                .map(({ offset, slideIndex, slide }) => {
                  const isTop = offset === 0;
                  const target = STACK_TRANSFORMS[offset] || STACK_TRANSFORMS[2];
                  const hasCaption = Boolean(slide.tag || slide.title);

                  return (
                    <motion.div
                      key={slide.id || `${slide.src}-${slideIndex}`}
                      style={{
                        zIndex: target.zIndex,
                        rotateX: isTop && !prefersReducedMotion ? rotateX : 0,
                        rotateY: isTop && !prefersReducedMotion ? rotateY : 0,
                        transformStyle: "preserve-3d",
                      }}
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
                      className="absolute inset-0 rounded-[28px] sm:rounded-[34px] overflow-hidden ring-4 ring-white shadow-2xl shadow-gray-900/15 bg-gray-100 select-none pointer-events-none"
                    >
                      <img
                        src={slide.src}
                        alt={slide.alt}
                        draggable={false}
                        className="w-full h-full object-cover"
                      />

                      {/* Subtle Bottom Caption Overlay */}
                      {(hasCaption || total > 1) && (
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent pt-16 pb-5 px-5 sm:px-6 flex items-end justify-between gap-4">
                          <div className="space-y-1.5 min-w-0">
                            {slide.tag && (
                              <span className="inline-block rounded-full bg-pink-600/90 backdrop-blur-md px-3 py-0.5 text-[11px] font-poppins font-semibold tracking-wide text-white shadow-sm">
                                {slide.tag}
                              </span>
                            )}
                            {slide.title && (
                              <p className="font-playfair text-lg sm:text-xl font-medium text-white truncate drop-shadow-sm">
                                {slide.title}
                              </p>
                            )}
                          </div>

                          {total > 1 && (
                            <span className="font-poppins text-xs font-semibold text-white/90 bg-white/15 backdrop-blur-md px-2.5 py-1 rounded-full shrink-0 border border-white/20">
                              {String(slideIndex + 1).padStart(2, "0")} /{" "}
                              {String(total).padStart(2, "0")}
                            </span>
                          )}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
