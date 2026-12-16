import React from 'react';
import {
  formatConnectionStatus,
  formatVerificationStatus,
} from '../lib/formatters';
import type { ConnectionStatus, VerificationStatus } from '../shared/types';

const TONE_TEXT: Record<string, string> = {
  emerald: 'text-emerald-600 dark:text-emerald-400',
  cyan: 'text-cyan-600 dark:text-cyan-400',
  amber: 'text-amber-600 dark:text-amber-400',
  violet: 'text-violet-600 dark:text-violet-400',
  red: 'text-rose-600 dark:text-rose-400',
  zinc: 'text-slate-500 dark:text-zinc-400',
};

export function VerificationLabel({ status }: { status: VerificationStatus }) {
  const info = formatVerificationStatus(status);
  return (
    <span className={`text-xs font-medium ${TONE_TEXT[info.tone]}`}>
      {info.label}
    </span>
  );
}

export function ConnectionStatusLabel({ status }: { status: ConnectionStatus }) {
  const info = formatConnectionStatus(status);
  return (
    <span className={`text-xs font-medium ${TONE_TEXT[info.tone]}`}>
      {info.label}
    </span>
  );
}
