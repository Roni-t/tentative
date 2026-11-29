import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { HeatmapResponse, HeatmapSlot } from '../types';
import { formatDateHeading, formatSlotTime, formatSlotRange, formatDayName, formatDateSub } from '../utils/format';
import { Sparkles, Users, UserCheck, UserX, List, Grid as GridIcon, CheckCircle, Calendar, Clock, Info } from 'lucide-react';
import { dateKeyInZone, longDateInZone, shortDateInZone, timeInZone, timeRangeInZone } from '../utils/zoned';

interface HeatmapGridProps {
  heatmap: HeatmapResponse;
  candidateDates: string[];
  timezone: string;
  isHostOrCohost?: boolean;
  onSelectSlot?: (slot: HeatmapSlot) => void;
  selectedSlot?: HeatmapSlot | null;
}

// "9:00 AM" becomes "9 AM" and "9:30 AM" becomes ":30", so the time column fits on a phone
const compactTime = (label: string) => {
  const [time, ampm = ''] = label.split(/\s+/);
  const [hour, minute] = time.split(':');
  return minute === '00' ? `${hour} ${ampm}` : `:${minute}`;
};

export const HeatmapGrid: React.FC<HeatmapGridProps> = ({
  heatmap,
  candidateDates,
  timezone,
  isHostOrCohost = false,
  onSelectSlot,
  selectedSlot: propSelectedSlot,
}) => {
  const [activeSlot, setActiveSlot] = useState<HeatmapSlot | null>(
    propSelectedSlot || heatmap.best_slots[0] || null
  );
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Group slots by date string YYYY-MM-DD
  const slotsByDate: Record<string, HeatmapSlot[]> = {};
  heatmap.slots.forEach((slot) => {
    const dStr = dateKeyInZone(slot.start_time, timezone);
    if (!slotsByDate[dStr]) {
      slotsByDate[dStr] = [];
    }
    slotsByDate[dStr].push(slot);
  });

  // Extract unique time labels from the first populated day
  const sampleDay = Object.values(slotsByDate)[0] || [];
  const timeLabels = sampleDay.map((s) => {
    const timeStr = timeInZone(s.start_time, timezone);
    const isTopHour = timeStr.includes(':00');
    return {
      label: timeStr,
      start_time: s.start_time,
      isTopHour,
    };
  });

  // Monochrome / Black & White heatmap intensity scale
  const getMonochromeIntensityStyle = (ratio: number) => {
    if (ratio === 0) {
      return {
        bg: 'bg-black/60',
        border: 'border-zinc-900',
        text: 'text-zinc-600',
        shadow: 'none',
      };
    } else if (ratio < 0.3) {
      return {
        bg: 'bg-zinc-900/90',
        border: 'border-zinc-800',
        text: 'text-zinc-400',
        shadow: 'none',
      };
    } else if (ratio < 0.6) {
      return {
        bg: 'bg-zinc-700/80',
        border: 'border-zinc-600',
        text: 'text-zinc-100',
        shadow: 'none',
      };
    } else if (ratio < 0.9) {
      return {
        bg: 'bg-zinc-300',
        border: 'border-white/80',
        text: 'text-black font-semibold',
        shadow: '0 0 12px rgba(255, 255, 255, 0.25)',
      };
    } else {
      // 90%+ Overlap (Max White Glow)
      return {
        bg: 'bg-white',
        border: 'border-white',
        text: 'text-black font-extrabold',
        shadow: '0 0 20px rgba(255, 255, 255, 0.75), inset 0 0 8px rgba(0, 0, 0, 0.1)',
      };
    }
  };

  // Only shows who is free. Hosts finalize with the buttons, so looking at a time never leaves the page.
  const handleCellClick = (slot: HeatmapSlot) => {
    setActiveSlot(slot);
  };

  return (
    <div className="w-full flex flex-col space-y-6">
      {/* Top Bar: Overview & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl glass-panel border border-zinc-800 bg-zinc-950/80">
        <div className="flex items-center space-x-6">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-white text-black flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold tracking-wider text-zinc-500">Participants</div>
              <div className="text-sm font-bold text-white">
                {heatmap.total_respondents}{' '}
                <span className="text-xs font-normal text-zinc-400">
                  {heatmap.total_respondents === 1 ? 'response' : 'responses'}
                </span>
              </div>
            </div>
          </div>

          {heatmap.best_slots.length > 0 && (
            <div className="hidden sm:flex items-center space-x-2.5 pl-6 border-l border-zinc-800">
              <div className="w-9 h-9 rounded-xl bg-zinc-800 text-white flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold tracking-wider text-zinc-400">Top Overlap</div>
                <div className="text-xs font-semibold text-white">
                  {formatDayName(dateKeyInZone(heatmap.best_slots[0].start_time, timezone))} ·{' '}
                  {timeRangeInZone(heatmap.best_slots[0].start_time, heatmap.best_slots[0].end_time, timezone)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* View Mode Toggle with animated sliding pill */}
        <div className="flex items-center space-x-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800 relative">
          <button
            onClick={() => setViewMode('grid')}
            className={`relative px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center space-x-1.5 transition-colors z-10 ${
              viewMode === 'grid' ? 'text-black font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {viewMode === 'grid' && (
              <motion.div
                layoutId="viewmode-pill"
                className="absolute inset-0 bg-white rounded-lg -z-10 shadow-sm"
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              />
            )}
            <GridIcon className="w-3.5 h-3.5" />
            <span>Schedule Grid</span>
          </button>

          <button
            onClick={() => setViewMode('list')}
            className={`relative px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center space-x-1.5 transition-colors z-10 ${
              viewMode === 'list' ? 'text-black font-bold' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {viewMode === 'list' && (
              <motion.div
                layoutId="viewmode-pill"
                className="absolute inset-0 bg-white rounded-lg -z-10 shadow-sm"
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
              />
            )}
            <List className="w-3.5 h-3.5" />
            <span>Ranked List</span>
          </button>
        </div>
      </div>

      {/* Main Grid View */}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 xl:grid-rows-[auto_1fr] gap-4 sm:gap-6">
          {/* Heatmap Matrix (University Timetable Schedule Layout) */}
          <div className="xl:col-span-8 min-w-0">
            <div className="overflow-x-auto custom-scrollbar rounded-2xl border border-zinc-800 bg-black shadow-2xl">
              <div className="min-w-max w-full">
                {/* Header Bar Across All Days (Collegiate Schedule Banner) */}
                <div className="flex items-stretch bg-zinc-900/90 border-b border-zinc-700/80">
                  <div className="w-12 sm:w-20 shrink-0 p-1 sm:p-3 text-right text-[11px] font-bold text-zinc-400 uppercase tracking-wider border-r border-zinc-800 flex items-center justify-end">
                    <span className="hidden sm:inline">Time</span>
                  </div>
                  {candidateDates.map((dStr) => (
                    <div
                      key={dStr}
                      className="flex-1 basis-0 min-w-[2.3rem] sm:min-w-[5.5rem] py-2.5 sm:py-3 sm:px-1 text-center border-r border-zinc-800 last:border-r-0 flex flex-col items-center justify-center"
                    >
                      <span className="text-[11px] sm:text-xs font-bold text-white tracking-wide uppercase">
                        <span className="sm:hidden">{formatDayName(dStr).slice(0, 3)}</span>
                        <span className="hidden sm:inline">{formatDayName(dStr)}</span>
                      </span>
                      <span className="text-[11px] sm:text-[10px] text-zinc-400 font-mono mt-0.5">
                        <span className="sm:hidden">{Number(dStr.slice(8, 10))}</span>
                        <span className="hidden sm:inline">{formatDateSub(dStr)}</span>
                      </span>
                    </div>
                  ))}
                </div>

                {/* Rows with Time Gutter and Schedule Cells */}
                <div className="flex flex-col">
                  {timeLabels.map((tItem, rowIndex) => (
                    <div
                      key={tItem.label}
                      className={`flex items-stretch ${
                        tItem.isTopHour
                          ? 'border-t border-zinc-800 bg-zinc-950/40'
                          : 'border-t border-zinc-900/70 bg-black'
                      }`}
                    >
                      {/* Left time label */}
                      <div className="w-12 sm:w-20 shrink-0 pr-1.5 sm:pr-3 py-1.5 text-right border-r border-zinc-800/80 flex items-center justify-end">
                        <span
                          className={`font-mono text-[11px] whitespace-nowrap ${
                            tItem.isTopHour ? 'font-bold text-white' : 'font-normal text-zinc-500'
                          }`}
                        >
                          <span className="sm:hidden">{compactTime(tItem.label)}</span>
                          <span className="hidden sm:inline">{tItem.label}</span>
                        </span>
                      </div>

                      {/* Day Columns */}
                      {candidateDates.map((dStr) => {
                        const daySlots = slotsByDate[dStr] || [];
                        const slot = daySlots[rowIndex];
                        if (!slot) {
                          return (
                            <div
                              key={dStr}
                              className="flex-1 basis-0 min-w-[2.3rem] sm:min-w-[5.5rem] h-9 border-r border-zinc-800/80 last:border-r-0 opacity-0"
                            />
                          );
                        }

                        const style = getMonochromeIntensityStyle(slot.ratio);
                        const isSelected =
                          activeSlot &&
                          activeSlot.start_time === slot.start_time &&
                          activeSlot.end_time === slot.end_time;

                        return (
                          <div
                            key={slot.start_time}
                            className="flex-1 basis-0 min-w-[2.3rem] sm:min-w-[5.5rem] h-10 sm:h-9 px-0.5 sm:px-1.5 py-0.5 border-r border-zinc-800/80 last:border-r-0 flex items-center"
                          >
                            <motion.button
                              type="button"
                              onClick={() => handleCellClick(slot)}
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.97 }}
                              className={`w-full h-full rounded-md flex items-center justify-center sm:justify-between sm:px-2 text-xs border cursor-pointer transition-all duration-100 ${
                                style.bg
                              } ${style.border} ${style.text} ${
                                isSelected ? 'ring-2 ring-white scale-[1.02] z-10' : ''
                              }`}
                              style={{
                                boxShadow: isSelected
                                  ? '0 0 16px rgba(255, 255, 255, 0.8)'
                                  : style.shadow,
                              }}
                            >
                              <span className="font-mono text-[11px]">
                                {slot.count > 0 ? `${slot.count}/${slot.total_participants}` : ''}
                              </span>
                              {slot.ratio >= 0.9 && (
                                <span className="hidden sm:inline text-[10px] font-bold">Best</span>
                              )}
                            </motion.button>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {/* Monochrome Legend */}
              <div className="p-3 bg-zinc-950 border-t border-zinc-800 flex flex-wrap items-center justify-between text-xs text-zinc-400">
                <span className="text-[11px]">Darker means fewer people are free. White means everyone is free.</span>
                <div className="flex items-center space-x-1.5">
                  <span className="text-[10px] text-zinc-500">0%</span>
                  <div className="w-3 h-3 rounded bg-black border border-zinc-800" title="0%" />
                  <div className="w-3 h-3 rounded bg-zinc-900 border border-zinc-700" title="25%" />
                  <div className="w-3 h-3 rounded bg-zinc-700 border border-zinc-500" title="50%" />
                  <div className="w-3 h-3 rounded bg-zinc-300 border border-zinc-200" title="75%" />
                  <div className="w-3 h-3 rounded bg-white border border-white" title="100%" />
                  <span className="text-[10px] text-white font-bold">100%</span>
                </div>
              </div>
            </div>

            {/* On smaller screens the details panel is below the heatmap, so the tapped time is also
                shown in this bar, which stays at the bottom of the screen */}
            {activeSlot && (
              <div className="xl:hidden sticky bottom-3 z-20 mt-3 rounded-2xl border border-white/20 bg-zinc-900 px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.85)]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-white">
                    {shortDateInZone(activeSlot.start_time, timezone)}, {timeInZone(activeSlot.start_time, timezone)}
                  </span>
                  <span className="text-xs font-mono font-bold text-white shrink-0">
                    {activeSlot.count}/{activeSlot.total_participants} free
                  </span>
                </div>
                <div className="flex items-end justify-between gap-3 mt-1">
                  <p className="text-xs text-zinc-400 line-clamp-2">
                    {activeSlot.available_participants.length > 0
                      ? activeSlot.available_participants.join(', ')
                      : 'No one marked available'}
                  </p>
                  {isHostOrCohost && onSelectSlot && (
                    <button
                      type="button"
                      onClick={() => onSelectSlot(activeSlot)}
                      className="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold bg-white text-black cursor-pointer"
                    >
                      Finalize
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Slot Inspector Sidebar */}
          <div className="xl:col-span-4 xl:row-span-2">
            <div className="p-5 rounded-2xl glass-panel border border-zinc-800 bg-zinc-950/90 xl:sticky xl:top-24 shadow-2xl">
              <div className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 mb-2 flex items-center space-x-1.5">
                <Clock className="w-3.5 h-3.5 text-white" />
                <span>Slot Overlap Inspector</span>
              </div>

              <AnimatePresence mode="wait">
                {activeSlot ? (
                  <motion.div
                    key={activeSlot.start_time}
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-4"
                  >
                    <div>
                      <h4 className="text-base font-bold text-white">
                        {shortDateInZone(activeSlot.start_time, timezone)}
                      </h4>
                      <p className="text-xs font-mono text-zinc-300">
                        {timeRangeInZone(activeSlot.start_time, activeSlot.end_time, timezone)}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between">
                      <span className="text-xs text-zinc-400">People free</span>
                      <span className="text-sm font-bold font-mono text-white">
                        {activeSlot.count} of {activeSlot.total_participants} free (
                        {Math.round(activeSlot.ratio * 100)}%)
                      </span>
                    </div>

                    {/* Available List */}
                    <div>
                      <div className="flex items-center space-x-1.5 text-xs font-semibold text-white mb-2">
                        <UserCheck className="w-3.5 h-3.5 text-white" />
                        <span>Available ({activeSlot.available_participants.length})</span>
                      </div>
                      {activeSlot.available_participants.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {activeSlot.available_participants.map((name) => (
                            <span
                              key={name}
                              className="px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-white text-xs font-medium"
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-zinc-500 italic">No one marked available</div>
                      )}
                    </div>

                    {/* Unavailable List */}
                    {activeSlot.unavailable_participants.length > 0 && (
                      <div>
                        <div className="flex items-center space-x-1.5 text-xs font-semibold text-zinc-400 mb-2">
                          <UserX className="w-3.5 h-3.5" />
                          <span>Unavailable ({activeSlot.unavailable_participants.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {activeSlot.unavailable_participants.map((name) => (
                            <span
                              key={name}
                              className="px-2.5 py-1 rounded-lg bg-black/60 border border-zinc-800 text-zinc-400 text-xs font-medium"
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Host Action Button */}
                    {isHostOrCohost && onSelectSlot && (
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => onSelectSlot(activeSlot)}
                        className="w-full mt-4 py-3 rounded-xl font-bold text-xs bg-white text-black hover:bg-zinc-200 flex items-center justify-center space-x-2 transition-all cursor-pointer"
                      >
                        <CheckCircle className="w-4 h-4 text-black" />
                        <span>Lock In & Finalize This Time</span>
                      </motion.button>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="py-8 text-center text-xs text-zinc-500"
                  >
                    Select any cell in the schedule grid to inspect respondents.
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

            {/* University Schedule Block Cards (Matches Course Schedule Cards from Screenshot) */}
            <div className="xl:col-span-8 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-zinc-400">
                  <Calendar className="w-4 h-4 text-white" />
                  <span>Best times</span>
                </div>
                <span className="text-xs text-zinc-500 font-mono">
                  {heatmap.best_slots.length} top options found
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {heatmap.best_slots.slice(0, 4).map((slot, idx) => {
                  const dayName = formatDayName(dateKeyInZone(slot.start_time, timezone));
                  const dateSub = formatDateSub(dateKeyInZone(slot.start_time, timezone));
                  const isSelected =
                    activeSlot &&
                    activeSlot.start_time === slot.start_time &&
                    activeSlot.end_time === slot.end_time;

                  return (
                    <motion.div
                      key={slot.start_time}
                      whileHover={{ y: -2 }}
                      onClick={() => handleCellClick(slot)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all duration-150 relative ${
                        isSelected
                          ? 'bg-zinc-900 border-white'
                          : 'bg-zinc-950/80 hover:bg-zinc-900/90 border-zinc-800'
                      }`}
                      style={{ borderLeftWidth: '5px', borderLeftColor: idx === 0 ? '#FFFFFF' : '#A1A1AA' }}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-2">
                          <Info className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="text-xs font-bold text-white">
                            {idx === 0 ? 'Best time' : `Option #${idx + 1}`}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white text-black font-bold">
                          {slot.count}/{slot.total_participants} Free
                        </span>
                      </div>

                      <div className="mt-2 text-xs text-zinc-200 font-semibold">
                        {dayName}, {dateSub}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        {timeRangeInZone(slot.start_time, slot.end_time, timezone)}
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                        <span className="text-[10px] text-zinc-500 truncate max-w-[150px]">
                          {slot.available_participants.slice(0, 3).join(', ')}
                          {slot.available_participants.length > 3 ? ` +${slot.available_participants.length - 3}` : ''}
                        </span>
                        {isHostOrCohost && onSelectSlot && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSlot(slot);
                            }}
                            className="px-2.5 py-1 rounded bg-white hover:bg-zinc-200 text-black font-semibold text-[10px] transition-colors"
                          >
                            Finalize
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
        </div>
      ) : (
        /* Accessible Ranked List View */
        <div className="p-6 rounded-2xl glass-panel border border-zinc-800 bg-zinc-950/80 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-white" />
            <span>Ranked list of times</span>
          </h3>

          <div className="divide-y divide-zinc-800">
            {heatmap.best_slots.map((slot, idx) => (
              <motion.div
                key={slot.start_time}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.04 }}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start space-x-3">
                  <div className="w-7 h-7 rounded-lg bg-zinc-800 text-white font-mono font-bold text-xs flex items-center justify-center shrink-0 border border-zinc-700">
                    #{idx + 1}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">
                      {longDateInZone(slot.start_time, timezone)}
                    </div>
                    <div className="text-xs font-mono text-zinc-300">
                      {timeRangeInZone(slot.start_time, slot.end_time, timezone)}
                    </div>
                    <div className="text-xs text-zinc-400 mt-1">
                      <span className="font-semibold text-white">
                        {slot.count} of {slot.total_participants} free
                      </span>{' '}
                      ({Math.round(slot.ratio * 100)}% overlap): {slot.available_participants.join(', ')}
                    </div>
                  </div>
                </div>

                {isHostOrCohost && onSelectSlot && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onSelectSlot(slot)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-zinc-200 text-black transition-colors shrink-0 cursor-pointer shadow-sm"
                  >
                    Select this time
                  </motion.button>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
