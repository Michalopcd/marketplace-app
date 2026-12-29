/**
 * Static HOME copy and imagery from the Figma Make design.
 *
 * NOTE: the community figures (48 tys., 2,4 mln) and the hero photo are
 * placeholder marketing content from the design – confirm them before launch.
 */

export const HERO = {
  eyebrow: "Moda w dobrym obiegu",
  titleLead: "Daj rzeczom",
  titleAccent: "drugie życie",
  description:
    "Znajdź wyjątkowe ubrania z drugiej ręki lub zrób miejsce w swojej szafie. Dobre rzeczy zasługują na więcej niż jeden sezon.",
  primaryCta: "Odkrywaj perełki",
  secondaryCta: "Zacznij sprzedawać",
  image: {
    // One photo in four widths, source: docs/image-credits.md. index.html preloads it with the
    // same list (Issues #79 and #84). AVIF only: every browser that Tailwind 4 supports shows
    // it, and a <picture> with a fallback made Safari's engine download both files.
    src: "/images/home/hero-720.avif",
    srcSet: [480, 720, 1080, 1440]
      .map((width) => `/images/home/hero-${width}.avif ${width}w`)
      .join(", "),
    // The photo's real width in the layout of HomeHero, so no larger file is fetched.
    sizes:
      "(min-width: 1376px) 689px, (min-width: 768px) calc(54.5vw - 61px), calc(100vw - 32px)",
    width: 1440,
    height: 2160,
    alt: "Starannie wybrane ubrania wiszące w jasnym studio",
  },
  badge: { lead: "Lepszy wybór", accent: "dla planety" },
  proof: {
    avatars: [
      { initial: "A", className: "bg-[#c69374]" },
      { initial: "K", className: "bg-[#6c826d]" },
      { initial: "M", className: "bg-[#9a765f]" },
    ],
    figure: "48 tys.",
    text: "osób daje rzeczom drugie życie",
  },
} as const;

export const CATEGORIES_SECTION = {
  eyebrow: "Znajdź swój styl",
  title: "Przeglądaj kategorie",
  action: "Zobacz wszystkie",
} as const;

export const FEATURED_SECTION = {
  eyebrow: "Wybrane dla Ciebie",
  title: "Świeżo dodane",
  action: "Zobacz więcej",
  emptyTitle: "Jeszcze nic tu nie ma",
  emptyDescription:
    "Nowe perełki pojawią się wkrótce. Zajrzyj do nas niedługo.",
} as const;

export const MISSION = {
  eyebrow: "Moda w drugim obiegu",
  titleLines: ["Moda może krążyć.", "I dobrze jej to robi."],
  description:
    "Kupując z drugiej ręki, wybierasz swój styl bez dokładania planecie ciężaru. Każda transakcja to realna oszczędność zasobów.",
  highlight: "Dobre rzeczy zasługują na drugą szansę.",
  highlightDescription:
    "Sprzedawaj to, czego już nie nosisz, i odkrywaj rzeczy, które mogą stać się Twoimi ulubionymi.",
} as const;
