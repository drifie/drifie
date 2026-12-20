// Native iOS dock bridge.
//
// On iOS the bottom bar (tab pill, mini player, full-screen player) is drawn
// natively in SwiftUI (Liquid Glass, matchedGeometryEffect, real spring
// animations). The web layer keeps owning playback, routing and state, and
// talks to the native dock through window.webkit.messageHandlers.drifieDock:
//
//   web -> native : postDock({ kind: "nav", ... }) / postDock({ kind: "player", ... })
//   native -> web : window.__drifieDock({ type: "tab" | "toggle" | "next" | ... })
//
// When the handler is present the web dock is hidden (html.native-dock) and
// only the native bar is visible. On iPad (>= 768pt) and on the plain web /
// Android builds there is no native dock: the web dock keeps working as-is.

export interface NativeDockMessage {
  kind?: string;
  [key: string]: unknown;
}

function dockHandler(): { postMessage: (msg: string) => void } | null {
  try {
    const w = window as unknown as {
      webkit?: { messageHandlers?: { drifieDock?: { postMessage: (msg: string) => void } } };
    };
    return w.webkit?.messageHandlers?.drifieDock ?? null;
  } catch {
    return null;
  }
}

/** True when the native SwiftUI dock is registered on this WKWebView. */
export function hasNativeDock(): boolean {
  return !!dockHandler();
}

/** Post state to the native dock (JSON string; parsed in Swift). */
export function postDock(msg: NativeDockMessage): void {
  const h = dockHandler();
  if (!h) return;
  try {
    h.postMessage(JSON.stringify(msg));
  } catch {
    /* ignore */
  }
}

/** Register the command handler the native dock calls into. Returns an unsubscribe. */
export function onDockCommand(cb: (cmd: { type?: string; [key: string]: unknown }) => void): () => void {
  const w = window as unknown as { __drifieDock?: (cmd: { type?: string; [key: string]: unknown }) => void };
  w.__drifieDock = cb;
  return () => {
    if (w.__drifieDock === cb) delete w.__drifieDock;
  };
}
