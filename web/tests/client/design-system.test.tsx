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

  it("defines the approved palette and card radius", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/client/styles/tokens.css"),
      "utf8",
    ).toLowerCase();

    expect(css).toContain("--paper: #fbfbf9");
    expect(css).toContain("--surface: #ffffff");
    expect(css).toContain("--accent: #d32f2f");
    expect(css).toContain("--radius-medium: 8px");
    expect(css).toContain("--shadow-sm:");
  });
});
