import { useLayoutEffect, useRef } from "react";
import { CheckCircle2, TriangleAlert, X } from "lucide-react";
export default function Notice({ notice, onDismiss }) {
  const ref = useRef(null);
  const success = notice.kind === "success";
  useLayoutEffect(() => {
    if (!success) {
      return;
    }
    const el = ref.current;
    const position = () => {
      const inset = window.innerWidth <= 600 ? 16 : 24;
      let bottom = inset;
      const bounds = el.getBoundingClientRect();
      const left = window.innerWidth - inset - bounds.width;
      const controls = [
        ...document.querySelectorAll(
          ".playback, .form-actions, main button, main input, main select, main textarea",
        ),
      ]
        .map((control) => control.getBoundingClientRect())
        .filter(
          (r) =>
            r.width > 0 &&
            r.height > 0 &&
            r.top < window.innerHeight &&
            r.bottom > 0 &&
            r.right > left &&
            r.left < window.innerWidth - inset,
        );
      for (let i = 0; i <= controls.length; i++) {
        const top = window.innerHeight - bottom - bounds.height;
        const conflicts = controls.filter(
          (r) => r.top < top + bounds.height && r.bottom > top,
        );
        if (!conflicts.length) {
          break;
        }
        bottom = Math.max(
          bottom,
          ...conflicts.map((r) => window.innerHeight - r.top + 14),
        );
      }
      el.style.setProperty(
        "--toast-bottom",
        `${Math.min(bottom, window.innerHeight - 80)}px`,
      );
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(document.querySelector("main"));
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position);
    };
  }, [notice, success]);
  return (
    <div
      ref={ref}
      className={`notice ${success ? "success toast" : "error"}`}
      role={success ? "status" : "alert"}
    >
      {success ? <CheckCircle2 size={20} /> : <TriangleAlert size={19} />}
      <span>{notice.text}</span>
      {!success && (
        <button
          className="icon-button"
          aria-label="Dismiss notification"
          onClick={onDismiss}
        >
          <X size={17} />
        </button>
      )}
    </div>
  );
}
