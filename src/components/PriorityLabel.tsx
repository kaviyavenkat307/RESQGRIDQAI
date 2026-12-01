import { AlertOctagon, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { PriorityCategory, ReviewStatus } from '../types/resqgrid';

export function PriorityLabel({ category }: { category: PriorityCategory }) {
  if (category === 'Critical') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] whitespace-nowrap">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Critical
      </span>
    );
  }
  if (category === 'High') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        High
      </span>
    );
  }
  if (category === 'Moderate') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] whitespace-nowrap">
        <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Moderate
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      Low
    </span>
  );
}

export function ReviewStatusLabel({ status }: { status: ReviewStatus }) {
  if (status === 'approved') {
    return <span className="text-xs font-semibold text-[#0F766E] whitespace-nowrap">Approved</span>;
  }
  if (status === 'deferred') {
    return <span className="text-xs font-semibold text-[#B45309] whitespace-nowrap">Deferred</span>;
  }
  if (status === 'modified') {
    return <span className="text-xs font-semibold text-[#1D4ED8] whitespace-nowrap">Modified</span>;
  }
  return <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Pending Review</span>;
}
