export interface FolioMarkProps {
  number: number | string;
  label: string;
  evidence?: string;
  className?: string;
}

function formatFolioNumber(number: number | string): string {
  return typeof number === "number"
    ? String(number).padStart(2, "0")
    : number;
}

export function FolioMark({
  number,
  label,
  evidence,
  className,
}: FolioMarkProps) {
  const folioNumber = formatFolioNumber(number);
  const classes = ["folio-mark", className].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      <span className="folio-mark__number" aria-label={`Folio ${folioNumber}`}>
        {folioNumber}
      </span>
      <span className="folio-mark__rule" aria-hidden="true" />
      <span className="folio-mark__copy">
        <span className="folio-mark__label">{label}</span>
        {evidence ? (
          <span className="folio-mark__evidence">{evidence}</span>
        ) : null}
      </span>
    </div>
  );
}
