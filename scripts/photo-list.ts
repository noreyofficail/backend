/* The site's own photos (seed/stock/norey-podcast-*.jpg, from Yeron, 15 Dec 2026) with the alt text a
   screen reader hears, and the stock stand-ins they replace. Shared by seed.ts (an empty database) and
   use-own-photos.ts (a database that still shows the stand-ins). */

export const OWN_PHOTOS: Record<string, string> = {
  "norey-podcast-friends-sage.jpg": "Two friends laughing into podcast microphones at a garden wedding table",
  "norey-podcast-cream-suit.jpg": "A man in a cream suit and a woman in white talking into podcast microphones in a white garden",
  "norey-podcast-two-women-white.jpg": "Two women in white sharing a story at a podcast table with white roses",
  "norey-podcast-ponytail.jpg": "Two guests in white talking into microphones at a glass podcast table",
  "norey-podcast-cape-dress.jpg": "Two women in white dresses smiling at each other over podcast microphones",
  "norey-podcast-four-guests.jpg": "Four guests in cream and white around a podcast table at a garden wedding",
  "norey-podcast-mugs.jpg": "Two women at a podcast table with Wedding Podcast mugs and white flowers",
  "norey-podcast-gold-shawl.jpg": "A guest in a gold-edged shawl laughing with a friend at the podcast table",
  "norey-podcast-garden-guests.jpg": "Two guests talking into microphones while the wedding carries on behind them",
};

/** The package each own photo leads, by slug. */
export const PACKAGE_PHOTOS: Record<string, string> = {
  gubala: "norey-podcast-two-women-white.jpg",
  hubii: "norey-podcast-mugs.jpg",
  labata: "norey-podcast-four-guests.jpg",
};

/** The stock photos the first design used until Norey's own were ready (still in seed/stock, no longer seeded). */
export const STOCK_PHOTOS = [
  "candid-bride-bridesmaid-laughing.jpg",
  "candid-bride-joy-reception-bw.jpg",
  "candid-ethiopian-bride-getting-ready.jpg",
  "candid-groomsmen-laughing.jpg",
  "ceremony-habesha-ring-exchange.jpg",
  "couple-ethiopian-embrace-crown.jpg",
  "couple-habesha-attire-waterfront.jpg",
  "detail-ethiopian-bride-henna-hands.jpg",
  "detail-habesha-hands-rings-gold.jpg",
  "detail-rings-amharic-bible.jpg",
  "guests-east-african-wedding-arrival.jpg",
  "guests-habesha-women-celebrating.jpg",
  "guests-habesha-women-laughing.jpg",
  "mic-women-laughing-vintage.jpg",
  "podcast-event-interview-handheld-mic.jpg",
  "podcast-mic-notebook-detail.jpg",
  "podcast-mic-outdoors-lake.jpg",
  "podcast-two-women-mics-botanical.jpg",
  "podcast-couple-garden-table.jpg",
  "venue-reception-golden-hour.jpg",
];
