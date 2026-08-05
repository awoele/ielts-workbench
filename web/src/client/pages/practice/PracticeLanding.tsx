import { useMemo } from "react";

import { practicePath } from "../../app/router";
import { skillLabels } from "../../catalog/format";
import {
  EditorialSectionHeader,
  EditorialStoryCard,
  LeadMosaic,
  type EditorialStory,
} from "../../components/editorial";
import {
  photoForCardIndex,
} from "../../media/study-photos";
import {
  findPracticeItem,
  type PracticeIndexItem,
} from "../../practice/question-index";
import { usePracticeInventory } from "../../practice/usePracticeInventory";
import { createQueueStore } from "../../study-loop/queue-store";
import type { StudySession } from "../../study-loop/model";
import { createStudySessionStore } from "../../study-loop/session-store";

export interface PracticeLandingProps {
  readonly unavailableContent?: boolean;
}

const PRACTICE_LEAD_PHOTO_OFFSET = 18;
const PRACTICE_SUBJECT_PHOTO_OFFSET = 24;

const skillStories: readonly EditorialStory[] = [
  {
    id: "practice-listening",
    category: "Listening",
    title: "听力",
    summary: "听完整材料，在答题纸上留下可以核对的答案。",
    meta: ["音频", "题型训练"],
    photo: photoForCardIndex(0, PRACTICE_SUBJECT_PHOTO_OFFSET),
    href: "/library/practice?skill=listening",
    actionLabel: "选择听力练习",
  },
  {
    id: "practice-reading",
    category: "Reading",
    title: "阅读",
    summary: "用原文证据核对答案、同义替换和干扰项。",
    meta: ["Academic", "证据核对"],
    photo: photoForCardIndex(1, PRACTICE_SUBJECT_PHOTO_OFFSET),
    href: "/library/practice?skill=reading",
    actionLabel: "选择阅读练习",
  },
  {
    id: "practice-writing",
    category: "Writing",
    title: "写作",
    summary: "完成 Task 1 或 Task 2，再进入练习反馈与修改。",
    meta: ["Task 1 / 2", "练习反馈"],
    photo: photoForCardIndex(2, PRACTICE_SUBJECT_PHOTO_OFFSET),
    href: "/library/practice?skill=writing",
    actionLabel: "选择写作练习",
  },
  {
    id: "practice-speaking",
    category: "Speaking",
    title: "口语",
    summary: "围绕话题卡完整表达，并保留转写作为复盘证据。",
    meta: ["Part 1 / 2 / 3", "转写复盘"],
    photo: photoForCardIndex(3, PRACTICE_SUBJECT_PHOTO_OFFSET),
    href: "/library/practice?skill=speaking",
    actionLabel: "选择口语练习",
  },
];

export function PracticeLanding({
  unavailableContent = false,
}: PracticeLandingProps) {
  const inventory = usePracticeInventory();
  const local = useMemo(() => {
    if (typeof window === "undefined") {
      return { session: null, queuedContentId: null };
    }
    try {
      return {
        session:
          createStudySessionStore(window.localStorage).listActive()[0] ?? null,
        queuedContentId:
          createQueueStore(window.localStorage).list()[0]?.contentId ?? null,
      };
    } catch {
      return { session: null, queuedContentId: null };
    }
  }, []);
  const queuedPractice =
    local.queuedContentId === null
      ? null
      : findPracticeItem(inventory.items, local.queuedContentId);
  const firstPractice = inventory.items[0] ?? null;
  const primaryStory = buildPrimaryStory(local.session, queuedPractice, firstPractice);
  const secondaryStories = buildSecondaryStories(
    local.session,
    local.queuedContentId,
    queuedPractice,
  );

  if (unavailableContent) {
    return (
      <div className="page page--practice editorial-index practice-index">
        <EditorialSectionHeader
          eyebrow="Practice"
          title="练习不可用"
          description="这项内容已移除或暂时无法读取。"
          actionLabel="返回题库"
          actionHref="/library/practice"
          headingLevel={1}
        />
      </div>
    );
  }

  return (
    <div className="page page--practice editorial-index practice-index">
      <EditorialSectionHeader
        eyebrow="Practice"
        title="练习"
        headingLevel={1}
        description="选一项内容，完成作答、核对和复盘。"
        actionLabel="查看全部题库"
        actionHref="/library/practice"
      />

      {primaryStory ? (
        <section className="practice-index__lead" aria-label="继续或开始练习">
          <LeadMosaic primary={primaryStory} secondary={secondaryStories} />
        </section>
      ) : inventory.status === "loading" ? (
        <section className="practice-index__loading" aria-label="正在载入练习">
          <div className="skeleton skeleton--title" />
          <div className="skeleton skeleton--line" />
        </section>
      ) : null}

      <nav className="practice-index__tools" aria-label="学习工具">
        <a href={practicePath("user-material")}>
          <span>My material</span>
          <strong>用自己的材料作答</strong>
        </a>
        <a href="/library/editorial">
          <span>Editorial</span>
          <strong>搜索并生成外刊精读</strong>
        </a>
        <a href="/review/vocabulary">
          <span>Vocabulary</span>
          <strong>摘录并复习词卡</strong>
        </a>
      </nav>

      <section className="practice-index__subjects" aria-labelledby="practice-subjects-title">
        <EditorialSectionHeader
          id="practice-subjects-title"
          eyebrow="Subject desks"
          title="按科目练习"
          description="每项练习都回到同一套作答与复盘流程。"
        />
        <div className="editorial-feed-grid editorial-feed-grid--four">
          {skillStories.map((story) => (
            <div data-skill-card key={story.id}>
              <EditorialStoryCard story={story} headingLevel={3} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function buildPrimaryStory(
  session: StudySession | null,
  queuedPractice: PracticeIndexItem | null,
  firstPractice: PracticeIndexItem | null,
): EditorialStory | null {
  if (session) {
    return {
      id: `resume-${session.id}`,
      category: "Continue",
      title: session.content.title,
      summary: "回到上次停下的位置，已填写的答案仍在本机。",
      meta: ["进行中"],
      photo: photoForCardIndex(0, PRACTICE_LEAD_PHOTO_OFFSET),
      href: practicePath(session.content.contentId),
      actionLabel: "继续",
    };
  }
  if (queuedPractice) return storyForPracticeItem(queuedPractice, "Up next", 0);
  if (firstPractice) return storyForPracticeItem(firstPractice, "Start here", 0);
  return null;
}

function buildSecondaryStories(
  session: StudySession | null,
  queuedContentId: string | null,
  queuedPractice: PracticeIndexItem | null,
): readonly EditorialStory[] {
  if (!session || queuedContentId === null) return [];
  if (queuedPractice) {
    return [storyForPracticeItem(queuedPractice, "Saved for later", 1)];
  }
  return [
    {
      id: `queued-${queuedContentId}`,
      category: "Saved for later",
      title: "稍后练习",
      summary: "队列里的下一项内容。",
      meta: ["稍后练"],
      photo: photoForCardIndex(1, PRACTICE_LEAD_PHOTO_OFFSET),
      href: practicePath(queuedContentId),
      actionLabel: "开始",
    },
  ];
}

function storyForPracticeItem(
  item: PracticeIndexItem,
  category: string,
  index: number,
): EditorialStory {
  return {
    id: item.id,
    category,
    title: item.title,
    summary: `${item.sourceLabel} · ${item.taskType.replaceAll("_", " ")}`,
    meta: [
      item.skills.map((skill) => skillLabels[skill]).join(" / "),
      item.questionCount === null ? "自助核对" : `${item.questionCount} 题`,
    ],
    photo: photoForCardIndex(index, PRACTICE_LEAD_PHOTO_OFFSET),
    href: practicePath(item.id),
    actionLabel: "开始",
  };
}
