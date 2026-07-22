export type PwaUpdateState = "idle" | "update-ready";
export type PwaUpdateStateListener = (state: PwaUpdateState) => void;

let updateState: PwaUpdateState = "idle";
let registrationStarted = false;
const listeners = new Set<PwaUpdateStateListener>();

function publishUpdateReady(): void {
  if (updateState === "update-ready") {
    return;
  }

  updateState = "update-ready";
  for (const listener of listeners) {
    listener(updateState);
  }
}

function observeInstallingWorker(worker: ServiceWorker | null): void {
  if (worker === null) {
    return;
  }

  const handleStateChange = (): void => {
    if (
      worker.state === "installed" &&
      navigator.serviceWorker.controller !== null
    ) {
      publishUpdateReady();
    }
  };

  worker.addEventListener("statechange", handleStateChange);
  handleStateChange();
}

function observeRegistration(registration: ServiceWorkerRegistration): void {
  if (
    registration.waiting !== null &&
    navigator.serviceWorker.controller !== null
  ) {
    publishUpdateReady();
  }

  observeInstallingWorker(registration.installing);
  registration.addEventListener("updatefound", () => {
    observeInstallingWorker(registration.installing);
  });
}

export function getPwaUpdateState(): PwaUpdateState {
  return updateState;
}

export function subscribeToPwaUpdateState(
  listener: PwaUpdateStateListener,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function registerPwa(): void {
  if (
    !import.meta.env.PROD ||
    registrationStarted ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return;
  }

  registrationStarted = true;
  void navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .then(observeRegistration)
    .catch(() => {
      registrationStarted = false;
    });
}
