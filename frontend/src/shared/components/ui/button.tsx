import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/shared/lib/utils';

/** shadcn/ui-style Button. Variants map onto the project's existing `btn-*` classes so the visual design is unchanged. */
export const buttonVariants = cva('', {
  variants: {
    variant: { primary: 'btn-primary', outline: 'btn-outline', dark: 'btn-dark', ghost: 'btn-ghost' },
    size: { default: '', sm: 'px-3 py-1.5 text-xs', icon: 'w-9 h-9 p-0' },
  },
  defaultVariants: { variant: 'outline', size: 'default' },
});

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant, size, type = 'button', ...props }, ref) {
  return <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
