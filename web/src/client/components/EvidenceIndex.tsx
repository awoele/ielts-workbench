import type { ReactNode } from "react";

export interface EvidenceIndexProps {
  readonly children: ReactNode;
  readonly tone?: "accent" | "neutral";
}

export function EvidenceIndex({
  children,
  tone = "accent",
}: EvidenceIndexProps) {
  return (
    <p className="evidence-index" data-tone={tone}>
      {children}
    </p>
  );
}
