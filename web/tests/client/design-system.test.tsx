import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MediaFrame } from "../../src/client/components/MediaFrame";

afterEach(cleanup);

describe("editorial design system", () => {
  it("uses a decorative placeholder when no image exists", () => {
    const { container } = render(
      <MediaFrame aspect="hero" label="Reading visual" />,
    );

    expect(
      container.querySelector('[data-media-placeholder="true"]'),
    ).not.toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("renders real media with explicit loading and focal point", () => {
    render(
      <MediaFrame
        src="/assets/example.webp"
        alt="Rooftop garden"
        focalPoint="50% 35%"
        eager
      />,
    );

    expect(
      screen.getByRole("img", { name: "Rooftop garden" }),
    ).toHaveAttribute("loading", "eager");
    expect(screen.getByRole("img")).toHaveStyle({
      objectPosition: "50% 35%",
    });
  });

  it("falls back to the same placeholder when an image fails", () => {
    const { container } = render(
      <MediaFrame src="/missing.webp" alt="Missing" aspect="thumbnail" />,
    );

    fireEvent.error(screen.getByRole("img", { name: "Missing" }));

    expect(
      container.querySelector('[data-media-placeholder="true"]'),
    ).not.toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("defines the approved editorial palette, measures, and detail radius", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/client/styles/tokens.css"),
      "utf8",
    ).toLowerCase();

    expect(css).toContain("--canvas-home: #ffffff");
    expect(css).toContain("--canvas-detail: #f9fafb");
    expect(css).toContain("--surface: #ffffff");
    expect(css).toContain("--ink: #111111");
    expect(css).toContain("--accent: #e53935");
    expect(css).toContain("--signal-surface: #004c55");
    expect(css).toContain("--page-max: 1380px");
    expect(css).toContain("--detail-max: 1280px");
    expect(css).toContain("--radius-medium: 8px");
    expect(css).toContain("--shadow-detail:");
  });
});
