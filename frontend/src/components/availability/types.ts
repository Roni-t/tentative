// What both versions of the "paint my times" grid are given

export interface TimeRow {
  hour: number;
  minute: number;
  label: string;
  isTopHour: boolean;
}

export interface ScheduleGridProps {
  candidateDates: string[];
  timeRows: TimeRow[];
  // The id (start time) of the box in a column (day) and row (time)
  keyAt: (day: number, row: number) => string;
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}
