import { Fragment, type ReactNode } from "react";

export type AsyncStateKind = "loading" | "error" | "empty" | "ready";

export interface AsyncStateProps {
  actionLabel?: string;
  children?: ReactNode;
  message?: string;
  onAction?: () => void;
  state: AsyncStateKind;
  title?: string;
}

const DEFAULT_TITLES: Readonly<Record<Exclude<AsyncStateKind, "ready">, string>> = {
  loading: "Loading",
  error: "Unable to load",
  empty: "Nothing here yet",
};

export function AsyncState({
  actionLabel,
  children,
  message,
  onAction,
  state,
  title,
}: AsyncStateProps) {
  if (state === "ready") {
    return <Fragment>{children}</Fragment>;
  }

  const role = state === "error" ? "alert" : "status";

  return (
    <section
      aria-busy={state === "loading" ? "true" : undefined}
      aria-live={state === "error" ? "assertive" : "polite"}
      className={`async-state async-state--${state}`}
      role={role}
    >
      {state === "loading" ? (
        <span className="async-state__indicator" aria-hidden="true" />
      ) : null}
      <h2 className="async-state__title">{title ?? DEFAULT_TITLES[state]}</h2>
      {message === undefined ? null : (
        <p className="async-state__message">{message}</p>
      )}
      {actionLabel !== undefined && onAction !== undefined ? (
        <button
          className="async-state__action"
          type="button"
          onClick={onAction}
        >
          {actionLabel}
        </button>
      ) : null}
    </section>
  );
}
