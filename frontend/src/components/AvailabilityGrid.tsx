import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { TimeSlot } from '../types';
import { zonedWallTimeToUtc } from '../utils/zoned';
import { DesktopScheduleGrid } from './availability/DesktopScheduleGrid';
import { TouchScheduleGrid } from './availability/TouchScheduleGrid';
import { Clock, CheckSquare, XSquare, Sparkles, Calendar, Sun, Briefcase } from 'lucide-react';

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

  const ScheduleGrid = isTouchScreen ? TouchScheduleGrid : DesktopScheduleGrid;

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
        {isTouchScreen ? (
          <div className="flex items-start space-x-2.5 text-zinc-300">
            <Calendar className="w-4 h-4 text-white shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <span className="font-semibold text-white">Tap</span> a box to mark it, or{' '}
              <span className="font-semibold text-white">hold, then drag</span> to fill a block. Tap a day or time to
              fill the whole line.
            </p>
          </div>
        ) : (
          <div className="flex items-center space-x-2.5 text-zinc-300">
            <Calendar className="w-4 h-4 text-white" />
            <span className="font-semibold text-white">Weekly Schedule Grid</span>
            <span className="text-zinc-500 hidden sm:inline">· Click & drag to paint free blocks</span>
          </div>
        )}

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
              className={`px-1 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-[11px] ${
                label === 'Clear' ? 'text-zinc-400 hover:text-red-400' : 'text-zinc-200 hover:text-white'
              }`}
            >
              <Icon className="hidden sm:block w-3 h-3" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Touch screens and mice each get the grid that works best for them */}
      <ScheduleGrid
        candidateDates={candidateDates}
        timeRows={timeIncrements}
        keyAt={keyAt}
        selected={selectedSet}
        onChange={update}
      />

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
