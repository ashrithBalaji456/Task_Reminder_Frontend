/**
 * Formats a 24-hour time string ("16:33" or "16:33:00") or Date/epoch into 12-hour AM/PM format ("04:33 PM").
 */
export function formatTime12Hour(timeStr?: string | null, fallback = 'All Day'): string {
  if (!timeStr) return fallback;
  const trimmed = timeStr.trim();
  if (!trimmed) return fallback;

  // If already contains AM/PM, normalize spacing/case
  if (/\b(am|pm)\b/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  const parts = trimmed.split(':');
  if (parts.length < 2) return trimmed;

  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return trimmed;

  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(h12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function formatEpoch12Hour(epochMillis?: number | null, fallback = 'Due Now'): string {
  if (!epochMillis || epochMillis <= 0) return fallback;
  return new Date(epochMillis).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatIsoTime12Hour(isoStr?: string | null, fallback = ''): string {
  if (!isoStr) return fallback;
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) return fallback;
  return formatEpoch12Hour(ms, fallback);
}
