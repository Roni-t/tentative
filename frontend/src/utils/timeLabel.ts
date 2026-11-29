// Short labels for the time column of the grids, so they fit on a phone: "9 AM", then ":30".
// Pass full to get "9:30 AM", for screen readers.
export const shortTimeLabel = (hour: number, minute: number, full = false) => {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const ampm = hour < 12 ? 'AM' : 'PM';
  const mm = String(minute).padStart(2, '0');
  if (full) return `${h}:${mm} ${ampm}`;
  return minute === 0 ? `${h} ${ampm}` : `:${mm}`;
};
