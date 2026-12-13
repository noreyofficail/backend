/* Calendar dates as "YYYY-MM-DD" strings in Addis Ababa time (UTC+3 all year, no daylight saving). */
export const TZ = "Africa/Addis_Ababa";
export const MONTHS_AHEAD = 36;

export const todayInAddis = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const ISO_MONTH = /^\d{4}-\d{2}$/;

/** True for a real calendar date (rejects 2027-02-30). */
export const isRealDate = (s: string) => {
  if (!ISO_DATE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

export const addMonths = (isoDate: string, n: number) => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
};

/** First and last day of a "YYYY-MM" month. */
export const monthRange = (month: string): [string, string] => {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
};

/** Weddings can be requested from tomorrow up to MONTHS_AHEAD months out. */
export const isBookableDate = (s: string, today = todayInAddis()) => isRealDate(s) && s > today && s <= addMonths(today, MONTHS_AHEAD);
