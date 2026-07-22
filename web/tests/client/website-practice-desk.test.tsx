import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { WebsitePracticeDesk } from "../../src/client/components/WebsitePracticeDesk";

afterEach(() => {
  cleanup();
});

describe("WebsitePracticeDesk", () => {
  it("loads the reviewed source directly and switches without copying its content", async () => {
    const user = userEvent.setup();
    render(<WebsitePracticeDesk />);

    const sourceFrame = screen.getByTitle("Breaking News English 原站练习");
    expect(sourceFrame).toHaveAttribute(
      "src",
      "https://breakingnewsenglish.com/",
    );
    expect(screen.getByText("原站可核对")).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText("选择题源"),
      "ielts-org-academic-samples",
    );

    expect(screen.getByTitle("IELTS Academic Sample Test Questions 原站练习")).toHaveAttribute(
      "src",
      "https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test",
    );
    expect(screen.getByRole("link", { name: "原站打开" })).toHaveAttribute(
      "href",
      "https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test",
    );
  });
});
