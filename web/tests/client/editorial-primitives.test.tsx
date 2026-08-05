import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DetailShell,
  EditorialEmptyState,
  EditorialSectionHeader,
  EditorialStoryCard,
  LatestStrip,
  LeadMosaic,
  SignalBand,
  type EditorialStory,
} from "../../src/client/components/editorial";

afterEach(cleanup);

const story: EditorialStory = {
  id: "ancient-pigments",
  category: "Reading",
  title: "Ancient Pigments",
  summary: "Trace the evidence behind durable colour.",
  meta: ["20 min", "12 questions"],
  photo: {
    src: "/assets/ancient-pigments.webp",
    alt: "A mountain reflected in a calm lake",
    focalPoint: "50% 42%",
    credit: "awoelexuan.com — user-owned photography",
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-014.jpg",
    license: "User-owned; authorized for IELTS Workbench on 2026-08-05",
  },
  href: "/practice/direct%3Aancient-pigments",
  actionLabel: "开始练习",
};

describe("editorial presentation primitives", () => {
  it("renders a section heading and preserves modified link clicks", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(
      <EditorialSectionHeader
        actionHref="/library/practice"
        actionLabel="查看全部"
        description="按证据练习，而不是刷数量。"
        eyebrow="Practice library"
        onNavigate={onNavigate}
        title="练习题库"
      />,
    );

    expect(screen.getByRole("heading", { name: "练习题库" })).toBeVisible();
    const action = screen.getByRole("link", { name: "查看全部" });
    expect(action).toHaveAttribute("href", "/library/practice");
    await user.click(action);
    expect(onNavigate).toHaveBeenCalledWith("/library/practice");

    onNavigate.mockClear();
    fireEvent.click(action, { button: 1 });
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("renders an open story unit without dashboard-card classes", () => {
    const { container } = render(<EditorialStoryCard story={story} />);

    const article = screen.getByRole("article");
    expect(article).toHaveAttribute("data-editorial-story", story.id);
    expect(screen.getByRole("heading", { name: story.title })).toBeVisible();
    expect(screen.getByRole("link", { name: "开始练习" })).toHaveAttribute(
      "href",
      story.href,
    );
    expect(container.querySelector(".surface-card")).toBeNull();
    expect(container.querySelector(".stat-card")).toBeNull();
  });

  it("renders the lead mosaic, latest strip, and a single signal band", () => {
    render(
      <>
        <LeadMosaic primary={story} secondary={[{ ...story, id: "second", title: "Review the evidence" }]} />
        <LatestStrip
          items={[
            {
              id: "due-words",
              kicker: "Vocabulary",
              title: "8 个词今天到期",
              href: "/review/vocabulary",
              meta: "Today",
            },
          ]}
        />
        <SignalBand
          actionHref="/review"
          actionLabel="开始复盘"
          stats={[{ label: "待复盘", value: "6", note: "道错题" }]}
          summary="把一次作答变成下一次进步。"
          title="本周证据"
        />
      </>,
    );

    expect(document.querySelector("[data-lead-mosaic]")).not.toBeNull();
    expect(screen.getByRole("region", { name: "学习动态" })).toBeVisible();
    const signal = screen.getByRole("region", { name: "本周证据" });
    expect(within(signal).getByText("6")).toHaveClass("signal-band__value");
  });

  it("does not reserve an empty secondary column for a solo lead", () => {
    const { container } = render(<LeadMosaic primary={story} secondary={[]} />);

    expect(container.querySelector("[data-lead-mosaic]")).toHaveAttribute(
      "data-secondary-count",
      "0",
    );
    expect(container.querySelector(".lead-mosaic__secondary")).toBeNull();
  });

  it("provides article and complementary landmarks in the detail shell", () => {
    render(
      <DetailShell
        dek="Read first, answer second, review with evidence."
        eyebrow="Original practice"
        main={<p>Passage text</p>}
        meta={["20 min", "12 questions"]}
        rail={<p>Answer sheet</p>}
        title="Ancient Pigments"
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Ancient Pigments" })).toBeVisible();
    expect(screen.getByRole("article", { name: "Ancient Pigments" })).toHaveTextContent("Passage text");
    expect(screen.getByRole("complementary", { name: "学习工具" })).toHaveTextContent("Answer sheet");
    expect(document.querySelector("[data-detail-shell]")).not.toBeNull();
  });

  it("uses a retry button for actionable empty states", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <EditorialEmptyState
        actionLabel="重新加载"
        description="题库暂时不可用。"
        onAction={onAction}
        title="还没有可显示的练习"
      />,
    );

    await user.click(screen.getByRole("button", { name: "重新加载" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
