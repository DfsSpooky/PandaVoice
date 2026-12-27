import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Lightbulb } from "lucide-react";

export interface SuperTipProps {
  title: string;
  description: string;
  shortcut?: string;
  tip?: string;
  placement?: "bottom" | "top";
  delayMs?: number;
  className?: string;
  children: ReactNode;
}

/**
 * Office 2010-style rich ScreenTip ("SuperTip").
 * Appears after a brief hover delay (or immediately on keyboard focus),
 * flips and clamps automatically inside the viewport, and closes on Escape/click.
 */
export function SuperTip({
  title,
  description,
  shortcut,
  tip,
  placement = "bottom",
  delayMs = 280,
  className,
  children,
}: SuperTipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; side: "top" | "bottom" }>({
    top: -9999,
    left: -9999,
    side: placement,
  });

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  const scheduleShow = useCallback(() => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setOpen(true);
    }, delayMs);
  }, [clearTimer, delayMs]);

  const showImmediate = useCallback(() => {
    clearTimer();
    setOpen(true);
  }, [clearTimer]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        hide();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hide, open]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !tipRef.current) return;
    const anchor = triggerRef.current.getBoundingClientRect();
    const box = tipRef.current.getBoundingClientRect();
    const margin = 10;
    const gap = 8;

    let side: "top" | "bottom" = placement;
    let top = side === "bottom" ? anchor.bottom + gap : anchor.top - box.height - gap;

    if (side === "bottom" && top + box.height + margin > window.innerHeight) {
      const alt = anchor.top - box.height - gap;
      if (alt >= margin) {
        side = "top";
        top = alt;
      } else {
        top = Math.max(margin, window.innerHeight - box.height - margin);
      }
    } else if (side === "top" && top < margin) {
      const alt = anchor.bottom + gap;
      if (alt + box.height + margin <= window.innerHeight) {
        side = "bottom";
        top = alt;
      } else {
        top = margin;
      }
    }

    let left = anchor.left + anchor.width / 2 - box.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - box.width - margin));

    setCoords({ top, left, side });
  }, [open, placement, title, description, tip, shortcut]);

  return (
    <>
      <span
        ref={triggerRef}
        className={className ? `supertip-trigger ${className}` : "supertip-trigger"}
        onMouseEnter={scheduleShow}
        onMouseLeave={hide}
        onMouseDown={hide}
        onFocusCapture={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.matches?.(":focus-visible")) {
            showImmediate();
          }
        }}
        onBlurCapture={hide}
        aria-describedby={open ? id : undefined}
      >
        {children}
      </span>

      {open
        ? createPortal(
            <div
              ref={tipRef}
              id={id}
              role="tooltip"
              className={`supertip supertip-${coords.side}`}
              style={{ top: coords.top, left: coords.left }}
            >
              <div className="supertip-head">
                <strong className="supertip-title">{title}</strong>
                {shortcut ? <kbd className="supertip-kbd">{shortcut}</kbd> : null}
              </div>
              <p className="supertip-desc">{description}</p>
              {tip ? (
                <div className="supertip-footer">
                  <Lightbulb size={12} aria-hidden="true" />
                  <span>{tip}</span>
                </div>
              ) : null}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
