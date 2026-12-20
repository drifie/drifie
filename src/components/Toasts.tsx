import { useMusicStore } from "../store/music";
import { Icon } from "./Icons";

export function Toasts() {
  const toasts = useMusicStore((s) => s.toasts);
  const dismiss = useMusicStore((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={"toast toast--" + t.kind}>
          <span className="toast__icon">
            <Icon name={t.kind === "error" ? "x" : t.kind === "success" ? "check" : "sparkles"} size={15} />
          </span>
          <span className="toast__text">{t.message}</span>
          <button type="button" className="toast__close" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
            <Icon name="x" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
