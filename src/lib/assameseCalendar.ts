// Shared English (Gregorian) + Assamese (Bhaskarabda / অসমীয়া পঞ্জিকা) calendar utility
// Uses sidereal solar longitude (Lahiri ayanamsa) in IST (Asia/Kolkata, UTC+05:30).

export const ASSAMESE_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toAssameseDigits(input: number | string): string {
  return String(input).replace(/\d/g, (d) => ASSAMESE_DIGITS[Number(d)] ?? d);
}

export interface AssameseMonthInfo {
  index: number; // 0 = Bohag (Mesha) ... 11 = Sot (Meena)
  assamese: string;
  roman: string;
  sanskritRashi: string;
  rituAssamese: string;
  rituRoman: string;
  rituEnglish: string;
  bihuName?: string;
  bihuRoman?: string;
}

export const ASSAMESE_MONTHS: AssameseMonthInfo[] = [
  {
    index: 0,
    assamese: "ব'হাগ",
    roman: 'Bohag',
    sanskritRashi: 'Mesha',
    rituAssamese: 'গ্ৰীষ্ম',
    rituRoman: 'Grishmo',
    rituEnglish: 'Summer',
    bihuName: "ব'হাগ বিহু (ৰঙালী বিহু)",
    bihuRoman: 'Bohag Bihu (Rongali Bihu)',
  },
  {
    index: 1,
    assamese: 'জেঠ',
    roman: 'Jeth',
    sanskritRashi: 'Vrishabha',
    rituAssamese: 'গ্ৰীষ্ম',
    rituRoman: 'Grishmo',
    rituEnglish: 'Summer',
  },
  {
    index: 2,
    assamese: 'আহাৰ',
    roman: 'Ahar',
    sanskritRashi: 'Mithuna',
    rituAssamese: 'বৰ্ষা',
    rituRoman: 'Boroxa',
    rituEnglish: 'Monsoon',
  },
  {
    index: 3,
    assamese: 'শাওণ',
    roman: 'Xaon',
    sanskritRashi: 'Karka',
    rituAssamese: 'বৰ্ষা',
    rituRoman: 'Boroxa',
    rituEnglish: 'Monsoon',
  },
  {
    index: 4,
    assamese: 'ভাদ',
    roman: 'Bhada',
    sanskritRashi: 'Simha',
    rituAssamese: 'শৰৎ',
    rituRoman: 'Xorot',
    rituEnglish: 'Autumn',
  },
  {
    index: 5,
    assamese: 'আহিন',
    roman: 'Ahin',
    sanskritRashi: 'Kanya',
    rituAssamese: 'শৰৎ',
    rituRoman: 'Xorot',
    rituEnglish: 'Autumn',
  },
  {
    index: 6,
    assamese: 'কাতি',
    roman: 'Kati',
    sanskritRashi: 'Tula',
    rituAssamese: 'হেমন্ত',
    rituRoman: 'Hemonto',
    rituEnglish: 'Late Autumn',
    bihuName: 'কাতি বিহু (কঙালী বিহু)',
    bihuRoman: 'Kati Bihu (Kongali Bihu)',
  },
  {
    index: 7,
    assamese: 'আঘোণ',
    roman: 'Aghon',
    sanskritRashi: 'Vrishchika',
    rituAssamese: 'হেমন্ত',
    rituRoman: 'Hemonto',
    rituEnglish: 'Late Autumn',
  },
  {
    index: 8,
    assamese: 'পুহ',
    roman: 'Puh',
    sanskritRashi: 'Dhanu',
    rituAssamese: 'শীত',
    rituRoman: 'Xit',
    rituEnglish: 'Winter',
  },
  {
    index: 9,
    assamese: 'মাঘ',
    roman: 'Magh',
    sanskritRashi: 'Makara',
    rituAssamese: 'শীত',
    rituRoman: 'Xit',
    rituEnglish: 'Winter',
    bihuName: 'মাঘ বিহু (ভোগালী বিহু)',
    bihuRoman: 'Magh Bihu (Bhogali Bihu)',
  },
  {
    index: 10,
    assamese: 'ফাগুন',
    roman: 'Phagun',
    sanskritRashi: 'Kumbha',
    rituAssamese: 'বসন্ত',
    rituRoman: 'Boxonto',
    rituEnglish: 'Spring',
  },
  {
    index: 11,
    assamese: "চ'ত",
    roman: 'Sot',
    sanskritRashi: 'Meena',
    rituAssamese: 'বসন্ত',
    rituRoman: 'Boxonto',
    rituEnglish: 'Spring',
  },
];

export const ASSAMESE_WEEKDAYS = [
  { assamese: 'দেওবাৰ', roman: 'Deobar', english: 'Sunday' },
  { assamese: 'সোমবাৰ', roman: 'Xombar', english: 'Monday' },
  { assamese: 'মঙ্গলবাৰ', roman: 'Mongolbar', english: 'Tuesday' },
  { assamese: 'বুধবাৰ', roman: 'Budhbar', english: 'Wednesday' },
  { assamese: 'বৃহস্পতিবাৰ', roman: 'Brihospotibar', english: 'Thursday' },
  { assamese: 'শুক্ৰবাৰ', roman: 'Xukrobar', english: 'Friday' },
  { assamese: 'শনিবাৰ', roman: 'Xonibar', english: 'Saturday' },
] as const;

export const ENGLISH_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

// Julian Day from Unix epoch milliseconds (UTC)
function jdFromEpochMs(ms: number): number {
  return ms / DAY_MS + 2440587.5;
}

// Sidereal solar longitude (Lahiri ayanamsa) in degrees [0, 360)
// Accurate to ~0.01° using Meeus solar equations.
function siderealSunLongitude(epochMs: number): number {
  const jd = jdFromEpochMs(epochMs);
  const T = (jd - 2451545.0) / 36525.0;

  // Mean longitude of the Sun (deg)
  const L0 = normalizeDeg(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  // Mean anomaly of the Sun (deg)
  const M = normalizeDeg(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const Mrad = (M * Math.PI) / 180;

  // Equation of the center
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);

  // Apparent tropical longitude
  const trueLong = L0 + C;
  const omega = ((125.04 - 1934.136 * T) * Math.PI) / 180;
  const apparentLong = trueLong - 0.00569 - 0.00478 * Math.sin(omega);

  // Lahiri (Chitrapaksha) ayanamsa
  const ayanamsa = 23.857083 + (50.290966 / 3600) * (T * 100) + (0.000111 / 3600) * Math.pow(T * 100, 2);

  return normalizeDeg(apparentLong - ayanamsa);
}

// Extract IST civil date parts for a given UTC instant
export interface IstDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 0=Sun..6=Sat
  hour24: number;
  minute: number;
  second: number;
}

export function getIstParts(date: Date = new Date()): IstDateParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour24: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

// Convert IST civil date/time to UTC epoch ms
export function istToUtcMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute, second) - IST_OFFSET_MS;
}

// In Assamese solar panjika, the effective solar month index for a civil day
// is determined at the end of the IST civil day (next day 00:00 IST / sunset cutoff ~23:59 IST):
// if Sankranti occurs before midnight IST, the new month starts the following morning
// (matching Rongali/Bohag Bihu = 1 Bohag on Apr 14/15, Magh Bihu = 1 Magh on Jan 14/15).
function solarMonthAtIstDay(year: number, month: number, day: number): number {
  // Check at 05:30 IST (sunrise) of that civil day — traditional sunrise-based solar calendar rule
  const sampleMs = istToUtcMs(year, month, day, 5, 30, 0);
  return Math.floor(siderealSunLongitude(sampleMs) / 30);
}

function addDaysIst(year: number, month: number, day: number, delta: number): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function getAssamesePeriod(hour24: number): { assamese: string; roman: string; english: string } {
  if (hour24 >= 4 && hour24 < 6) return { assamese: 'পুৱতি', roman: 'Puwoti', english: 'Early morning' };
  if (hour24 >= 6 && hour24 < 12) return { assamese: 'ৰাতিপুৱা', roman: 'Ratipuwa', english: 'Morning' };
  if (hour24 >= 12 && hour24 < 16) return { assamese: 'দুপৰীয়া', roman: 'Duporiya', english: 'Afternoon' };
  if (hour24 >= 16 && hour24 < 18) return { assamese: 'আবেলি', roman: 'Abeli', english: 'Late afternoon' };
  if (hour24 >= 18 && hour24 < 21) return { assamese: 'গধূলি', roman: 'Godhuli', english: 'Evening' };
  return { assamese: 'ৰাতি', roman: 'Rati', english: 'Night' };
}

export interface FestivalInfo {
  assamese: string;
  english: string;
  isBihu?: boolean;
}

export interface DualCalendarDate {
  gregorian: {
    year: number;
    month: number; // 1..12
    day: number;
    monthName: string;
    weekday: string;
    formatted: string; // "Sunday, 27 December 2026"
    shortFormatted: string; // "27 Dec 2026"
    time12: string; // "11:58:24 PM"
    time12Short: string; // "11:58 PM"
  };
  assamese: {
    day: number;
    dayAssamese: string;
    monthIndex: number; // 0..11
    monthName: string;
    monthRoman: string;
    bhaskarabdaYear: number;
    bhaskarabdaAssamese: string;
    sakaYear: number;
    sakaAssamese: string;
    weekdayAssamese: string;
    weekdayRoman: string;
    rituAssamese: string;
    rituRoman: string;
    rituEnglish: string;
    periodAssamese: string;
    periodRoman: string;
    periodEnglish: string;
    timeAssamese: string; // "ৰাতি ১১:৫৮:২৪"
    timeShortAssamese: string; // "ৰাতি ১১:৫৮"
    formatted: string; // "দেওবাৰ, ১২ পুহ ১৪৩৩ ভাস্কৰাব্দ"
    romanFormatted: string; // "Deobar, 12 Puh 1433 Bhaskarabda"
    shortFormatted: string; // "১২ পুহ ১৪৩৩ ভাস্কৰাব্দ"
  };
  festivals: FestivalInfo[];
  isToday?: boolean;
}

function getFestivalsForDate(
  gregMonth: number,
  gregDay: number,
  asMonthIdx: number,
  asDay: number,
  nextDayAsMonthIdx: number
): FestivalInfo[] {
  const list: FestivalInfo[] = [];

  if (asMonthIdx === 0 && asDay === 1) {
    list.push({ assamese: "ব'হাগ বিহু / ৰঙালী বিহু (অসমীয়া নৱবৰ্ষ)", english: 'Bohag Bihu / Rongali Bihu (Assamese New Year)', isBihu: true });
  }
  if (asMonthIdx === 11 && nextDayAsMonthIdx === 0) {
    list.push({ assamese: "গৰু বিহু (চ'তৰ সংক্রান্তি)", english: 'Goru Bihu (Rongali Bihu Eve)', isBihu: true });
  }
  if (asMonthIdx === 6 && asDay === 1) {
    list.push({ assamese: 'কাতি বিহু / কঙালী বিহু', english: 'Kati Bihu / Kongali Bihu', isBihu: true });
  }
  if (asMonthIdx === 8 && nextDayAsMonthIdx === 9) {
    list.push({ assamese: 'মাঘ বিহুৰ উৰুকা', english: 'Magh Bihu Uruka', isBihu: true });
  }
  if (asMonthIdx === 9 && asDay === 1) {
    list.push({ assamese: 'মাঘ বিহু / ভোগালী বিহু', english: 'Magh Bihu / Bhogali Bihu', isBihu: true });
  }

  if (gregMonth === 1 && gregDay === 1) {
    list.push({ assamese: 'ইংৰাজী নৱবৰ্ষ', english: 'New Year’s Day' });
  } else if (gregMonth === 1 && gregDay === 26) {
    list.push({ assamese: 'গণৰাজ্য দিৱস', english: 'Republic Day' });
  } else if (gregMonth === 8 && gregDay === 15) {
    list.push({ assamese: 'স্বাধীনতা দিৱস', english: 'Independence Day' });
  } else if (gregMonth === 10 && gregDay === 2) {
    list.push({ assamese: 'গান্ধী জয়ন্তী', english: 'Gandhi Jayanti' });
  } else if (gregMonth === 12 && gregDay === 25) {
    list.push({ assamese: 'বৰদিন', english: 'Christmas Day' });
  }

  return list;
}

export function getDualCalendarForIstDate(
  year: number,
  month: number,
  day: number,
  hour24 = 12,
  minute = 0,
  second = 0,
  weekdayOverride?: number
): DualCalendarDate {
  const monthIdx = solarMonthAtIstDay(year, month, day);

  // Step backward up to 34 days to find day 1 of the current Assamese solar month
  let asDay = 1;
  for (let back = 1; back <= 34; back++) {
    const prev = addDaysIst(year, month, day, -back);
    if (solarMonthAtIstDay(prev.year, prev.month, prev.day) !== monthIdx) {
      asDay = back;
      break;
    }
  }

  const next = addDaysIst(year, month, day, 1);
  const nextMonthIdx = solarMonthAtIstDay(next.year, next.month, next.day);

  // Bhaskarabda starts on 1 Bohag (monthIdx 0, mid-April).
  // Jan–Mar (and Apr before 1 Bohag) belong to the Bhaskarabda started the previous April.
  const isBeforeNewYear = month < 4 || (month === 4 && monthIdx === 11);
  const bhaskarabdaYear = year - (isBeforeNewYear ? 594 : 593);
  const sakaYear = year - (isBeforeNewYear ? 79 : 78);

  const wd = weekdayOverride ?? new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const wdInfo = ASSAMESE_WEEKDAYS[wd];
  const mInfo = ASSAMESE_MONTHS[monthIdx];
  const engMonthName = ENGLISH_MONTHS[month - 1];
  const engShortMonth = engMonthName.slice(0, 3);

  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const mm = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');
  const time12 = `${h12}:${mm}:${ss} ${ampm}`;
  const time12Short = `${h12}:${mm} ${ampm}`;

  const period = getAssamesePeriod(hour24);
  const asHour = toAssameseDigits(h12);
  const asMin = toAssameseDigits(mm);
  const asSec = toAssameseDigits(ss);

  const dayAs = toAssameseDigits(asDay);
  const bhAs = toAssameseDigits(bhaskarabdaYear);
  const sakaAs = toAssameseDigits(sakaYear);

  const festivals = getFestivalsForDate(month, day, monthIdx, asDay, nextMonthIdx);

  return {
    gregorian: {
      year,
      month,
      day,
      monthName: engMonthName,
      weekday: wdInfo.english,
      formatted: `${wdInfo.english}, ${day} ${engMonthName} ${year}`,
      shortFormatted: `${day} ${engShortMonth} ${year}`,
      time12,
      time12Short,
    },
    assamese: {
      day: asDay,
      dayAssamese: dayAs,
      monthIndex: monthIdx,
      monthName: mInfo.assamese,
      monthRoman: mInfo.roman,
      bhaskarabdaYear,
      bhaskarabdaAssamese: bhAs,
      sakaYear,
      sakaAssamese: sakaAs,
      weekdayAssamese: wdInfo.assamese,
      weekdayRoman: wdInfo.roman,
      rituAssamese: mInfo.rituAssamese,
      rituRoman: mInfo.rituRoman,
      rituEnglish: mInfo.rituEnglish,
      periodAssamese: period.assamese,
      periodRoman: period.roman,
      periodEnglish: period.english,
      timeAssamese: `${period.assamese} ${asHour}:${asMin}:${asSec}`,
      timeShortAssamese: `${period.assamese} ${asHour}:${asMin}`,
      formatted: `${wdInfo.assamese}, ${dayAs} ${mInfo.assamese} ${bhAs} ভাস্কৰাব্দ`,
      romanFormatted: `${wdInfo.roman}, ${asDay} ${mInfo.roman} ${bhaskarabdaYear} Bhaskarabda`,
      shortFormatted: `${dayAs} ${mInfo.assamese} ${bhAs} ভাস্কৰাব্দ`,
    },
    festivals,
  };
}

export function getDualCalendarNow(date: Date = new Date()): DualCalendarDate {
  const ist = getIstParts(date);
  const result = getDualCalendarForIstDate(
    ist.year,
    ist.month,
    ist.day,
    ist.hour24,
    ist.minute,
    ist.second,
    ist.weekday
  );
  result.isToday = true;
  return result;
}

// Return all days of a Gregorian month enriched with Assamese dates
export function buildEnglishMonthGrid(year: number, month: number): {
  year: number;
  month: number;
  monthName: string;
  leadingEmpty: number;
  days: DualCalendarDate[];
  assameseSpanLabel: string;
  assameseSpanRoman: string;
} {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const todayIst = getIstParts();

  const days: DualCalendarDate[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dual = getDualCalendarForIstDate(year, month, d);
    dual.isToday = year === todayIst.year && month === todayIst.month && d === todayIst.day;
    days.push(dual);
  }

  const first = days[0].assamese;
  const last = days[days.length - 1].assamese;
  const assameseSpanLabel =
    first.monthIndex === last.monthIndex
      ? `${first.monthName} ${first.bhaskarabdaAssamese}`
      : first.bhaskarabdaYear === last.bhaskarabdaYear
      ? `${first.monthName} – ${last.monthName} ${last.bhaskarabdaAssamese}`
      : `${first.monthName} ${first.bhaskarabdaAssamese} – ${last.monthName} ${last.bhaskarabdaAssamese}`;

  const assameseSpanRoman =
    first.monthIndex === last.monthIndex
      ? `${first.monthRoman} ${first.bhaskarabdaYear}`
      : first.bhaskarabdaYear === last.bhaskarabdaYear
      ? `${first.monthRoman} – ${last.monthRoman} ${last.bhaskarabdaYear}`
      : `${first.monthRoman} ${first.bhaskarabdaYear} – ${last.monthRoman} ${last.bhaskarabdaYear}`;

  return {
    year,
    month,
    monthName: ENGLISH_MONTHS[month - 1],
    leadingEmpty: firstWeekday,
    days,
    assameseSpanLabel,
    assameseSpanRoman,
  };
}

// Find the exact start IST date for a given Assamese month index and Bhaskarabda year
export function findAssameseMonthStart(bhaskarabdaYear: number, monthIndex: number): { year: number; month: number; day: number } {
  // Approximate Gregorian month start: Bohag(0)->Apr, ..., Puh(8)->Dec, Magh(9)->Jan, Phagun(10)->Feb, Sot(11)->Mar
  const approxGregYear = monthIndex >= 9 ? bhaskarabdaYear + 594 : bhaskarabdaYear + 593;
  const approxGregMonth = ((monthIndex + 3) % 12) + 1;
  // Scan window from day 8 to day 24 of the expected Gregorian month
  for (let d = 8; d <= 24; d++) {
    const dt = addDaysIst(approxGregYear, approxGregMonth, d, 0);
    if (solarMonthAtIstDay(dt.year, dt.month, dt.day) === monthIndex) {
      return dt;
    }
  }
  return { year: approxGregYear, month: approxGregMonth, day: 15 };
}

export function buildAssameseMonthGrid(bhaskarabdaYear: number, monthIndex: number): {
  bhaskarabdaYear: number;
  monthIndex: number;
  monthInfo: AssameseMonthInfo;
  leadingEmpty: number;
  days: DualCalendarDate[];
  englishSpanLabel: string;
} {
  const start = findAssameseMonthStart(bhaskarabdaYear, monthIndex);
  const startWeekday = new Date(Date.UTC(start.year, start.month - 1, start.day)).getUTCDay();
  const todayIst = getIstParts();

  const days: DualCalendarDate[] = [];
  for (let i = 0; i < 34; i++) {
    const cur = addDaysIst(start.year, start.month, start.day, i);
    const mIdx = solarMonthAtIstDay(cur.year, cur.month, cur.day);
    if (i > 0 && mIdx !== monthIndex) break;
    const dual = getDualCalendarForIstDate(cur.year, cur.month, cur.day);
    dual.isToday =
      cur.year === todayIst.year && cur.month === todayIst.month && cur.day === todayIst.day;
    days.push(dual);
  }

  const first = days[0].gregorian;
  const last = days[days.length - 1].gregorian;
  const englishSpanLabel =
    first.year === last.year
      ? `${first.monthName.slice(0, 3)} – ${last.monthName.slice(0, 3)} ${last.year}`
      : `${first.monthName.slice(0, 3)} ${first.year} – ${last.monthName.slice(0, 3)} ${last.year}`;

  return {
    bhaskarabdaYear,
    monthIndex,
    monthInfo: ASSAMESE_MONTHS[monthIndex],
    leadingEmpty: startWeekday,
    days,
    englishSpanLabel,
  };
}

export function getUpcomingFestivals(fromDate: Date = new Date(), count = 6): DualCalendarDate[] {
  const start = getIstParts(fromDate);
  const results: DualCalendarDate[] = [];
  for (let offset = 0; offset <= 370 && results.length < count; offset++) {
    const cur = addDaysIst(start.year, start.month, start.day, offset);
    const dual = getDualCalendarForIstDate(cur.year, cur.month, cur.day);
    if (dual.festivals.length > 0) {
      dual.isToday = offset === 0;
      results.push(dual);
    }
  }
  return results;
}

export function buildDualCalendarPromptContext(date: Date = new Date()): string {
  const now = getDualCalendarNow(date);
  const nextMonthIdx = (now.assamese.monthIndex + 1) % 12;
  const nextBhYear =
    now.assamese.monthIndex === 11 ? now.assamese.bhaskarabdaYear + 1 : now.assamese.bhaskarabdaYear;
  const nextStart = findAssameseMonthStart(nextBhYear, nextMonthIdx);
  const nextStartDual = getDualCalendarForIstDate(nextStart.year, nextStart.month, nextStart.day);
  const upcomingBihus = getUpcomingFestivals(date, 8)
    .filter((d) => d.festivals.some((f) => f.isBihu))
    .slice(0, 4)
    .map(
      (d) =>
        `${d.festivals.find((f) => f.isBihu)?.english} (${d.festivals.find((f) => f.isBihu)?.assamese}): ${d.gregorian.shortFormatted} / ${d.assamese.shortFormatted}`
    );

  return [
    'Current live date & time (IST / Asia/Kolkata — use BOTH calendars whenever asked about date, day, month, year, Bihu, or time):',
    `- English (Gregorian) Calendar: ${now.gregorian.formatted}, ${now.gregorian.time12} IST`,
    `- Assamese Calendar (অসমীয়া পঞ্জিকা): ${now.assamese.formatted} (${now.assamese.romanFormatted})`,
    `- Assamese Time: ${now.assamese.timeAssamese} (${now.assamese.periodRoman})`,
    `- Assamese Season (ঋতু): ${now.assamese.rituAssamese} (${now.assamese.rituRoman} / ${now.assamese.rituEnglish})`,
    `- Saka Era (শকাব্দ): ${now.assamese.sakaAssamese} শকাব্দ (${now.assamese.sakaYear} Saka)`,
    `- Next Assamese month starts: ${nextStartDual.assamese.dayAssamese} ${nextStartDual.assamese.monthName} ${nextStartDual.assamese.bhaskarabdaAssamese} = ${nextStartDual.gregorian.formatted}`,
    ...(now.festivals.length > 0
      ? [`- Today’s observance: ${now.festivals.map((f) => `${f.english} / ${f.assamese}`).join(', ')}`]
      : []),
    ...(upcomingBihus.length > 0 ? [`- Upcoming Bihu dates: ${upcomingBihus.join(' | ')}`] : []),
    '- RULE: Whenever the user asks about the time, date, day, month, year, or calendar (in English, Assamese script, Roman Axomiya, Hindi, or any language), ALWAYS include BOTH the English (Gregorian) calendar date/time AND the Assamese calendar (অসমীয়া পঞ্জিকা / ভাস্কৰাব্দ) date/time in your reply, written in the same language style as the user.',
  ].join('\n');
}
