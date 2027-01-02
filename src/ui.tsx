import { ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { HabitGlyph, glyphOf } from './icons';
import { shownListColor, type TaskList } from './lists/model';
import { HABIT_COLORS, type Habit } from './model';

const HABIT_COLOR_VARS = [
  '--habit-lime',
  '--habit-violet',
  '--habit-coral',
  '--habit-cyan',
  '--habit-gold',
  '--habit-pink',
  '--habit-mint',
  '--habit-blue',
] as const;

/** Palette colors follow the active theme. Stored hexes stay stable for sync and backups. */
export function themeHabitColor(color: string) {
  const index = HABIT_COLORS.findIndex((item) => item.toLowerCase() === color.toLowerCase());
  if (index === -1) return color;
  return `var(${HABIT_COLOR_VARS[index]})`;
}

/**
 * Closes on a click that both starts and ends on the scrim. A scrollbar press
 * does not emit a click, and a drag that begins inside the dialog does not dismiss it.
 */
export function useBackdropDismiss(onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const armed = useRef(false);
  return {
    onMouseDown(event: MouseEvent<HTMLElement>) {
      armed.current = event.target === event.currentTarget;
    },
    onClick(event: MouseEvent<HTMLElement>) {
      const dismiss = armed.current && event.target === event.currentTarget;
      armed.current = false;
      if (dismiss) onCloseRef.current();
    },
  };
}

const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Shared modal behavior: inerts the app shell, locks body scroll, traps Tab,
 * closes on Escape, and restores focus to the opener on unmount.
 */
export function useModalDialog(
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>,
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const initialFocusRefRef = useRef(initialFocusRef);
  initialFocusRefRef.current = initialFocusRef;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const background = document.querySelector<HTMLElement>('.app-shell');
    const previousAriaHidden = background ? background.getAttribute('aria-hidden') : null;
    const previousOverflow = document.body.style.overflow;
    if (background) {
      background.inert = true;
      background.setAttribute('aria-hidden', 'true');
    }
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      const target = initialFocusRefRef.current?.current
        ?? dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
        ?? dialogRef.current;
      target?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const outside = !active || !dialogRef.current.contains(active) || active === dialogRef.current;
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      if (background) {
        background.inert = false;
        if (previousAriaHidden === null) background.removeAttribute('aria-hidden');
        else background.setAttribute('aria-hidden', previousAriaHidden);
      }
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function Dialog({ title, narrow = false, initialFocusRef, onClose, children }: {
  title: string;
  narrow?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const dismissBackdrop = useBackdropDismiss(onClose);
  useModalDialog(dialogRef, onClose, initialFocusRef);

  return createPortal(
    <div className="dialog-backdrop" role="presentation" {...dismissBackdrop}>
      <section
        ref={dialogRef}
        className={narrow ? 'habit-dialog is-narrow' : 'habit-dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header>
          <div><h2 id={titleId}>{title}</h2></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><X aria-hidden="true" /></button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}

/** A short tap on phones that support it. */
export function buzz() {
  try {
    navigator.vibrate?.(12);
  } catch {
    // Some browsers throw instead of ignoring it.
  }
}

type HabitStyle = CSSProperties & { '--habit-color': string };
type ProgressStyle = CSSProperties & { '--progress': string };

export function habitStyle(habit: Habit): HabitStyle {
  return { '--habit-color': themeHabitColor(habit.color) };
}

/** Rows and buttons take their color from the same variable, whether it is a habit or a list. */
export function listStyle(list: Pick<TaskList, 'color'> | undefined): HabitStyle {
  return { '--habit-color': shownListColor(list?.color) };
}

export function ProgressRing({ value, size = 'large', children }: { value: number; size?: 'small' | 'large'; children: ReactNode }) {
  const progress = Math.max(0, Math.min(1, value));
  return (
    <div
      className={`progress-ring progress-ring-${size}`}
      style={{ '--progress': `${progress * 360}deg` } as ProgressStyle}
      role="img"
      aria-label={`${Math.round(progress * 100)} percent complete`}
    >
      <div>{children}</div>
    </div>
  );
}

export function HabitBadge({ habit }: { habit: Habit }) {
  return (
    <span className="habit-badge" style={habitStyle(habit)}>
      <HabitGlyph icon={glyphOf(habit)} />
    </span>
  );
}

export function ViewHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="view-header">
      <div className="view-header-copy">
        <h1 tabIndex={-1}>{title}</h1>
        {sub && <span className="view-header-sub">{sub}</span>}
      </div>
      {children && <div className="view-header-tools">{children}</div>}
    </header>
  );
}

export function DateSwitcher({
  label,
  onPrevious,
  onNext,
  nextDisabled,
  onToday,
  compact = false,
}: {
  label: string;
  onPrevious: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
  onToday?: () => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'date-switcher date-switcher-compact' : 'date-switcher'}>
      <div>
        <strong>{label}</strong>
      </div>
      <div className="date-switcher-actions">
        {onToday && (
          <button type="button" className="icon-button today-button" onClick={onToday} aria-label="Return to current period">
            <RotateCcw aria-hidden="true" />
            <span>Now</span>
          </button>
        )}
        <button type="button" className="icon-button" onClick={onPrevious} aria-label="Previous period">
          <ChevronLeft aria-hidden="true" />
        </button>
        <button type="button" className="icon-button" onClick={onNext} disabled={nextDisabled} aria-label="Next period">
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function MetricCard({ label, value, detail, accent = false }: { label: string; value: string | number; detail: string; accent?: boolean }) {
  return (
    <article className={accent ? 'metric-card metric-card-accent' : 'metric-card'}>
      <span>{label}</span>
      <strong>{value}</strong>
      <p>{detail}</p>
    </article>
  );
}

export function ProgressBar({ value, color, label, over = false }: { value: number; color?: string; label?: string; over?: boolean }) {
  const safe = Math.max(0, Math.min(1, over ? 1 : value));
  const caption = label ?? 'Progress';
  return (
    <div
      className={over ? 'linear-progress is-over' : 'linear-progress'}
      role="progressbar"
      aria-label={caption}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={over ? undefined : Math.round(safe * 100)}
      aria-valuetext={over ? `${caption}, over the limit` : undefined}
    >
      <span style={{ width: `${safe * 100}%`, background: over ? 'var(--danger)' : color ? themeHabitColor(color) : undefined }} />
    </div>
  );
}

export function EmptyState({ icon, title, copy, action }: { icon: ReactNode; title: string; copy: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{copy}</p>
      {action}
    </div>
  );
}

