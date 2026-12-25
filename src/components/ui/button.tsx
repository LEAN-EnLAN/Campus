import { cva, type VariantProps } from 'class-variance-authority'
import { ArrowRight } from 'lucide-react'
import type { ButtonHTMLAttributes, Ref } from 'react'

import { cn } from '@/lib/utils'

/**
 * Campus button.
 *
 * Re-skinned to Campus tokens rather than shipping shadcn defaults. `primary` is
 * an ink pill with a lit top edge (the accent is kept for progress and choice); `secondary` is a neutral tint; `ghost` is chrome; `danger` is solid for the confirm of something
 * irreversible and `danger-outline` for the door that leads there (Cerrar
 * sesión, Borrar…). `trailingArrow` adds the "→" a navigation CTA carries.
 */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap select-none ' +
    'transition-[background-color,border-color,color,box-shadow,transform] duration-(--duration-quick) ease-out-quiet ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ' +
    'motion-safe:active:scale-[0.97] ' +
    'disabled:pointer-events-none disabled:bg-fill-strong disabled:text-ink-faint disabled:shadow-none ' +
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary: 'rounded-pill bg-ink text-paper shadow-button hover:bg-ink/88',
        secondary: 'rounded-pill bg-fill-strong text-ink hover:bg-ink/14',
        outline:
          'rounded-pill bg-(--thumb) text-ink shadow-(--thumb-shadow) hover:bg-paper-elevated',
        ghost:
          'rounded-pill disabled:bg-transparent text-ink-muted hover:bg-fill-strong hover:text-ink',
        danger: 'rounded-pill bg-danger text-on-danger shadow-button hover:bg-danger/90',
        'danger-outline':
          'rounded-pill bg-danger-soft text-danger hover:bg-danger hover:text-on-danger',
        link: 'rounded-sm disabled:bg-transparent text-accent-ink underline-offset-4 hover:underline',
      },
      size: {
        // 44px under a thumb, smaller under a pointer: see `--control` in tokens.css.
        md: 'h-(--control-lg) px-4.5 text-sm',
        sm: 'h-(--control-sm) px-3.5 text-xs',
        lg: 'h-12 px-6 text-base',
        icon: 'size-(--control)',
        'icon-touch': 'size-(--control-lg)',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  ref?: Ref<HTMLButtonElement>
  /** A trailing "→" for buttons that take the student somewhere. Decorative. */
  trailingArrow?: boolean
}

export function Button({
  className,
  variant,
  size,
  type = 'button',
  trailingArrow = false,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), trailingArrow && 'group', className)}
      {...props}
    >
      {children}
      {trailingArrow ? (
        <ArrowRight
          aria-hidden="true"
          className="ease-out-expo transition-transform duration-(--duration-quick) motion-safe:group-hover:translate-x-0.5"
        />
      ) : null}
    </button>
  )
}

export { buttonVariants }
