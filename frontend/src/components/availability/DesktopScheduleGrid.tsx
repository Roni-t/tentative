import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { formatDayName, formatDateSub } from '../../utils/format';
import { ScheduleGridProps } from './types';

// The grid for a mouse: press and drag to paint every box the cursor passes over.
// It only listens for mouse events. A tap on a touchscreen laptop also sends one mouse event, so it
// still toggles once. (Listening for touch as well made one tap toggle twice.)
export const DesktopScheduleGrid: React.FC<ScheduleGridProps> = ({ candidateDates, timeRows, keyAt, selected, onChange }) => {
  const isMouseDownRef = useRef(false);
  const dragModeRef = useRef<'add' | 'remove'>('add');

  const paint = (slotIso: string) => {
    const next = new Set(selected);
    if (dragModeRef.current === 'add') {
      next.add(slotIso);
    } else {
      next.delete(slotIso);
    }
    onChange(next);
  };

  const handleSlotMouseDown = (slotIso: string) => {
    isMouseDownRef.current = true;
    // Starting on a painted box erases, starting on an empty one paints
    dragModeRef.current = selected.has(slotIso) ? 'remove' : 'add';
    paint(slotIso);
  };

  const handleSlotMouseEnter = (slotIso: string) => {
    if (isMouseDownRef.current) paint(slotIso);
  };

  useEffect(() => {
    const handleMouseUp = () => {
      isMouseDownRef.current = false;
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  return (
    /* University Timetable Grid Style (Course Planner layout) */
    <div className="overflow-x-auto pb-4 custom-scrollbar rounded-2xl border border-zinc-800 bg-black shadow-2xl">
      <div className="min-w-max w-full">
        {/* Header Bar Across All Days (Matches Collegiate Schedule Banner) */}
        <div className="flex items-stretch bg-zinc-900/90 border-b border-zinc-700/80 sticky top-0 z-20">
          {/* Corner time header */}
          <div className="w-16 sm:w-20 shrink-0 p-3 text-right text-[11px] font-bold text-zinc-400 uppercase tracking-wider border-r border-zinc-800 flex items-center justify-end">
            Time
          </div>

          {/* Day columns headers */}
          {candidateDates.map((dateStr) => (
            <div
              key={dateStr}
              className="flex-1 min-w-[5.5rem] py-3 px-3 text-center border-r border-zinc-800 last:border-r-0 flex flex-col items-center justify-center"
            >
              <span className="text-xs sm:text-sm font-bold text-white tracking-wide uppercase">
                {formatDayName(dateStr)}
              </span>
              <span className="text-[10px] text-zinc-400 font-mono mt-0.5">{formatDateSub(dateStr)}</span>
            </div>
          ))}
        </div>

        {/* Time Rows Matrix */}
        <div className="flex flex-col">
          {timeRows.map(({ hour, minute, label, isTopHour }, row) => {
            const hourLabel = label.split(' ')[0];
            const ampm = label.split(' ')[1] || '';

            return (
              <div
                key={`${hour}:${minute}`}
                className={`flex items-stretch ${
                  isTopHour ? 'border-t border-zinc-800 bg-zinc-950/40' : 'border-t border-zinc-900/70 bg-black'
                }`}
              >
                {/* Left-hand Time Gutter (Hours & Sub-intervals) */}
                <div className="w-16 sm:w-20 shrink-0 pr-3 py-1.5 text-right border-r border-zinc-800/80 flex items-center justify-end">
                  <span
                    className={`font-mono text-[11px] ${
                      isTopHour ? 'font-bold text-white' : 'font-normal text-zinc-500'
                    }`}
                  >
                    {isTopHour ? `${hourLabel} ${ampm}` : `${minute}m`}
                  </span>
                </div>

                {/* Day Slots (Course Block Card Style) */}
                {candidateDates.map((dateStr, day) => {
                  const startIso = keyAt(day, row);
                  const isSelected = selected.has(startIso);

                  return (
                    <div
                      key={startIso}
                      data-slot-iso={startIso}
                      onMouseDown={() => handleSlotMouseDown(startIso)}
                      onMouseEnter={() => handleSlotMouseEnter(startIso)}
                      className={`flex-1 min-w-[5.5rem] h-8 sm:h-9 px-1.5 py-0.5 border-r border-zinc-800/80 last:border-r-0 cursor-pointer transition-colors duration-100 flex items-center ${
                        isSelected ? 'text-white' : 'hover:bg-zinc-900/60 text-zinc-600'
                      }`}
                    >
                      {isSelected ? (
                        <motion.div
                          initial={{ scale: 0.95 }}
                          animate={{ scale: 1 }}
                          className="w-full h-full rounded-md bg-white text-black font-semibold text-[11px] flex items-center justify-center px-2"
                        >
                          <span className="tracking-tight">Available</span>
                        </motion.div>
                      ) : (
                        <div className="w-full h-full rounded-md border border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.07] hover:border-white/20 transition-colors" />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
