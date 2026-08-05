import { useEffect, useState, type CSSProperties } from "react";

export type MediaAspect =
  | "hero"
  | "feed"
  | "detail"
  | "landscape"
  | "thumbnail"
  | "reader"
  | "portrait";

export interface MediaFrameProps {
  readonly src?: string | null;
  readonly alt?: string;
  readonly focalPoint?: string;
  readonly aspect?: MediaAspect;
  readonly eager?: boolean;
  readonly caption?: string;
  readonly label?: string;
  readonly className?: string;
  readonly sizes?: string;
}

export function MediaFrame({
  src,
  alt = "",
  focalPoint = "50% 50%",
  aspect = "landscape",
  eager = false,
  caption,
  label = "",
  className,
  sizes,
}: MediaFrameProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const classes = ["media-frame", "media-frame--" + aspect, className]
    .filter(Boolean)
    .join(" ");

  if (!src || failed) {
    return (
      <div
        aria-hidden="true"
        className={classes}
        data-media-placeholder="true"
      >
        {label ? (
          <span className="media-frame__placeholder-label">{label}</span>
        ) : null}
      </div>
    );
  }

  return (
    <figure className={classes}>
      <img
        alt={alt}
        decoding="async"
        loading={eager ? "eager" : "lazy"}
        onError={() => setFailed(true)}
        sizes={sizes}
        src={src}
        style={{ objectPosition: focalPoint } as CSSProperties}
      />
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}
