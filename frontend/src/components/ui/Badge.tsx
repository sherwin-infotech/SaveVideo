import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium tracking-wide border transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-white/[0.06] text-slate-200 border-white/10',
        accent: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/25',
        success: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
        warning: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
        danger: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps): React.ReactElement {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}
