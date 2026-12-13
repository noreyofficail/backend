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
  { title: "Her mize goes first.", body: "We sit the bride's closest friend down and ask how it all began. She remembers everything." },
  { title: "Then his mize tells it his way.", body: "Same story, from the other chair, with a few things she left out." },
  { title: "Two chairs. Two mics. Right at your venue.", body: "We bring the studio to the wedding: lights, cameras and sound, set up beside the celebration." },
  { title: "Yours to keep, in their words.", body: "An edited episode and short clips, ready to share with everyone who loves you." },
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
    metaDescription: "A podcast recorded at your wedding, starring the people who love you. Addis Ababa.",
  },
  hero: { title: "Norey Wedding Podcast", tag: "In their words.", intro: "We record a podcast at your wedding, starring the people who love you most.", shots: HERO_SHOTS.map((x) => ({ ...x })), photo: pic("podcast-couple-garden-table.jpg") },
  expand: { text: "Your wedding, told by the people who love you.", photo: pic("guests-habesha-women-celebrating.jpg") },
  voices: {
    items: [
      { who: "Her sister", quote: "She called me at two in the morning to say she'd met him. I told her to go back to sleep.", photo: pic("candid-ethiopian-bride-getting-ready.jpg"), focus: "62% 22%" },
      { who: "His best man", quote: "He practised the proposal on me. Twice. I said yes both times.", photo: pic("candid-groomsmen-laughing.jpg"), focus: "66% 18%" },
      { who: "Her cousin", quote: "At eight years old she told me she'd never get married. I'm keeping this recording.", photo: pic("guests-habesha-women-laughing.jpg"), focus: "78% 40%" },
    ],
  },
  claim: { first: "Photos keep how the day looked.", second: "Norey keeps what your people said." },
  people: {
    eyebrow: "Who sits down",
    title: "The people who know you best.",
    sub: "You choose them. We bring the questions.",
    cards: [
      { who: "Her sister", question: "What did she tell you the night she met him?", photo: pic("candid-ethiopian-bride-getting-ready.jpg") },
      { who: "His best man", question: "When did you know he was serious about her?", photo: pic("candid-groomsmen-laughing.jpg") },
      { who: "The bridesmaids", question: "What's the story she'd never let you tell?", photo: pic("candid-bride-bridesmaid-laughing.jpg") },
      { who: "Childhood friends", question: "What did she want to be when she grew up?", photo: pic("guests-habesha-women-laughing.jpg") },
      { who: "University friends", question: "Who noticed first, you or them?", photo: pic("guests-east-african-wedding-arrival.jpg") },
    ],
  },
  how: {
    eyebrow: "How it works",
    title: "Easy for you. Unforgettable for them.",
    steps: [
      { title: "We plan the questions.", body: "A short call to choose who sits down and what they are asked.", photo: pic("podcast-mic-notebook-detail.jpg") },
      { title: "We set up at your venue.", body: "Cameras and studio microphones in a quiet corner, ready before guests arrive.", photo: pic("podcast-mic-outdoors-lake.jpg") },
      { title: "Your people sit down.", body: "{recordingRange} of easy, unscripted conversation.", photo: pic("podcast-two-women-mics-botanical.jpg") },
      { title: "We edit and deliver.", body: "Your episode, short clips and the full recordings.", photo: pic("candid-bride-joy-reception-bw.jpg") },
    ],
  },
  keep: {
    eyebrow: "What you keep",
    title: "Long after the flowers are gone.",
    episode: { title: "The episode", body: "Every conversation, edited into one film.", photo: pic("podcast-event-interview-handheld-mic.jpg") },
    clips: { title: "Short clips", body: "Ready for Instagram, TikTok and Telegram.", photo: pic("couple-ethiopian-embrace-crown.jpg") },
    sound: { title: "Studio sound", body: "Professional microphones on every voice." },
    gallery: {
      title: "Private gallery",
      body: "One link for family near and far.",
      photos: [pic("detail-ethiopian-bride-henna-hands.jpg"), pic("ceremony-habesha-ring-exchange.jpg"), pic("detail-habesha-hands-rings-gold.jpg")],
    },
    drive: { title: "Your names on it.", body: "{namesPackages} arrives on a flash drive made for the two of you.", sampleNames: "Selam & Dawit" },
  },
  packagesSection: {
    eyebrow: "Packages",
    title: "Pick your story.",
    note: "Prices in Ethiopian birr. Need more time? Additional coverage is available on request.",
  },
  planners: {
    eyebrow: "For wedding planners",
    title: "Give your couples something new.",
    sub: "A storytelling moment for your weddings, and clips that show off your work.",
    perks: [
      { lead: "Something new for your couples.", rest: "A part of the day no other wedding has." },
      { lead: "Clips that show your work.", rest: "Shareable films from the weddings you planned." },
      { lead: "Guests become part of it.", rest: "Families and friends join in, not just watch." },
    ],
    button: "Work with us",
    photo: pic("venue-reception-golden-hour.jpg"),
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
  final: { title: "Let's make your wedding a story worth telling.", body: "The wedding lasts a day. The stories deserve to last forever." },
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
    note: "Prices are in Ethiopian birr. Additional coverage is available on request. Some photos are stand-ins until our own wedding photos are added.",
  },
  booking: {
    dailyCapacity: 1,
    doneMessage: "Yeron will reply on WhatsApp or by phone to confirm your date.",
  },
});
