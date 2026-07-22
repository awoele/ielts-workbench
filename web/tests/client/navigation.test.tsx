import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  APP_ROUTES,
  getCurrentPath,
  navigate,
  resolveAppPath,
  subscribeToNavigation,
} from "../../src/client/app/router";
import { AppShell } from "../../src/client/components/AppShell";
import { AsyncState } from "../../src/client/components/AsyncState";
import { MobileNavigation } from "../../src/client/components/MobileNavigation";
import { NavigationRail } from "../../src/client/components/NavigationRail";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("client router", () => {
  it("recognizes the five client routes and sends unknown routes to Library", () => {
    expect(APP_ROUTES.map((route) => route.path)).toEqual([
      "/",
      "/library",
      "/progress",
      "/vocabulary",
      "/settings",
    ]);

    for (const route of APP_ROUTES) {
      expect(resolveAppPath(route.path)).toBe(route.path);
    }

    expect(resolveAppPath("/not-a-client-route")).toBe("/library");
    expect(resolveAppPath("/library/")).toBe("/library");
  });

  it("uses pushState, publishes navigation, and canonicalizes an unknown URL", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const listener = vi.fn();
    const unsubscribe = subscribeToNavigation(listener);

    navigate("/progress");

    expect(pushState).toHaveBeenCalledWith(null, "", "/progress");
    expect(window.location.pathname).toBe("/progress");
    expect(listener).toHaveBeenLastCalledWith("/progress");

    window.history.replaceState(null, "", "/lost");
    expect(getCurrentPath()).toBe("/library");
    expect(window.location.pathname).toBe("/library");
    unsubscribe();
  });

  it("reacts to browser popstate without creating another history entry", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const listener = vi.fn();
    const unsubscribe = subscribeToNavigation(listener);
    window.history.replaceState(null, "", "/settings");

    window.dispatchEvent(new PopStateEvent("popstate"));

    expect(listener).toHaveBeenCalledWith("/settings");
    expect(pushState).not.toHaveBeenCalled();
    unsubscribe();
  });
});

describe("application navigation", () => {
  it("renders the same destinations in the desktop rail and mobile navigation", () => {
    render(
      <AppShell currentPath="/library">
        <h1>Library index</h1>
      </AppShell>,
    );

    const desktop = screen.getByRole("navigation", {
      name: "Primary navigation",
    });
    const mobile = screen.getByRole("navigation", {
      name: "Mobile navigation",
    });
    const expectedDestinations = APP_ROUTES.map((route) => route.path);
    const desktopLinks = within(desktop).getAllByRole("link");
    const mobileLinks = within(mobile).getAllByRole("link");

    expect(desktopLinks.map((link) => link.getAttribute("href"))).toEqual(
      expectedDestinations,
    );
    expect(mobileLinks.map((link) => link.getAttribute("href"))).toEqual(
      expectedDestinations,
    );
    expect(
      within(desktop).getByRole("link", { name: "Library" }).getAttribute(
        "aria-current",
      ),
    ).toBe("page");
    expect(
      within(mobile).getByRole("link", { name: "Library" }).getAttribute(
        "aria-current",
      ),
    ).toBe("page");

    const main = screen.getByRole("main");
    expect(main.id).toBe("main-content");
    expect(main.textContent).toContain("Library index");
  });

  it("uses native links and activates destinations from the keyboard", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(
      <NavigationRail currentPath="/" onNavigate={onNavigate} />,
    );
    const progressLink = screen.getByRole("link", { name: "Progress" });

    progressLink.focus();
    await user.keyboard("{Enter}");

    expect(document.activeElement).toBe(progressLink);
    expect(progressLink.getAttribute("href")).toBe("/progress");
    expect(onNavigate).toHaveBeenCalledWith("/progress");
  });

  it("marks only the current destination in each standalone navigation", () => {
    const { rerender } = render(
      <MobileNavigation currentPath="/vocabulary" />,
    );

    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent),
    ).toEqual(["Vocabulary"]);

    rerender(<MobileNavigation currentPath="/settings" />);
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent),
    ).toEqual(["Settings"]);
  });
});

describe("AsyncState", () => {
  it("announces loading and errors, exposes retry, and yields ready content", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    const { rerender } = render(
      <AsyncState state="loading" message="Opening your study index." />,
    );

    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("status").textContent).toContain(
      "Opening your study index.",
    );

    rerender(
      <AsyncState
        state="error"
        message="The study index is unavailable."
        actionLabel="Try again"
        onAction={retry}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "The study index is unavailable.",
    );
    expect(retry).toHaveBeenCalledTimes(1);

    rerender(
      <AsyncState state="ready">
        <p>Study index ready</p>
      </AsyncState>,
    );
    expect(screen.getByText("Study index ready").textContent).toBe(
      "Study index ready",
    );
  });
});
