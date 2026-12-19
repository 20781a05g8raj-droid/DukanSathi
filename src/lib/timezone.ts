const NPT_TIMEZONE = 'Asia/Kathmandu';

export function getNptDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: NPT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getNptYesterdayString(date: Date = new Date()): string {
  const nptToday = getNptDateString(date);
  const [y, m, d] = nptToday.split('-').map(Number);
  const utcMidnight = new Date(Date.UTC(y, m - 1, d));
  utcMidnight.setUTCDate(utcMidnight.getUTCDate() - 1);
  return utcMidnight.toISOString().slice(0, 10);
}

export function getNptDateOffsetString(offsetDays: number, baseDate: Date = new Date()): string {
  const nptToday = getNptDateString(baseDate);
  const [y, m, d] = nptToday.split('-').map(Number);
  const utcMidnight = new Date(Date.UTC(y, m - 1, d));
  utcMidnight.setUTCDate(utcMidnight.getUTCDate() + offsetDays);
  return utcMidnight.toISOString().slice(0, 10);
}

export function formatNptDateTime(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  const datePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: NPT_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: NPT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${datePart}, ${timePart}`;
}

export function formatNptTimeOnly(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: NPT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function formatNptShortDate(nptDate: string): string {
  const [y, m, d] = nptDate.split('-').map(Number);
  if (!y || !m || !d) return nptDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d).padStart(2, '0')} ${months[m - 1]} ${y}`;
}

export function getNptMonthString(date: Date = new Date()): string {
  return getNptDateString(date).slice(0, 7);
}

export function getNptPrevMonthString(date: Date = new Date()): string {
  const cur = getNptMonthString(date);
  const [y, m] = cur.split('-').map(Number);
  if (m === 1) {
    return `${y - 1}-12`;
  }
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function formatNptMonthLabel(nptMonth: string): string {
  const [y, m] = nptMonth.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return nptMonth;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]} ${y}`;
}

