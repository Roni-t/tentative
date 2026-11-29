import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { TimeSlot } from '../types';
import { formatDayName, formatDateSub } from '../utils/format';
import { zonedWallTimeToUtc } from '../utils/zoned';
import { shortTimeLabel } from '../utils/timeLabel';
import { usePaintGrid } from '../utils/usePaintGrid';
import { Check, Clock, CheckSquare, XSquare, Sparkles, Calendar, Sun, Briefcase } from 'lucide-react';

interface AvailabilityGridProps {
  candidateDates: string[];
  dailyStartTime: string;
  dailyEndTime: string;
  slotDurationMinutes: number;
  initialSlots?: TimeSlot[];
  onSlotsChange: (slots: TimeSlot[]) => void;
  timezone?: string;
}

export const AvailabilityGrid: React.FC<AvailabilityGridProps> = ({
  candidateDates,
  dailyStartTime,
  dailyEndTime,
  slotDurationMinutes,
  initialSlots = [],
  onSlotsChange,
  timezone,
}) => {
  // Selected slot start timestamps stored as ISO string keys
  const [selectedSet, setSelectedSet] = useState<Set<string>>(new Set());
  const isTouchScreen = window.matchMedia('(pointer: coarse)').matches;

  // Parse hours
  const [startHour, startMin] = dailyStartTime.split(':').map(Number);
  const [endHour, endMin] = dailyEndTime.split(':').map(Number);

  // Generate grid matrix: dates x timeslots
  const timeIncrements: { hour: number; minute: number; label: string; isTopHour: boolean }[] = [];
  let curHour = startHour;
  let curMin = startMin;
  const endMinutesTotal = endHour * 60 + endMin;

  while (curHour * 60 + curMin < endMinutesTotal) {
    const d = new Date(2026, 0, 1, curHour, curMin);
    const label = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    timeIncrements.push({
      hour: curHour,
      minute: curMin,
      label,
      isTopHour: curMin === 0,
    });

    curMin += slotDurationMinutes;
    if (curMin >= 60) {
      curHour += Math.floor(curMin / 60);
      curMin = curMin % 60;
    }
  }

  // Initialize selected set from props
  useEffect(() => {
    const s = new Set<string>();
    initialSlots.forEach((slot) => {
      s.add(new Date(slot.start_time).toISOString());
    });
    setSelectedSet(s);
  }, [initialSlots]);

  const getSlotIso = (dateStr: string, hour: number, minute: number): { startIso: string; endIso: string } => {
    // The window (for example 12:00) is a wall-clock time in the event's time zone
    const startDt = zonedWallTimeToUtc(dateStr, hour, minute, timezone || Intl.DateTimeFormat().resolvedOptions().timeZone);
    const endDt = new Date(startDt.getTime() + slotDurationMinutes * 60 * 1000);
    return {
      startIso: startDt.toISOString(),
      endIso: endDt.toISOString(),
    };
  };

  const notifyChange = (newSet: Set<string>) => {
    const result: TimeSlot[] = [];
    newSet.forEach((startIso) => {
      const s = new Date(startIso);
      const e = new Date(s.getTime() + slotDurationMinutes * 60 * 1000);
      result.push({
        start_time: s.toISOString(),
        end_time: e.toISOString(),
      });
    });
    onSlotsChange(result);
  };

  // The start time of the slot in a given column (day) and row (time)
  const keyAt = (day: number, row: number) =>
    getSlotIso(candidateDates[day], timeIncrements[row].hour, timeIncrements[row].minute).startIso;

  const update = (next: Set<string>) => {
    setSelectedSet(next);
    notifyChange(next);
  };

  const paint = usePaintGrid({ selected: selectedSet, keyAt, onChange: update });

  // Tapping a day name or a time fills that whole line, or clears it if it is already full
  const toggleLine = (keys: string[]) => {
    const next = new Set(selectedSet);
    const full = keys.every((key) => next.has(key));
    keys.forEach((key) => (full ? next.delete(key) : next.add(key)));
    update(next);
  };

  // Quick Preset Handlers
  const selectAll = () => {
    const next = new Set<string>();
    candidateDates.forEach((dateStr) => {
      timeIncrements.forEach(({ hour, minute }) => {
        const { startIso } = getSlotIso(dateStr, hour, minute);
        next.add(startIso);
      });
    });
    setSelectedSet(next);
    notifyChange(next);
  };

  const clearAll = () => {
    const next = new Set<string>();
    setSelectedSet(next);
    notifyChange(next);
  };

  const applyPresetHours = (startH: number, endH: number) => {
    const next = new Set(selectedSet);
    candidateDates.forEach((dateStr) => {
      timeIncrements.forEach(({ hour, minute }) => {
        if (hour >= startH && hour < endH) {
          const { startIso } = getSlotIso(dateStr, hour, minute);
          next.add(startIso);
        }
      });
    });
    setSelectedSet(next);
    notifyChange(next);
  };

  const totalHours = (selectedSet.size * (slotDurationMinutes / 60)).toFixed(1);

  return (
    <div className="w-full flex flex-col space-y-4 select-none">
      {/* How to use it, plus quick fill buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs glass-panel px-3 sm:px-4 py-3 rounded-2xl border border-zinc-800 bg-zinc-950/80">
        <div className="flex items-start space-x-2.5 text-zinc-300">
          <Calendar className="w-4 h-4 text-white shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {isTouchScreen ? (
              <>
                <span className="font-semibold text-white">Tap</span> a box to mark it, or{' '}
                <span className="font-semibold text-white">hold, then drag</span> to fill a block. Tap a day or time to
                fill the whole line.
              </>
            ) : (
              <>
                <span className="font-semibold text-white">Click and drag</span> to fill a block. Click a day or time
                to fill the whole line.
              </>
            )}
          </p>
        </div>

        {/* Quick Paint Presets */}
        <div className="grid grid-cols-4 sm:flex gap-1.5 w-full sm:w-auto">
          {[
            { label: '9am–5pm', icon: Briefcase, onClick: () => applyPresetHours(9, 17) },
            { label: 'Mornings', icon: Sun, onClick: () => applyPresetHours(8, 12) },
            { label: 'All', icon: CheckSquare, onClick: selectAll },
            { label: 'Clear', icon: XSquare, onClick: clearAll },
          ].map(({ label, icon: Icon, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className="px-1 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-[11px]"
            >
              <Icon className="hidden sm:block w-3 h-3" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* The timetable. On phones the columns are narrow, so a whole week fits on screen. */}
      <div ref={paint.scrollerRef} className="overflow-x-auto custom-scrollbar rounded-2xl border border-zinc-800 bg-black shadow-2xl">
        <div ref={paint.gridRef} className="min-w-max w-full paint-grid">
          {/* Day names */}
          <div className="flex items-stretch bg-zinc-900/90 border-b border-zinc-700/80">
            <div className="w-12 sm:w-20 shrink-0 p-1 sm:p-3 text-right text-[11px] font-bold text-zinc-400 uppercase tracking-wider border-r border-zinc-800 flex items-center justify-end">
              <span className="hidden sm:inline">Time</span>
            </div>

            {candidateDates.map((dateStr, day) => (
              <button
                key={dateStr}
                type="button"
                onClick={() => toggleLine(timeIncrements.map((_, row) => keyAt(day, row)))}
                aria-label={`Mark all of ${formatDayName(dateStr)} ${formatDateSub(dateStr)}`}
                className="flex-1 basis-0 min-w-[2.3rem] sm:min-w-[5.5rem] py-2.5 sm:py-3 sm:px-3 text-center border-r border-zinc-800 last:border-r-0 flex flex-col items-center justify-center hover:bg-white/5 transition-colors cursor-pointer"
              >
                <span className="text-[11px] sm:text-sm font-bold text-white tracking-wide uppercase">
                  <span className="sm:hidden">{formatDayName(dateStr).slice(0, 3)}</span>
                  <span className="hidden sm:inline">{formatDayName(dateStr)}</span>
                </span>
                <span className="text-[11px] sm:text-[10px] text-zinc-400 font-mono mt-0.5">
                  <span className="sm:hidden">{Number(dateStr.slice(8, 10))}</span>
                  <span className="hidden sm:inline">{formatDateSub(dateStr)}</span>
                </span>
              </button>
            ))}
          </div>

          {/* Time rows */}
          <div className="flex flex-col">
            {timeIncrements.map(({ hour, minute, isTopHour }, row) => (
              <div
                key={`${hour}:${minute}`}
                className={`flex items-stretch ${
                  isTopHour ? 'border-t border-zinc-800 bg-zinc-950/40' : 'border-t border-zinc-900/70 bg-black'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleLine(candidateDates.map((_, day) => keyAt(day, row)))}
                  aria-label={`Mark ${shortTimeLabel(hour, minute, true)} on every day`}
                  className="w-12 sm:w-20 shrink-0 pr-1.5 sm:pr-3 border-r border-zinc-800/80 flex items-center justify-end hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <span
                    className={`font-mono text-[11px] whitespace-nowrap ${
                      isTopHour ? 'font-bold text-white' : 'font-normal text-zinc-500'
                    }`}
                  >
                    {shortTimeLabel(hour, minute)}
                  </span>
                </button>

                {candidateDates.map((dateStr, day) => {
                  const startIso = keyAt(day, row);
                  const isSelected = selectedSet.has(startIso);

                  return (
                    <button
                      key={startIso}
                      type="button"
                      data-slot-iso={startIso}
                      aria-pressed={isSelected}
                      aria-label={`${formatDayName(dateStr)} ${shortTimeLabel(hour, minute, true)}`}
                      {...paint.cellProps(day, row)}
                      className="group flex-1 basis-0 min-w-[2.3rem] sm:min-w-[5.5rem] h-10 sm:h-9 px-0.5 sm:px-1.5 py-0.5 border-r border-zinc-800/80 last:border-r-0 cursor-pointer flex items-center"
                    >
                      {/* pointer-events-none keeps the touch on the button. Clearing a box removes what is
                          inside it, and a touch that started on a removed element stops reporting moves. */}
                      {isSelected ? (
                        <span className="pointer-events-none w-full h-full rounded-md bg-white text-black font-semibold text-[11px] flex items-center justify-center">
                          <Check className="sm:hidden w-3.5 h-3.5" />
                          <span className="hidden sm:inline tracking-tight">Available</span>
                        </span>
                      ) : (
                        <span className="pointer-events-none block w-full h-full rounded-md border border-white/[0.08] bg-white/[0.03] group-hover:bg-white/[0.07] group-hover:border-white/20 transition-colors" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Floating Status & Time Window Information */}
      <div className="flex flex-wrap items-center justify-between px-2 text-xs text-zinc-400 gap-2">
        <div className="flex items-center space-x-2">
          <Clock className="w-3.5 h-3.5 text-zinc-500" />
          <span>Active Window: {dailyStartTime} – {dailyEndTime} {timezone ? `(${timezone})` : ''}</span>
        </div>

        <motion.div
          animate={{ scale: selectedSet.size > 0 ? [1, 1.04, 1] : 1 }}
          transition={{ duration: 0.2 }}
          className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-white text-black font-mono font-bold text-xs"
        >
          <Sparkles className="w-3.5 h-3.5 text-black" />
          <span>{selectedSet.size} slots selected ({totalHours} hrs)</span>
        </motion.div>
      </div>
    </div>
  );
};
