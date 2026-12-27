import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import {
  ASSAMESE_WEEKDAYS,
  buildAssameseMonthGrid,
  buildEnglishMonthGrid,
  getDualCalendarForIstDate,
  getDualCalendarNow,
  getIstParts,
  getUpcomingFestivals,
  toAssameseDigits,
  type DualCalendarDate,
} from '../lib/assameseCalendar.ts';

interface CalendarViewProps {
  onAskBitu: (prompt: string) => void;
}

type ViewMode = 'english' | 'assamese';

export const CalendarView: React.FC<CalendarViewProps> = ({ onAskBitu }) => {
  const [now, setNow] = useState<DualCalendarDate>(() => getDualCalendarNow());
  const [mode, setMode] = useState<ViewMode>('english');

  const initialIst = useMemo(() => getIstParts(), []);
  const initialDual = useMemo(() => getDualCalendarNow(), []);

  // English calendar navigation state
  const [engYear, setEngYear] = useState(initialIst.year);
  const [engMonth, setEngMonth] = useState(initialIst.month); // 1..12

  // Assamese calendar navigation state
  const [asBhYear, setAsBhYear] = useState(initialDual.assamese.bhaskarabdaYear);
  const [asMonthIdx, setAsMonthIdx] = useState(initialDual.assamese.monthIndex); // 0..11

  const [selectedDate, setSelectedDate] = useState<DualCalendarDate>(initialDual);

  // Live 1-second dual clock in IST (Asia/Kolkata)
  useEffect(() => {
    const id = setInterval(() => {
      setNow(getDualCalendarNow());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const englishGrid = useMemo(() => buildEnglishMonthGrid(engYear, engMonth), [engYear, engMonth]);
  const assameseGrid = useMemo(
    () => buildAssameseMonthGrid(asBhYear, asMonthIdx),
    [asBhYear, asMonthIdx]
  );

  const upcomingFestivals = useMemo(() => getUpcomingFestivals(new Date(), 8), [now.gregorian.day]);

  const handlePrevMonth = () => {
    if (mode === 'english') {
      if (engMonth === 1) {
        setEngMonth(12);
        setEngYear((y) => y - 1);
      } else {
        setEngMonth((m) => m - 1);
      }
    } else {
      if (asMonthIdx === 0) {
        setAsMonthIdx(11);
        setAsBhYear((y) => y - 1);
      } else {
        setAsMonthIdx((m) => m - 1);
      }
    }
  };

  const handleNextMonth = () => {
    if (mode === 'english') {
      if (engMonth === 12) {
        setEngMonth(1);
        setEngYear((y) => y + 1);
      } else {
        setEngMonth((m) => m + 1);
      }
    } else {
      if (asMonthIdx === 11) {
        setAsMonthIdx(0);
        setAsBhYear((y) => y + 1);
      } else {
        setAsMonthIdx((m) => m + 1);
      }
    }
  };

  const handleJumpToday = () => {
    const current = getDualCalendarNow();
    setNow(current);
    setEngYear(current.gregorian.year);
    setEngMonth(current.gregorian.month);
    setAsBhYear(current.assamese.bhaskarabdaYear);
    setAsMonthIdx(current.assamese.monthIndex);
    setSelectedDate(current);
  };

  const handleSwitchMode = (next: ViewMode) => {
    if (next === mode) return;
    if (next === 'assamese') {
      setAsBhYear(selectedDate.assamese.bhaskarabdaYear);
      setAsMonthIdx(selectedDate.assamese.monthIndex);
    } else {
      setEngYear(selectedDate.gregorian.year);
      setEngMonth(selectedDate.gregorian.month);
    }
    setMode(next);
  };

  const activeDays = mode === 'english' ? englishGrid.days : assameseGrid.days;
  const activeLeadingEmpty =
    mode === 'english' ? englishGrid.leadingEmpty : assameseGrid.leadingEmpty;

  const isSelected = (d: DualCalendarDate) =>
    d.gregorian.year === selectedDate.gregorian.year &&
    d.gregorian.month === selectedDate.gregorian.month &&
    d.gregorian.day === selectedDate.gregorian.day;

  const handleSelectDay = (d: DualCalendarDate) => {
    const refreshed =
      d.isToday
        ? getDualCalendarNow()
        : getDualCalendarForIstDate(d.gregorian.year, d.gregorian.month, d.gregorian.day);
    refreshed.isToday = d.isToday;
    setSelectedDate(refreshed);
  };

  return (
    <div className="h-full overflow-y-auto mesh-scroll px-4 sm:px-6 lg:px-10 py-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              English &amp; Assamese Calendar
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Live dual date and time (IST · Asia/Kolkata) using the Gregorian and Assamese
              পঞ্জিকা (Bhaskarabda) solar calendars.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onAskBitu('What is the current date and time in both English and Assamese calendars?')
            }
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3.5 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Ask Bitu about today
          </button>
        </div>

        {/* Live dual clock strip */}
        <section className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920]">
          {/* English / Gregorian live card */}
          <div className="p-5 sm:p-6 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>English (Gregorian)</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock className="h-3.5 w-3.5" />
                IST
              </span>
            </div>
            <div
              className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {now.gregorian.formatted}
            </div>
            <div className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-[#0F766E] dark:text-teal-400">
              {now.gregorian.time12}
            </div>
            <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">
              {now.assamese.periodEnglish} · Season: {now.assamese.rituEnglish}
            </div>
          </div>

          {/* Assamese / Bhaskarabda live card */}
          <div className="p-5 sm:p-6 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>অসমীয়া পঞ্জিকা (Assamese Calendar)</span>
              <span className="tabular-nums">
                {now.assamese.sakaAssamese} শকাব্দ
              </span>
            </div>
            <div
              className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {now.assamese.formatted}
            </div>
            <div className="text-2xl sm:text-3xl font-semibold tabular-nums text-[#0F766E] dark:text-teal-400">
              {now.assamese.timeAssamese}
            </div>
            <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">
              {now.assamese.romanFormatted} · {now.assamese.rituAssamese} ঋতু ({now.assamese.rituRoman})
            </div>
          </div>
        </section>

        {/* Calendar Grid + Day Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 items-start">
          {/* Interactive Month Grid */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] overflow-hidden">
            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-4">
              <div className="min-w-0">
                {mode === 'english' ? (
                  <>
                    <h2
                      className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {englishGrid.monthName} {englishGrid.year}
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {englishGrid.assameseSpanLabel} · {englishGrid.assameseSpanRoman}
                    </div>
                  </>
                ) : (
                  <>
                    <h2
                      className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {assameseGrid.monthInfo.assamese}{' '}
                      {toAssameseDigits(assameseGrid.bhaskarabdaYear)} ভাস্কৰাব্দ
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {assameseGrid.monthInfo.roman} {assameseGrid.bhaskarabdaYear} ·{' '}
                      {assameseGrid.englishSpanLabel}
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('english')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      mode === 'english'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('assamese')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      mode === 'assamese'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    অসমীয়া
                  </button>
                </div>

                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Previous month"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Next month"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40">
              {ASSAMESE_WEEKDAYS.map((wd) => (
                <div
                  key={wd.english}
                  className="px-1 py-2 text-center text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  <div>{wd.english.slice(0, 3)}</div>
                  <div className="hidden sm:block text-[10px] text-slate-400 dark:text-slate-500 truncate">
                    {wd.assamese}
                  </div>
                </div>
              ))}
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-px bg-slate-100 dark:bg-slate-800/70">
              {Array.from({ length: activeLeadingEmpty }).map((_, i) => (
                <div
                  key={`empty-${i}`}
                  className="min-h-[60px] sm:min-h-[76px] bg-slate-50/60 dark:bg-[#0F141A]"
                />
              ))}

              {activeDays.map((day) => {
                const selected = isSelected(day);
                const hasBihu = day.festivals.some((f) => f.isBihu);
                const hasFest = day.festivals.length > 0;
                const isFirstAsDay = day.assamese.day === 1;
                const isFirstEngDay = day.gregorian.day === 1;

                return (
                  <button
                    key={`${day.gregorian.year}-${day.gregorian.month}-${day.gregorian.day}`}
                    type="button"
                    onClick={() => handleSelectDay(day)}
                    className={`relative flex min-h-[60px] sm:min-h-[76px] flex-col justify-between p-1.5 sm:p-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#0F766E]/10 dark:bg-teal-500/15 ring-1 ring-inset ring-[#0F766E]'
                        : day.isToday
                        ? 'bg-teal-50/50 dark:bg-teal-950/30'
                        : 'bg-white dark:bg-[#131920] hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span
                        className={`text-sm sm:text-base font-semibold leading-none tabular-nums ${
                          day.isToday
                            ? 'text-[#0F766E] dark:text-teal-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {mode === 'english' ? day.gregorian.day : day.assamese.dayAssamese}
                      </span>
                      {hasFest && (
                        <span
                          title={day.festivals.map((f) => f.english).join(', ')}
                          className={`h-1.5 w-1.5 rounded-full shrink-0 mt-0.5 ${
                            hasBihu ? 'bg-amber-500' : 'bg-[#0F766E] dark:bg-teal-400'
                          }`}
                        />
                      )}
                    </div>

                    <div className="space-y-0.5">
                      <div className="text-[11px] sm:text-xs leading-tight text-slate-600 dark:text-slate-400 tabular-nums truncate">
                        {mode === 'english'
                          ? isFirstAsDay
                            ? `${day.assamese.dayAssamese} ${day.assamese.monthName}`
                            : day.assamese.dayAssamese
                          : isFirstEngDay
                          ? `${day.gregorian.day} ${day.gregorian.monthName.slice(0, 3)}`
                          : day.gregorian.day}
                      </div>
                      {day.festivals[0] && (
                        <div className="hidden sm:block truncate text-[10px] font-medium text-amber-700 dark:text-amber-300">
                          {day.festivals[0].isBihu
                            ? day.festivals[0].assamese.split(' ')[0] + ' বিহু'
                            : day.festivals[0].english.split(' ')[0]}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Selected Day Inspector */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-5 space-y-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {selectedDate.isToday ? 'Selected day · Today' : 'Selected day'}
              </div>

              <div className="space-y-1">
                <div
                  className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {selectedDate.gregorian.formatted}
                </div>
                <div className="text-base font-medium text-[#0F766E] dark:text-teal-400">
                  {selectedDate.assamese.formatted}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedDate.assamese.romanFormatted}
                </div>
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Bhaskarabda</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                    {selectedDate.assamese.bhaskarabdaAssamese} ({selectedDate.assamese.bhaskarabdaYear})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Saka Era (শকাব্দ)</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                    {selectedDate.assamese.sakaAssamese} ({selectedDate.assamese.sakaYear})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Season (ঋতু)</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {selectedDate.assamese.rituAssamese} ({selectedDate.assamese.rituEnglish})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Weekday</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">
                    {selectedDate.assamese.weekdayAssamese} · {selectedDate.gregorian.weekday}
                  </dd>
                </div>
              </dl>

              {selectedDate.festivals.length > 0 && (
                <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    Observance
                  </div>
                  {selectedDate.festivals.map((f) => (
                    <div key={f.english} className="text-xs text-slate-700 dark:text-slate-300">
                      <div className="font-medium">{f.assamese}</div>
                      <div className="text-slate-500 dark:text-slate-400">{f.english}</div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  onAskBitu(
                    `Tell me about ${selectedDate.gregorian.formatted} (${selectedDate.assamese.formatted}) in Assamese and English.`
                  )
                }
                className="flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Ask Bitu about this date
              </button>
            </div>

            {/* Upcoming Bihu & key dates */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-5 space-y-3">
              <h3
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Upcoming Bihu &amp; key dates
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingFestivals.map((d) => {
                  const primary = d.festivals[0];
                  return (
                    <li key={`${d.gregorian.year}-${d.gregorian.month}-${d.gregorian.day}`}>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectDay(d);
                          setEngYear(d.gregorian.year);
                          setEngMonth(d.gregorian.month);
                          setAsBhYear(d.assamese.bhaskarabdaYear);
                          setAsMonthIdx(d.assamese.monthIndex);
                        }}
                        className="w-full py-2.5 text-left hover:opacity-80 transition-opacity cursor-pointer"
                      >
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {primary.assamese}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {d.gregorian.shortFormatted} · {d.assamese.shortFormatted}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="pt-1 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
                Calculated from solar longitude in IST (Lahiri ayanamsa). Exact tithi or regional
                panjika observances may vary by ±1 day.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
