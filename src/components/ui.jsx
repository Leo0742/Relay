import { X, LoaderCircle } from "lucide-react";
import { useEffect, useRef } from "react";
export function Button({
  children,
  icon: Icon,
  variant = "",
  busy = false,
  className = "",
  ...props
}) {
  return (
    <button className={`button ${variant} ${className}`} {...props}>
      {busy ? (
        <LoaderCircle size={17} className="spin" />
      ) : Icon ? (
        <Icon size={17} />
      ) : null}
      {children}
    </button>
  );
}
export function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const old = document.activeElement;
    const el = ref.current;
    el?.focus();
    function key(e) {
      if (e.key === "Escape") {
        closeRef.current();
      }
      if (e.key === "Tab") {
        const focus = [
          ...el.querySelectorAll('button,input,select,a[href],textarea,[tabindex="0"]'),
        ].filter((x) => !x.disabled);
        if (!focus.length) {
          return;
        }
        const first = focus[0];
        const last = focus.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = prior;
      old?.focus();
    };
  }, []);
  return (
    <div
      className="modal-scrim"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`modal ${wide ? "wide" : ""}`}
        ref={ref}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={21} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Pill({ children, tone = "teal" }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}
export const num = (n) => (Number.isFinite(n) ? n.toFixed(1) : "—");
export const clockTime = (start, elapsed) => {
  const time = Math.floor((start + elapsed) % 1440);
  return `${String(Math.floor(time / 60)).padStart(2, "0")}:${String(time % 60).padStart(2, "0")}`;
};
