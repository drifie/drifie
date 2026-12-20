import { useEffect, useRef, useState } from "react";
import { hashPin } from "../core/storage";
import { useMusicStore } from "../store/music";
import { Icon } from "../components/Icons";
import { BrandGlyph, BrandVinyl } from "../components/Vinyl";

export function SplashScreen() {
  return (
    <div className="splash" role="status" aria-label="drifie is starting">
      <div className="splash__glow splash__glow--a" />
      <div className="splash__glow splash__glow--b" />
      <div className="splash__center">
        <BrandVinyl size={170} spinning />
        <div className="splash__brand">
          <BrandGlyph size={0} />
          <span className="splash__name">drifie</span>
        </div>
        <p className="splash__tag">music drifts, together</p>
      </div>
      <div className="splash__bar" aria-hidden="true">
        <span />
      </div>
    </div>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"] as const;

export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const profile = useMusicStore((s) => s.profile);
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (pin.length < 4 || checking) return;
    let cancelled = false;
    setChecking(true);
    const expected = useMusicStore.getState().settings.lockHash;
    hashPin(pin)
      .then((hash) => {
        if (cancelled) return;
        if (expected && hash === expected) {
          useMusicStore.setState({ locked: false });
          onUnlocked();
        } else {
          setError(true);
          setChecking(false);
          timerRef.current = window.setTimeout(() => {
            setPin("");
            setError(false);
          }, 520);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setChecking(false);
          setPin("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pin, checking, onUnlocked]);

  const press = (key: string) => {
    if (checking) return;
    setError(false);
    if (key === "back") {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (!key) return;
    setPin((p) => (p.length < 4 ? p + key : p));
  };

  return (
    <div className="lock">
      <div className="lock__glow lock__glow--a" />
      <div className="lock__glow lock__glow--b" />
      <div className={"lock__card glass glass--thick glass-spot" + (error ? " is-error" : "")}>
        <div className="lock__avatar" aria-hidden="true">{profile.avatar}</div>
        <div className="lock__brand">
          <BrandGlyph size={16} />
          <span>drifie is locked</span>
        </div>
        <h1 className="lock__hello">Welcome back, {profile.name}</h1>
        <div className="lock__dots" role="status" aria-label={pin.length + " of 4 digits entered"}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={"lock__dot" + (i < pin.length ? " is-filled" : "")} />
          ))}
        </div>
        <div className="lock__msg" role="alert">{error ? "That PIN didn't match" : "Enter your 4-digit PIN"}</div>
        <div className="keypad" role="group" aria-label="PIN keypad">
          {KEYS.map((k, i) =>
            k === "" ? (
              <span key={"gap" + i} />
            ) : (
              <button
                key={k}
                type="button"
                className={"keypad__key glass glass--clear glass-spot" + (k === "back" ? " keypad__key--back" : "")}
                onClick={() => press(k)}
                aria-label={k === "back" ? "Delete digit" : k}
              >
                {k === "back" ? <Icon name="chevronLeft" size={24} /> : k}
              </button>
            ),
          )}
        </div>
        <p className="lock__hint">Forgot it? Reinstall drifie or clear app data to reset the lock.</p>
      </div>
    </div>
  );
}
