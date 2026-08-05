import {
  EditorialEmptyState,
  EditorialSectionHeader,
  EditorialStoryCard,
  LeadMosaic,
  LatestStrip,
  SignalBand,
  type EditorialStory,
  type LatestStripItem,
} from "../components/editorial";
import {
  navigate,
  resolveAppRoute,
} from "../app/router";
import {
  photoForPracticeItem,
  STUDY_PHOTOS,
  type StudyPhoto,
} from "../media/study-photos";
import type { TodayTask } from "../study-loop/model";
import {
  chooseTodayPractice,
  useTodayPlan,
} from "../study-loop/useTodayPlan";

export { PREFERRED_TODAY_SET_ID } from "../study-loop/today-planner";
export { chooseTodayPractice };

export interface TodayPageProps {
  readonly onOpenPractice: (contentId: string) => void;
}

const skillStories: readonly EditorialStory[] = [
  {
    id: "today-skill-listening",
    category: "Listening",
    title: "听清信息，再把答案留在纸面上",
    summary: "进入听力题库，按题型和来源挑选下一组练习。",
    meta: ["音频训练", "站内作答"],
    photo: STUDY_PHOTOS.listening,
    href: "/library/practice?skill=listening",
    actionLabel: "浏览听力",
  },
  {
    id: "today-skill-reading",
    category: "Reading",
    title: "从段落证据找到唯一成立的答案",
    summary: "完成阅读、提交核对，再把错因带进复盘。",
    meta: ["Academic", "证据核对"],
    photo: STUDY_PHOTOS.reading,
    href: "/library/practice?skill=reading",
    actionLabel: "浏览阅读",
  },
  {
    id: "today-skill-writing",
    category: "Writing",
    title: "把想法写成可修改的英语",
    summary: "保留草稿与练习反馈，下一轮只改最关键的问题。",
    meta: ["Task 1 / 2", "练习反馈"],
    photo: STUDY_PHOTOS.writing,
    href: "/library/practice?skill=writing",
    actionLabel: "浏览写作",
  },
  {
    id: "today-skill-speaking",
    category: "Speaking",
    title: "用一次完整表达留下复盘证据",
    summary: "从话题卡开始，记录转写、词汇和下一次改法。",
    meta: ["Part 1 / 2 / 3", "口语练习"],
    photo: STUDY_PHOTOS.speaking,
    href: "/library/practice?skill=speaking",
    actionLabel: "浏览口语",
  },
];

export function TodayPage({ onOpenPractice }: TodayPageProps) {
  const plan = useTodayPlan();
  const [primary, ...secondary] = plan.tasks;

  const openHref = (href: string): void => {
    const route = resolveAppRoute(href).route;
    if (route.id === "practice-content" && route.params.contentId) {
      onOpenPractice(route.params.contentId);
      return;
    }
    navigate(href);
  };

  const primaryStory = primary ? storyForTask(primary, true) : null;
  const secondaryStories = secondary.map((task) => storyForTask(task, false));
  const latestItems = buildLatestItems(plan.tasks);

  return (
    <div className="page page--today editorial-index today-index">
      {primaryStory ? (
        <section className="today-index__lead" data-today-hero>
          <LeadMosaic
            primary={primaryStory}
            secondary={secondaryStories}
            onNavigate={openHref}
          />
        </section>
      ) : null}

      {!primary &&
      (plan.cloudState === "loading" || plan.inventoryStatus === "loading") ? (
        <section className="today-index__loading" aria-label="正在准备今日任务">
          <div className="skeleton skeleton--title" />
          <div className="skeleton skeleton--line" />
        </section>
      ) : null}

      {!primary &&
      plan.cloudState !== "loading" &&
      plan.inventoryStatus !== "loading" ? (
        <EditorialEmptyState
          title="今日任务暂时无法载入"
          description="重新读取本机进度与练习目录。"
          actionLabel="重新加载"
          onAction={plan.retry}
        />
      ) : null}

      <section className="today-index__latest" aria-label="学习入口">
        <EditorialSectionHeader
          eyebrow="Latest"
          title="接着做什么"
          description="练习、复盘与精读保持在同一条学习路径里。"
        />
        <LatestStrip items={latestItems} onNavigate={openHref} />
      </section>

      <section className="today-index__library" aria-labelledby="today-library-title">
        <EditorialSectionHeader
          id="today-library-title"
          eyebrow="Practice Library"
          title="四科练习"
          description="从一个明确科目开始，完成后直接核对与复盘。"
          actionLabel="查看全部题库"
          actionHref="/library/practice"
          onNavigate={openHref}
        />
        <div className="editorial-feed-grid editorial-feed-grid--four">
          {skillStories.map((story) => (
            <EditorialStoryCard
              key={story.id}
              story={story}
              headingLevel={3}
              onNavigate={openHref}
            />
          ))}
        </div>
      </section>

      <SignalBand
        eyebrow="Study signal"
        title="今天先完成一件有证据的事"
        summary="任务优先级来自未完成练习、到期复习、稍后练与当前学习记录。"
        stats={[
          {
            label: "今日安排",
            value: String(plan.tasks.length),
            note: "项",
          },
          {
            label: "当前优先级",
            value: primary ? String(primary.priority).padStart(2, "0") : "—",
            note: "先完成再复盘",
          },
          {
            label: "进度来源",
            value: plan.cloudState === "ready" ? "SYNC" : "LOCAL",
            note: plan.cloudState === "ready" ? "云端与本机" : "本机记录",
          },
        ]}
        actionLabel={primary?.actionLabel}
        actionHref={primary?.href}
        onNavigate={openHref}
      />
    </div>
  );
}

function storyForTask(task: TodayTask, eager: boolean): EditorialStory {
  return {
    id: task.id,
    category: taskCategory(task),
    title: task.title,
    summary: taskSummary(task),
    meta: [taskMeta(task)],
    photo: photoForTask(task, eager),
    href: task.href,
    actionLabel: task.actionLabel,
  };
}

function photoForTask(task: TodayTask, primary: boolean): StudyPhoto {
  const route = resolveAppRoute(task.href).route;
  if (route.id === "practice-content" && route.params.contentId) {
    return photoForPracticeItem(route.params.contentId, ["reading"]);
  }
  if (task.kind === "due-review") return STUDY_PHOTOS.vocabulary;
  if (task.kind === "queue") return STUDY_PHOTOS.library;
  return primary ? STUDY_PHOTOS.today : STUDY_PHOTOS.editorial;
}

function taskCategory(task: TodayTask): string {
  switch (task.kind) {
    case "resume-session":
      return "Continue";
    case "due-review":
      return "Review";
    case "queue":
      return "Up next";
    case "coach":
      return "Coach pick";
    case "diagnostic":
      return "Practice";
  }
}

function taskSummary(task: TodayTask): string {
  switch (task.kind) {
    case "resume-session":
      return "从上次停下的位置继续，不丢失已经留下的答案。";
    case "due-review":
      return "先处理已经到期的错题和词汇，再开始新内容。";
    case "queue":
      return "这是稍后练队列里最靠前的一项。";
    case "coach":
      return "根据已有学习证据安排的下一次练习。";
    case "diagnostic":
      return "用一组完整练习建立下一轮复盘证据。";
  }
}

function taskMeta(task: TodayTask): string {
  return task.kind === "due-review"
    ? `${task.sourceIds.length} 项到期`
    : `优先级 ${task.priority}`;
}

function buildLatestItems(tasks: readonly TodayTask[]): readonly LatestStripItem[] {
  const nextTask = tasks[0];
  return [
    {
      id: "latest-task",
      kicker: "Next task",
      title: nextTask?.title ?? "选择一项短练习",
      href: nextTask?.href ?? "/library/practice",
      meta: nextTask ? nextTask.actionLabel : "打开题库",
    },
    {
      id: "latest-mistakes",
      kicker: "Mistakes",
      title: "回到错题证据",
      href: "/review/mistakes",
      meta: "复盘",
    },
    {
      id: "latest-vocabulary",
      kicker: "Vocabulary",
      title: "复习摘录词卡",
      href: "/review/vocabulary",
      meta: "主动回忆",
    },
    {
      id: "latest-editorial",
      kicker: "Editorial",
      title: "搜索一篇英文文章",
      href: "/library/editorial",
      meta: "精读",
    },
  ];
}
