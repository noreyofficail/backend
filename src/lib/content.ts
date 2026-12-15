/* Site text: one entry per section. Every value is checked by its schema before it is
   saved from the admin and again when a page reads it, so a bad edit can never break a page.
   Photos are referenced by media id. */
import { z } from "zod";

const photo = z.uuid().nullable();
const text = (max = 160) => z.string().trim().min(1, "Required").max(max);
const optionalText = (max = 160) => z.string().trim().max(max);
const para = (max = 600) => z.string().trim().min(1, "Required").max(max);
const focus = z.string().regex(/^\d{1,3}% \d{1,3}%$/, "Use two percentages, e.g. 50% 30%");
const url = z.union([z.literal(""), z.url({ protocol: /^https$/ })]);

/** The captions over the 3D studio at the top of the home page, in the order the camera moves. */
const HERO_SHOTS = [
  { title: "Untold stories behind the couple.", body: "The love stories, funny memories and unexpected moments, told by the people closest to you." },
  { title: "Childhood stories and friendship moments.", body: "Fun, spontaneous and heartfelt conversations with the bride and groom's closest people." },
  { title: "A unique podcast setup, at your venue.", body: "We bring a unique podcast setup to your wedding venue and invite the people who know you best to share their stories." },
  { title: "Stories, beautifully kept.", body: "A beautifully edited wedding podcast episode capturing the most memorable conversations." },
];

export const contentSchemas = {
  site: z.object({
    metaTitle: text(70),
    metaDescription: text(170),
  }),
  hero: z.object({
    title: text(60),
    tag: text(80),
    // older saved text gets this default
    intro: text(160).default("We record a podcast at your wedding, starring the people who love you most."),
    // one caption per camera move in the 3D studio; older saved text gets these defaults
    shots: z.array(z.object({ title: text(70), body: para(170) })).length(4, "Keep exactly four captions, one per shot").default(() => HERO_SHOTS.map((x) => ({ ...x }))),
    photo,
  }),
  // home, after the 3D story: what Norey is, beside a photo
  story: z.object({ eyebrow: text(40), title: text(90), body: para(400), more: para(400), photo }),
  // home, after the packages: what it gives the couple and the guests, beside a photo
  audiences: z.object({
    eyebrow: text(40),
    couple: z.object({ title: text(40), body: text(160) }),
    guests: z.object({ title: text(40), body: text(160) }),
    photo,
  }),
  expand: z.object({ text: text(120), photo }),
  voices: z.object({
    items: z.array(z.object({ who: text(40), quote: para(220), photo, focus })).min(1).max(6),
  }),
  claim: z.object({ first: text(90), second: text(90) }),
  people: z.object({
    eyebrow: text(40),
    title: text(80),
    sub: text(120),
    cards: z.array(z.object({ who: text(40), question: text(120), photo })).min(3).max(10),
  }),
  how: z.object({
    eyebrow: text(40),
    title: text(80),
    steps: z.array(z.object({ title: text(60), body: para(200), photo })).min(2).max(6),
  }),
  keep: z.object({
    eyebrow: text(40),
    title: text(80),
    episode: z.object({ title: text(40), body: text(120), photo }),
    clips: z.object({ title: text(40), body: text(120), photo }),
    sound: z.object({ title: text(40), body: text(120) }),
    gallery: z.object({ title: text(40), body: text(120), photos: z.array(photo).length(3) }),
    drive: z.object({ title: text(40), body: text(160), sampleNames: text(30) }),
  }),
  packagesSection: z.object({ eyebrow: text(40), title: text(80), note: text(200) }),
  planners: z.object({
    eyebrow: text(40),
    title: text(80),
    sub: text(200),
    perks: z.array(z.object({ lead: text(60), rest: text(160) })).min(1).max(5),
    button: text(30),
    photo,
  }),
  faq: z.object({
    eyebrow: text(40),
    title: text(80),
    items: z.array(z.object({ q: text(120), a: para(800) })).min(1).max(20),
  }),
  final: z.object({ title: text(90), body: text(160) }),
  contact: z.object({
    phone: z.string().regex(/^\+\d{8,15}$/, "International format, e.g. +251941336332"),
    email: z.email(),
    whatsapp: z.string().regex(/^\d{8,15}$/, "Digits only with country code, e.g. 251941336332"),
    instagram: url,
    telegram: url,
    tiktok: url,
    place: text(80),
  }),
  footer: z.object({ note: optionalText(300) }),
  booking: z.object({
    // How many confirmed weddings Yeron can cover on one day.
    dailyCapacity: z.number().int().min(1).max(10),
    doneMessage: text(200),
  }),
} as const;

export type ContentKey = keyof typeof contentSchemas;
export type Content<K extends ContentKey> = z.infer<(typeof contentSchemas)[K]>;
export type AllContent = { [K in ContentKey]: Content<K> };
export const contentKeys = Object.keys(contentSchemas) as ContentKey[];

/** Shows a phone number the way people in Ethiopia write it: +251 94 133 6332. */
export const formatPhone = (e164: string): string => {
  const m = /^\+251(\d{2})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+251 ${m[1]} ${m[2]} ${m[3]}` : e164;
};

/** The approved design's words. `pic` turns a stock photo file name into a media id. */
export const defaultContent = (pic: (file: string) => string | null): AllContent => ({
  site: {
    metaTitle: "Norey · Wedding Podcast by Yeron",
    metaDescription: "A wedding beyond the wedding: a wedding podcast with the voices, memories and laughter of your favorite people. Addis Ababa.",
  },
  hero: { title: "A Wedding Beyond the Wedding.", tag: "The art of wedding storytelling.", intro: "Every wedding holds stories worth telling. We bring together the voices, memories, laughter and emotions of your favorite people.", shots: HERO_SHOTS.map((x) => ({ ...x })), photo: pic("norey-podcast-cream-suit.jpg") },
  story: {
    eyebrow: "Our story",
    title: "More than a celebration. A collection of stories.",
    body: "A wedding is more than a beautiful ceremony, decorations and celebration. It's a collection of love stories, funny memories, unexpected moments and emotions shared by the people closest to the couple.",
    more: "Norey creates a unique wedding podcast experience that brings these stories to life through fun, spontaneous and heartfelt conversations with the bride and groom's closest people.",
    photo: pic("norey-podcast-two-women-white.jpg"),
  },
  audiences: {
    eyebrow: "For couples & guests",
    couple: { title: "For the couple", body: "It's a collection of memories and stories from their favorite people." },
    guests: { title: "For guests", body: "It's an entertaining opportunity to take part in the celebration." },
    photo: pic("norey-podcast-cream-suit.jpg"),
  },
  expand: { text: "Every wedding holds stories worth telling.", photo: pic("norey-podcast-four-guests.jpg") },
  voices: {
    items: [
      { who: "Her sister", quote: "She called me at two in the morning to say she'd met him. I told her to go back to sleep.", photo: pic("norey-podcast-gold-shawl.jpg"), focus: "28% 26%" },
      { who: "His best man", quote: "He practised the proposal on me. Twice. I said yes both times.", photo: pic("norey-podcast-cream-suit.jpg"), focus: "30% 22%" },
      { who: "Her cousin", quote: "At eight years old she told me she'd never get married. I'm keeping this recording.", photo: pic("norey-podcast-ponytail.jpg"), focus: "32% 24%" },
    ],
  },
  claim: { first: "A wedding is more than a celebration.", second: "It's a collection of stories." },
  people: {
    eyebrow: "Who sits down",
    title: "The people who know you best.",
    sub: "The bride and groom's closest people. You choose them, we bring the questions.",
    cards: [
      { who: "Her sister", question: "What did she tell you the night she met him?", photo: pic("norey-podcast-gold-shawl.jpg") },
      { who: "His best man", question: "When did you know he was serious about her?", photo: pic("norey-podcast-cream-suit.jpg") },
      { who: "The bridesmaids", question: "What's the story she'd never let you tell?", photo: pic("norey-podcast-cape-dress.jpg") },
      { who: "Childhood friends", question: "What did she want to be when she grew up?", photo: pic("norey-podcast-friends-sage.jpg") },
      { who: "University friends", question: "Who noticed first, you or them?", photo: pic("norey-podcast-four-guests.jpg") },
    ],
  },
  how: {
    eyebrow: "How it works",
    title: "The experience.",
    steps: [
      { title: "We plan the questions.", body: "A short call to choose who sits down and what they are asked.", photo: pic("norey-podcast-mugs.jpg") },
      { title: "We set up at your venue.", body: "We bring a unique podcast setup to your venue, ready before guests arrive.", photo: pic("norey-podcast-garden-guests.jpg") },
      { title: "Your people sit down.", body: "{recordingRange} of fun, spontaneous and heartfelt conversation.", photo: pic("norey-podcast-two-women-white.jpg") },
      { title: "We edit and deliver.", body: "A professionally produced episode, short clips and the full recordings.", photo: pic("norey-podcast-ponytail.jpg") },
    ],
  },
  keep: {
    eyebrow: "What we deliver",
    title: "Stories, beautifully kept.",
    episode: { title: "The episode", body: "A beautifully edited wedding podcast episode capturing the most memorable conversations.", photo: pic("norey-podcast-four-guests.jpg") },
    clips: { title: "Short clips", body: "Ready for Instagram, TikTok and Telegram.", photo: pic("norey-podcast-cape-dress.jpg") },
    sound: { title: "Audio & video", body: "High-quality recording, professional editing and polished visual presentation." },
    gallery: {
      title: "Private gallery",
      body: "A private branded digital gallery for family near and far.",
      photos: [pic("norey-podcast-friends-sage.jpg"), pic("norey-podcast-cream-suit.jpg"), pic("norey-podcast-garden-guests.jpg")],
    },
    drive: { title: "Your names on it.", body: "Memories to keep forever. {namesPackages} arrives on a flash drive made for the two of you.", sampleNames: "Selam & Dawit" },
  },
  packagesSection: {
    eyebrow: "Pricing",
    title: "Our packages.",
    note: "Prices in Ethiopian birr. Need more time? Additional coverage is available on request.",
  },
  planners: {
    eyebrow: "Why collaborate with us",
    title: "Make every wedding a story worth telling.",
    sub: "Add a unique entertainment experience to the weddings you plan.",
    perks: [
      { lead: "Memories couples keep.", rest: "Give couples a meaningful collection of memories." },
      { lead: "Content worth sharing.", rest: "Create engaging social media content from every wedding." },
      { lead: "Your work, shown.", rest: "Showcase the creativity and effort behind each wedding." },
      { lead: "Guests become part of it.", rest: "Give guests an opportunity to become part of something memorable." },
    ],
    button: "Let's collaborate",
    photo: pic("norey-podcast-garden-guests.jpg"),
  },
  faq: {
    eyebrow: "Questions",
    title: "Good to know.",
    items: [
      { q: "Will it interrupt the celebration?", a: "No. We set up in a quiet corner of the venue and invite people over a few at a time, so the celebration carries on around us." },
      { q: "Do we still need a photographer and videographer?", a: "Yes. They capture how the day looks. We capture what your people say about you. The two work beautifully together." },
      { q: "What if our friends are shy?", a: "Our host keeps it relaxed with warm, easy questions. No speeches and no rehearsed answers, just a conversation." },
      { q: "Can we choose who sits down and what they're asked?", a: "Yes. Before the wedding we plan the guest list and the questions with you, and we can keep some of them a surprise." },
      { q: "How do we receive the episode?", a: "On a flash drive. {galleryPackages} also come with a private online gallery you can share with family abroad." },
      { q: "Can we add more recording time?", a: "Yes, additional coverage is available on request. Tell us when you book." },
    ],
  },
  final: { title: "Let's make every wedding a story worth telling.", body: "The best memories aren't always captured in photographs. Some are found in the stories people tell." },
  contact: {
    phone: "+251941336332",
    email: "yerondhaba@gmail.com",
    whatsapp: "251941336332",
    instagram: "",
    telegram: "",
    tiktok: "",
    place: "Addis Ababa, Ethiopia",
  },
  footer: {
    note: "Because the wedding may last a day, but the stories deserve to last forever. Prices are in Ethiopian birr; additional coverage is available on request.",
  },
  booking: {
    dailyCapacity: 1,
    doneMessage: "Yeron will reply on WhatsApp or by phone to confirm your date.",
  },
});
