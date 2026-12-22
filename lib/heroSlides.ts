export interface HeroSlide {
  id?: string;
  src: string;
  alt: string;
  tag: string;
  title: string;
}

export const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: "default-1",
    src: "https://media.rotaractsusl.org/Projects/inception26/216-whatsapp-image-2026-10-27-at-7-15-31-pm-2.jpg",
    alt: "INCEPTION’26 3rd Installation Ceremony",
    tag: "INCEPTION’26",
    title: "3rd Installation Ceremony",
  },
  {
    id: "default-2",
    src: "https://media.rotaractsusl.org/Projects/inception26/001-mg-0008-enhanced-nr.jpg",
    alt: "New Leadership and Board Badges for RI Year 2026–27",
    tag: "RI Year 2026–27",
    title: "New Leadership & Board Badges",
  },
  {
    id: "default-3",
    src: "https://media.rotaractsusl.org/Projects/inception26/016-mg-0050-enhanced-nr.jpg",
    alt: "Lighting the Ceremonial Oil Lamp at INCEPTION’26",
    tag: "Tradition",
    title: "Lighting the Ceremonial Oil Lamp",
  },
  {
    id: "default-4",
    src: "https://media.rotaractsusl.org/Projects/inception26/046-mg-0096-enhanced-nr.jpg",
    alt: "Honoring Dedicated Service at INCEPTION’26",
    tag: "Recognition",
    title: "Honoring Dedicated Service",
  },
  {
    id: "default-5",
    src: "/assets/hero-image1.png",
    alt: "Rotaract Community at Sabaragamuwa University of Sri Lanka",
    tag: "Fellowship",
    title: "Rotaract Community at SUSL",
  },
];
