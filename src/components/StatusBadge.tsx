import { AlertTriangle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import type { SystemStatus } from '../types';

interface StatusBadgeProps {
  status: SystemStatus;
  compact?: boolean;
}

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const styles: Record<SystemStatus, { text: string; bg: string; icon: typeof Clock }> = {
    WAITING: {
      text: 'text-slate-700',
      bg: 'bg-slate-100 border-slate-200',
      icon: Clock,
    },
    PROCESSING: {
      text: 'text-blue-700',
      bg: 'bg-blue-50 border-blue-200',
      icon: Loader2,
    },
    DONE: {
      text: 'text-emerald-700',
      bg: 'bg-emerald-50 border-emerald-200',
      icon: CheckCircle2,
    },
    'NEEDS HUMAN': {
      text: 'text-amber-800',
      bg: 'bg-amber-50 border-amber-200',
      icon: AlertTriangle,
    },
    ERROR: {
      text: 'text-red-700',
      bg: 'bg-red-50 border-red-200',
      icon: XCircle,
    },
  };

  const config = styles[status] || styles.WAITING;
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 border rounded-md font-mono font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${config.bg} ${config.text}`}
      role="status"
      aria-live="polite"
    >
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${status === 'PROCESSING' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}
