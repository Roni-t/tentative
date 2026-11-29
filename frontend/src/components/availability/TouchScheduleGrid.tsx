import React from 'react';
import { Check } from 'lucide-react';
import { formatDayName, formatDateSub } from '../../utils/format';
import { shortTimeLabel } from '../../utils/timeLabel';
import { usePaintGrid } from '../../utils/usePaintGrid';
import { ScheduleGridProps } from './types';

// The grid for touch screens: tap, or hold and drag. On phones the columns are narrow, so a whole
// week fits on screen.
export const TouchScheduleGrid: React.FC<ScheduleGridProps> = ({ candidateDates, timeRows, keyAt, selected, onChange }) => {
  const paint = usePaintGrid({ selected, keyAt, onChange });

  // Tapping a day name or a time fills that whole line, or clears it if it is already full
  const toggleLine = (keys: string[]) => {
    const next = new Set(selected);
    const full = keys.every((key) => next.has(key));
    keys.forEach((key) => (full ? next.delete(key) : next.add(key)));
    onChange(next);
  };

  return (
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
              onClick={() => toggleLine(timeRows.map((_, row) => keyAt(day, row)))}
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
          {timeRows.map(({ hour, minute, isTopHour }, row) => (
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
                const isSelected = selected.has(startIso);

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
  );
};
