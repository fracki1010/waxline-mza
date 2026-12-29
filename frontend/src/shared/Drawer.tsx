import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ALERT } from "./formClasses";
import { messages } from "./messages";

const FLICK = 0.11; // px per ms: a quick flick closes it whatever the distance

// Holds a creation or edit form: a bottom sheet on a phone, a centred dialog on a wide screen.
// The close button and Escape always close it. A tap outside or a drag down closes it only while
// nothing was typed, so an accidental touch never loses the work.
export function Drawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const typed = useRef(false);
  const drag = useRef<{ id: number; from: number; y: number; at: number; speed: number } | null>(
    null,
  );
  // What was on screen stays there while the sheet slides away.
  const [shown, setShown] = useState<{ title: string; children: ReactNode } | null>(null);
  if (open && (shown?.title !== title || shown.children !== children)) {
    setShown({ title, children });
  }

  useLayoutEffect(() => {
    const element = dialog.current!;
    if (open) {
      typed.current = false;
      delete element.dataset.closing;
      if (!element.open) element.showModal();
      heading.current?.focus();
      return;
    }
    if (!element.open) {
      setShown(null); // the browser closed it: the next one starts empty
      return;
    }
    let reopened = false;
    const finish = () => {
      if (reopened) return;
      element.close(); // gives the focus back to the button that opened it
      delete element.dataset.closing;
      setShown(null);
    };
    element.dataset.closing = "";
    const running = element.getAnimations?.() ?? [];
    if (running.length === 0) finish();
    else void Promise.allSettled(running.map((animation) => animation.finished)).then(finish);
    return () => void (reopened = true);
  }, [open]);

  const release = (event: PointerEvent) => {
    const start = drag.current;
    if (event.pointerId !== start?.id) return;
    drag.current = null;
    const element = dialog.current!;
    const distance = event.clientY - start.from;
    // A finger that stopped before lifting is not a flick.
    const speed = event.timeStamp - start.at < 80 ? start.speed : 0;
    // Back to the stylesheet, which slides it home or, when it closes, the rest of the way down.
    element.style.transition = "";
    element.style.transform = "";
    if (event.type === "pointercancel" || typed.current) return;
    if (distance > element.offsetHeight * 0.4 || (distance > 16 && speed > FLICK)) onClose();
  };

  return (
    <dialog
      ref={dialog}
      aria-label={shown?.title}
      className="drawer"
      onInput={() => (typed.current = true)}
      onClick={(event) => {
        // A button of the form, like the ones that step the stock, changes it without an input event.
        if ((event.target as Element).closest(".drawer-body button")) typed.current = true;
        else if (event.target === dialog.current && !typed.current) onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A browser may close it on a second Escape without asking.
      onClose={() => {
        if (open) onClose();
      }}
    >
      {shown && (
        <>
          <header
            className="drawer-head"
            onPointerDown={(event) => {
              if (drag.current || event.pointerType === "mouse") return;
              if ((event.target as Element).closest("button")) return;
              const y = event.clientY;
              drag.current = { id: event.pointerId, from: y, y, at: event.timeStamp, speed: 0 };
              event.currentTarget.setPointerCapture(event.pointerId);
              dialog.current!.style.transition = "none";
            }}
            onPointerMove={(event) => {
              const start = drag.current;
              if (event.pointerId !== start?.id) return;
              start.speed = (event.clientY - start.y) / Math.max(1, event.timeStamp - start.at);
              start.y = event.clientY;
              start.at = event.timeStamp;
              const distance = Math.max(0, start.y - start.from);
              dialog.current!.style.transform = `translateY(${distance}px)`;
            }}
            onPointerUp={release}
            onPointerCancel={release}
          >
            <h2 ref={heading} tabIndex={-1}>
              {shown.title}
            </h2>
            <button type="button" className="drawer-close" onClick={onClose}>
              <span className="material-symbols-outlined" aria-hidden="true">
                close
              </span>
              <span className="sr-only">{messages.closeDrawer}</span>
            </button>
          </header>
          <div className="drawer-body">{shown.children}</div>
        </>
      )}
    </dialog>
  );
}

// Last part of the form in a drawer: stays in view while the fields scroll, so the action, the
// total and the reason of a refusal never have to be looked for.
export function DrawerFoot({
  error,
  total,
  children,
}: {
  error?: string | null;
  total?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="drawer-foot">
      {error && (
        <p role="alert" className={`m-0 ${ALERT}`}>
          {error}
        </p>
      )}
      <div className="drawer-actions">
        {total}
        {children}
      </div>
    </div>
  );
}
