import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PRIMARY_NAV_ROUTES,
  attemptReviewPath,
  editorialArticlePath,
  getCurrentRoute,
  navigate,
  practicePath,
  resolveAppRoute,
  subscribeToNavigation,
} from "../../src/client/app/router";
import { AppShell } from "../../src/client/components/AppShell";
import { AsyncState } from "../../src/client/components/AsyncState";
import { NavigationRail } from "../../src/client/components/NavigationRail";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("client router", () => {
  it("recognizes the learning-loop routes, dynamic descendants, and legacy redirects", () => {
    expect(PRIMARY_NAV_ROUTES.map(({ path, label }) => [path, label])).toEqual([
      ["/", "今日"],
      ["/practice", "练习"],
      ["/review", "复盘"],
      ["/library", "资料库"],
    ]);

    expect(resolveAppRoute("/practice/direct%3Aset-1").route).toMatchObject({
      id: "practice-content",
      primaryPath: "/practice",
      params: { contentId: "direct:set-1" },
    });
    expect(resolveAppRoute("/library/practice?skill=reading").route).toMatchObject({
      id: "library-practice",
      primaryPath: "/library",
    });
    expect(resolveAppRoute("/library/editorial").route).toMatchObject({
      id: "library-editorial",
      primaryPath: "/library",
    });
    expect(resolveAppRoute("/library/editorial/city-gardens").route).toMatchObject({
      id: "editorial-reader",
      primaryPath: "/library",
      params: { articleSlug: "city-gardens" },
    });
    expect(editorialArticlePath("city-gardens")).toBe(
      "/library/editorial/city-gardens",
    );
    expect(resolveAppRoute("/review/history").route.primaryPath).toBe(
      "/review",
    );
    expect(resolveAppRoute("/review/mistakes").route.id).toBe(
      "review-mistakes",
    );
    expect(
      resolveAppRoute("/review/history/attempt%3Aone").route,
    ).toMatchObject({
      id: "review-history-attempt",
      params: { attemptId: "attempt:one" },
      primaryPath: "/review",
    });
    expect(attemptReviewPath("attempt:one")).toBe(
      "/review/history/attempt%3Aone",
    );
    expect(resolveAppRoute("/not-a-client-route").route.id).toBe(
      "not-found",
    );
    expect(resolveAppRoute("/library/").redirectTo).toBe("/library");
  });

  it("canonicalizes old links without dropping the selected item", () => {
    expect(resolveAppRoute("/vocabulary").redirectTo).toBe(
      "/review/vocabulary",
    );
    expect(resolveAppRoute("/progress").redirectTo).toBe("/review/history");
    expect(
      resolveAppRoute(
        "/practice?item=direct%3Aoriginal-reading-pocket-wetlands-v1",
      ).redirectTo,
    ).toBe("/practice/direct%3Aoriginal-reading-pocket-wetlands-v1");
    expect(practicePath("website:mentor-roman-tunnels")).toBe(
      "/practice/website%3Amentor-roman-tunnels",
    );
  });

  it("uses pushState, publishes a route, and canonicalizes legacy URLs", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const listener = vi.fn();
    const unsubscribe = subscribeToNavigation(listener);

    navigate("/library/practice?skill=reading");

    expect(pushState).toHaveBeenCalledWith(
      null,
      "",
      "/library/practice?skill=reading",
    );
    expect(window.location.pathname).toBe("/library/practice");
    expect(window.location.search).toBe("?skill=reading");
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "library-practice" }),
    );

    window.history.replaceState(null, "", "/progress");
    expect(getCurrentRoute().id).toBe("review-history");
    expect(window.location.pathname).toBe("/review/history");
    unsubscribe();
  });

  it("renders not found without silently rewriting an unknown URL", () => {
    window.history.replaceState(null, "", "/lost-page");

    expect(getCurrentRoute().id).toBe("not-found");
    expect(window.location.pathname).toBe("/lost-page");
  });

  it("reacts to browser popstate without creating another history entry", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const listener = vi.fn();
    const unsubscribe = subscribeToNavigation(listener);
    window.history.replaceState(null, "", "/settings");

    window.dispatchEvent(new PopStateEvent("popstate"));

    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ id: "settings" }),
    );
    expect(pushState).not.toHaveBeenCalled();
    unsubscribe();
  });
});

describe("application navigation", () => {
  it("renders one responsive primary navigation with every destination", () => {
    render(
      <AppShell currentRoute={resolveAppRoute("/library").route}>
        <h1>Library index</h1>
      </AppShell>,
    );

    const navigation = screen.getByRole("navigation", {
      name: "主导航",
    });
    expect(
      screen
        .getByRole("link", { name: "IELTS workbench" })
        .getAttribute("href"),
    ).toBe("/");
    expect(screen.getByText("Learn English with evidence").textContent).toBe(
      "Learn English with evidence",
    );
    expect(
      screen.getByRole("link", { name: "搜索题库" }).getAttribute("href"),
    ).toBe("/library/practice?focus=search");
    expect(
      screen.getByRole("link", { name: "今日继续" }).getAttribute("href"),
    ).toBe("/practice");
    const expectedDestinations = PRIMARY_NAV_ROUTES.map((route) => route.path);
    const links = within(navigation).getAllByRole("link");

    expect(links).toHaveLength(4);
    expect(links.map((link) => link.textContent)).toEqual([
      "今日",
      "练习",
      "复盘",
      "资料库",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      expectedDestinations,
    );
    expect(
      within(navigation).getByRole("link", { name: "资料库" }).getAttribute(
        "aria-current",
      ),
    ).toBe("page");

    const settingsLink = screen.getByRole("link", { name: "设置" });
    expect(settingsLink.getAttribute("href")).toBe("/settings");
    expect(navigation.contains(settingsLink)).toBe(false);
    expect(settingsLink.classList.contains("site-masthead__settings")).toBe(true);
    expect(
      document.querySelector(".site-masthead__channel-row"),
    ).not.toBeNull();

    const main = screen.getByRole("main");
    expect(main.id).toBe("main-content");
    expect(main.textContent).toContain("Library index");
  });

  it("uses native links and activates destinations from the keyboard", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(
      <NavigationRail
        currentRoute={resolveAppRoute("/").route}
        onNavigate={onNavigate}
      />,
    );
    const reviewLink = screen.getByRole("link", { name: "复盘" });

    reviewLink.focus();
    await user.keyboard("{Enter}");

    expect(document.activeElement).toBe(reviewLink);
    expect(reviewLink.getAttribute("href")).toBe("/review");
    expect(onNavigate).toHaveBeenCalledWith("/review");
  });

  it("marks a primary destination for each descendant and keeps settings secondary", () => {
    const { rerender } = render(
      <NavigationRail
        currentRoute={resolveAppRoute("/review/vocabulary").route}
      />,
    );

    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent),
    ).toEqual(["复盘"]);

    rerender(
      <NavigationRail currentRoute={resolveAppRoute("/settings").route} />,
    );
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map((link) => link.textContent),
    ).toEqual(["设置"]);
  });

  it("opens and closes the compact navigation with clear Chinese controls", async () => {
    const user = userEvent.setup();
    render(<NavigationRail currentRoute={resolveAppRoute("/").route} />);

    const toggle = screen.getByRole("button", { name: "打开导航" });
    const navigation = screen.getByRole("navigation", { name: "主导航" });

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(navigation.getAttribute("data-open")).toBe("false");

    await user.click(toggle);
    expect(
      screen
        .getByRole("button", { name: "关闭导航" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(navigation.getAttribute("data-open")).toBe("true");

    await user.keyboard("{Escape}");
    expect(
      screen
        .getByRole("button", { name: "打开导航" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "打开导航" }),
    );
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
