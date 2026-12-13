/* Everything the site says about what a package includes is worked out here from the
   package's facts (cameras, minutes, gimbal, gallery, names on the drive). Nothing about
   inclusions is typed by hand anywhere else, so pages cannot contradict each other. */

export type PackageFacts = {
  slug: string;
  name: string;
  priceBirr: number;
  sort: number;
  isPick: boolean;
  cameras: number;
  recordingMaxMin: number;
  episodeMinMin: number;
  episodeMaxMin: number;
  gimbal: boolean;
  gallery: boolean;
  driveWithNames: boolean;
};

export type Icon = "cam" | "clock" | "play" | "mic" | "gimbal" | "gallery" | "drive";

const half = "½";

/** 20000 → "20,000" */
export const birr = (n: number) => n.toLocaleString("en-US");

/** Whole or half hours from 60 minutes up: 60 → "1", 90 → "1½", 120 → "2". Otherwise null. */
const hoursNumber = (min: number): string | null => {
  if (min < 60 || min % 30 !== 0) return null;
  const whole = Math.floor(min / 60);
  return min % 60 ? `${whole}${half}` : String(whole);
};

/** Duration as a noun: 45 → "45 minutes", 60 → "1 hour", 90 → "1½ hours", 120 → "2 hours". */
export const duration = (min: number): string => {
  const h = hoursNumber(min);
  if (h === null) return `${min} ${min === 1 ? "minute" : "minutes"}`;
  return `${h} ${min === 60 ? "hour" : "hours"}`;
};

/** Short form for tight spaces: 45 → "45 min", 90 → "1½ hours". */
export const durationShort = (min: number): string => {
  const h = hoursNumber(min);
  if (h === null) return `${min} min`;
  return `${h} ${min === 60 ? "hour" : "hours"}`;
};

/** Episode length as an adjective: "20–30 minute", "1 hour", "1–1½ hour". */
export const episodeAdj = (p: Pick<PackageFacts, "episodeMinMin" | "episodeMaxMin">): string => {
  const { episodeMinMin: a, episodeMaxMin: b } = p;
  const ha = hoursNumber(a), hb = hoursNumber(b);
  if (ha !== null && hb !== null) return a === b ? `${ha} hour` : `${ha}–${hb} hour`;
  return a === b ? `${a} minute` : `${a}–${b} minute`;
};

/** Episode length for the compare table: "20–30 min", "1 hour", "1–1½ hours". */
export const episodeShort = (p: Pick<PackageFacts, "episodeMinMin" | "episodeMaxMin">): string => {
  const { episodeMinMin: a, episodeMaxMin: b } = p;
  const ha = hoursNumber(a), hb = hoursNumber(b);
  if (ha !== null && hb !== null) {
    if (a === b) return durationShort(a);
    return `${ha}–${hb} hours`;
  }
  return a === b ? `${a} min` : `${a}–${b} min`;
};

const cameraWord = (n: number) => (n === 1 ? "camera" : "cameras");
const numberWord = (n: number) => ["zero", "one", "two", "three"][n] ?? String(n);
const operatorLine = (n: number) => (n === 1 ? "with its own operator" : "each with its own operator");

export type IncludedItem = { icon: Icon; title: string; sub: string };

export const included = (p: PackageFacts): IncludedItem[] => {
  const items: IncludedItem[] = [
    { icon: "cam", title: `${p.cameras} ${cameraWord(p.cameras)}`, sub: operatorLine(p.cameras) },
    { icon: "clock", title: `Up to ${duration(p.recordingMaxMin)}`, sub: "of recording" },
    { icon: "play", title: `${episodeAdj(p)} episode`, sub: "edited for you" },
    { icon: "mic", title: "Professional sound", sub: "studio microphones" },
  ];
  if (p.gimbal) items.push({ icon: "gimbal", title: "Gimbal shots", sub: "for movement" });
  if (p.gallery) items.push({ icon: "gallery", title: "Private gallery", sub: "to share online" });
  items.push({ icon: "drive", title: "Flash drive", sub: p.driveWithNames ? "with your names on it" : "to keep forever" });
  return items;
};

export type Stat = { pre: string; num: number; rest: string; unit: string; label: string };

/** The three big numbers on a package page. Always in minutes so they can count up. */
export const stats = (p: PackageFacts): Stat[] => [
  { pre: "", num: p.cameras, rest: "", unit: cameraWord(p.cameras), label: operatorLine(p.cameras) },
  { pre: "up to ", num: p.recordingMaxMin, rest: "", unit: "min", label: "of recording" },
  {
    pre: "",
    num: p.episodeMinMin,
    rest: p.episodeMaxMin !== p.episodeMinMin ? `–${p.episodeMaxMin}` : "",
    unit: "min",
    label: "edited episode",
  },
];

/** The line under a package in the booking sheet. */
export const bookingLine = (p: PackageFacts): string =>
  [`${p.cameras} ${cameraWord(p.cameras)}`, `${episodeAdj(p)} episode`, p.gallery && "gallery", p.gimbal && "gimbal shots"]
    .filter(Boolean)
    .join(" · ");

/** "Your day" — what happens on the wedding day. */
export const dayText = (p: PackageFacts): string => {
  const how = p.cameras === 1 ? "filmed on one camera" : p.cameras === 2 ? "filmed from two angles" : `with ${numberWord(p.cameras)} cameras`;
  const gimbal = p.gimbal ? (p.cameras >= 3 ? " and gimbal shots" : ", plus gimbal shots") : "";
  return `Up to ${duration(p.recordingMaxMin)} of conversations, ${how}${gimbal}.`;
};

/** "Your day" — what the couple receives afterwards. */
export const afterText = (p: PackageFacts): string =>
  `Your ${episodeAdj(p)} episode, ${p.gallery ? "in a private gallery and on a flash drive" : "on a flash drive"}${p.driveWithNames ? " with your names" : ""}.`;

const bySort = (all: PackageFacts[]) => [...all].sort((a, b) => a.sort - b.sort);

/** What this package leaves out, and which package to look at instead. */
export const notIncluded = (p: PackageFacts, all: PackageFacts[]): { text: string; see?: { name: string; slug: string } } => {
  const sorted = bySort(all);
  const parts: { phrase: (first: boolean) => string; pkg: PackageFacts }[] = [];
  const galleryPkg = sorted.find((q) => q.gallery);
  if (!p.gallery && galleryPkg)
    parts.push({ phrase: (first) => `${first ? "The" : "the"} private online gallery starts with ${galleryPkg.name}`, pkg: galleryPkg });
  const gimbalPkg = sorted.find((q) => q.gimbal);
  if (!p.gimbal && gimbalPkg)
    parts.push({ phrase: (first) => `${first ? "Gimbal" : "gimbal"} shots come with ${gimbalPkg.name}`, pkg: gimbalPkg });
  if (!parts.length) return { text: "Everything Norey offers, in one package." };
  const text = parts.map((x, i) => x.phrase(i === 0)).join(", and ") + ".";
  return { text, see: { name: parts[0].pkg.name, slug: parts[0].pkg.slug } };
};

export type CompareCell = { icon?: Icon; count?: number; title?: string; sub?: string } | null;
export type CompareRow = { label: string; cells: CompareCell[] };

/** Rows of the compare table, one cell per package (null = not included). */
export const compareRows = (all: PackageFacts[]): CompareRow[] => {
  const ps = bySort(all);
  return [
    { label: "Cameras", cells: ps.map((p) => ({ icon: "cam", count: p.cameras, title: `${p.cameras} ${cameraWord(p.cameras)}`, sub: p.cameras === 1 ? "with operator" : "with operators" })) },
    { label: "Recording", cells: ps.map((p) => ({ icon: "clock", title: `Up to ${durationShort(p.recordingMaxMin)}`, sub: "of recording" })) },
    { label: "Episode", cells: ps.map((p) => ({ icon: "play", title: episodeShort(p), sub: "edited episode" })) },
    { label: "Sound", cells: ps.map(() => ({ icon: "mic", title: "Professional sound" })) },
    { label: "Gimbal shots", cells: ps.map((p) => (p.gimbal ? { icon: "gimbal", title: "Gimbal shots", sub: "for movement" } : null)) },
    { label: "Online gallery", cells: ps.map((p) => (p.gallery ? { icon: "gallery", title: "Private gallery", sub: "to share online" } : null)) },
    { label: "Flash drive", cells: ps.map((p) => ({ icon: "drive", title: "Flash drive", sub: p.driveWithNames ? "with your names" : undefined })) },
  ];
};

/** Names joined for prose: ["Hubii"] → "Hubii", ["Hubii","Labata"] → "Hubii and Labata". */
export const joinNames = (names: string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/* Site text may mention packages. These placeholders are filled from the live package
   facts so the words follow any change Yeron makes in the admin. */
export const TEXT_TOKENS = {
  "{recordingRange}": "shortest to longest recording time, e.g. “45 minutes to 2 hours”",
  "{galleryPackages}": "packages with a private gallery, e.g. “Hubii and Labata”",
  "{namesPackages}": "packages whose flash drive carries the couple's names, e.g. “Labata”",
} as const;

export const fillTokens = (text: string, all: PackageFacts[]): string => {
  const ps = bySort(all);
  if (!ps.length) return text;
  const recs = ps.map((p) => p.recordingMaxMin);
  const lo = Math.min(...recs), hi = Math.max(...recs);
  const range = lo === hi ? duration(lo) : `${duration(lo)} to ${duration(hi)}`;
  return text
    .replaceAll("{recordingRange}", range)
    .replaceAll("{galleryPackages}", joinNames(ps.filter((p) => p.gallery).map((p) => p.name)))
    .replaceAll("{namesPackages}", joinNames(ps.filter((p) => p.driveWithNames).map((p) => p.name)));
};
