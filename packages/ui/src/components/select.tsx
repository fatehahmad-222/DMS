import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '../lib/cn.js';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  children?: React.ReactNode;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors',
        'placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {props.children}
    </select>
  ),
);
Select.displayName = 'Select';
