import { createInitialState, PresentationState } from "./commands";
import { validateScene } from "./scene";

const storageKey = "live-visual-display-state";
const channelName = "live-visual-display";

type StoredState = PresentationState & {
  version: 1;
};

export function readPresentationState(): PresentationState {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return createInitialState();
    }

    const parsed = JSON.parse(raw) as Partial<StoredState>;
    const scene = validateScene(parsed.scene);
    if (!scene) {
      return createInitialState();
    }

    return {
      scene,
      past: Array.isArray(parsed.past) ? parsed.past.map(validateScene).filter(Boolean) : [],
      future: Array.isArray(parsed.future) ? parsed.future.map(validateScene).filter(Boolean) : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : []
    } as PresentationState;
  } catch {
    return createInitialState();
  }
}

export function writePresentationState(state: PresentationState): void {
  const stored: StoredState = { ...state, version: 1 };
  window.localStorage.setItem(storageKey, JSON.stringify(stored));
}

export function publishPresentationState(state: PresentationState): void {
  writePresentationState(state);
  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage({ type: "presentation-state", state });
    channel.close();
  }
}

export function subscribeToPresentationState(onState: (state: PresentationState) => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === storageKey) {
      onState(readPresentationState());
    }
  };
  window.addEventListener("storage", handleStorage);

  let channel: BroadcastChannel | null = null;
  if ("BroadcastChannel" in window) {
    channel = new BroadcastChannel(channelName);
    channel.addEventListener("message", (event: MessageEvent) => {
      const candidate = event.data?.state as PresentationState | undefined;
      if (candidate?.scene && validateScene(candidate.scene)) {
        onState(candidate);
      }
    });
  }

  return () => {
    window.removeEventListener("storage", handleStorage);
    channel?.close();
  };
}
