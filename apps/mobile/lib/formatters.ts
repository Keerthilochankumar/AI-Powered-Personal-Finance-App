export function formatCurrency(
  amount: number,
  currency = 'USD',
  options?: {
    compact?: boolean;
    decimals?: number;
    showSign?: boolean;
  },
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safeAmount);
  const decimals =
    options?.decimals ?? (options?.compact ? (abs >= 1000 ? 1 : 0) : 2);

  let formatted: string;
  try {
    formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      notation: options?.compact ? 'compact' : 'standard',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(abs);
  } catch {
    formatted = `$${abs.toFixed(decimals)}`;
  }

  if (safeAmount < 0) return `-${formatted}`;
  if (options?.showSign && safeAmount > 0) return `+${formatted}`;
  return formatted;
}

export function formatShortDate(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? parseDateSafe(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return String(dateInput);

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatRelativeDate(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? parseDateSafe(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return String(dateInput);

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);

  if (diffSec < 45 && diffSec >= -60) return 'Just now';
  if (diffMin < 60 && diffMin > 0) return `${diffMin}m ago`;
  if (diffHr < 24 && diffHr > 0) return `${diffHr}h ago`;

  const todayKey = toDayKey(now);
  const dateKey = toDayKey(date);
  if (todayKey === dateKey) return 'Today';

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (toDayKey(yesterday) === dateKey) return 'Yesterday';

  if (diffDay > 1 && diffDay < 7) return `${diffDay}d ago`;
  if (diffDay < 0 && diffDay > -7) return `In ${Math.abs(diffDay)}d`;

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function getGreeting(name?: string | null): string {
  const clean = name?.trim().split(' ')[0];
  return clean ? `Hello, ${clean}!` : 'Hello!';
}

export function getCurrentMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function parseDateSafe(input: string): Date {
  // Handle YYYY-MM-DD without UTC timezone shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(input);
}

function toDayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
