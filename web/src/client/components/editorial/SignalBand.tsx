import { useId } from "react";

import {
  handleEditorialLink,
  type EditorialNavigateHandler,
  type SignalStat,
} from "./types";

export interface SignalBandProps {
  readonly title: string;
  readonly stats: readonly SignalStat[];
  readonly eyebrow?: string;
  readonly summary?: string;
  readonly actionLabel?: string;
  readonly actionHref?: string;
  readonly onNavigate?: EditorialNavigateHandler;
}

export function SignalBand({
  title,
  stats,
  eyebrow,
  summary,
  actionLabel,
  actionHref,
  onNavigate,
}: SignalBandProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="signal-band"
    >
      <div className="signal-band__copy">
        {eyebrow ? <p className="signal-band__eyebrow">{eyebrow}</p> : null}
        <h2 id={headingId}>{title}</h2>
        {summary ? <p className="signal-band__summary">{summary}</p> : null}
        {actionLabel && actionHref ? (
          <a
            className="signal-band__action"
            href={actionHref}
            onClick={(event) =>
              handleEditorialLink(event, actionHref, onNavigate)
            }
          >
            {actionLabel}
          </a>
        ) : null}
      </div>
      <dl className="signal-band__stats">
        {stats.slice(0, 4).map((stat) => (
          <div key={`${stat.label}-${stat.value}`}>
            <dt>{stat.label}</dt>
            <dd className="signal-band__value">{stat.value}</dd>
            {stat.note ? <dd className="signal-band__note">{stat.note}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

export type { SignalStat } from "./types";
