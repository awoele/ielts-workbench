import { useMemo } from "react";

import { practicePath } from "../../app/router";
import { EvidenceIndex } from "../../components/EvidenceIndex";
import { MediaFrame } from "../../components/MediaFrame";
import { STUDY_PHOTOS } from "../../media/study-photos";
import { findPracticeItem } from "../../practice/question-index";
import { usePracticeInventory } from "../../practice/usePracticeInventory";
import { createQueueStore } from "../../study-loop/queue-store";
import { createStudySessionStore } from "../../study-loop/session-store";

export interface PracticeLandingProps {
  readonly unavailableContent?: boolean;
}

const skillEntries = [
  {
    label: "Listening",
    skill: "listening",
    description: "用音频和答题纸完成一次听力练习。",
    photo: STUDY_PHOTOS.listening,
  },
  {
    label: "Reading",
    skill: "reading",
    description: "阅读原文、作答并核对每道题的证据。",
    photo: STUDY_PHOTOS.reading,
  },
  {
    label: "Writing",
    skill: "writing",
    description: "选题、完成草稿，再进入练习反馈。",
    photo: STUDY_PHOTOS.writing,
  },
  {
    label: "Speaking",
    skill: "speaking",
    description: "用话题卡和转写文本保留可复盘证据。",
    photo: STUDY_PHOTOS.speaking,
  },
] as const;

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

  return (
    <div className="page page--practice practice-landing">
      <header className="practice-landing__header">
        <EvidenceIndex tone="neutral">Practice</EvidenceIndex>
        <h1>{unavailableContent ? "练习不可用" : "练习"}</h1>
        <p>
          {unavailableContent
            ? "这项内容已移除或暂时无法读取。"
            : "按科目选择一项内容，在这里完成作答、提交和核对。"}
        </p>
      </header>

      {unavailableContent ? (
        <a className="button button--primary" href="/library/practice">
          返回练习库
        </a>
      ) : (
        <>
          {local.session || local.queuedContentId ? (
            <section className="practice-landing__next" aria-label="继续学习">
              {local.session ? (
                <a
                  className="surface-card"
                  href={practicePath(local.session.content.contentId)}
                  aria-label={`继续：${local.session.content.title}`}
                >
                  <span className="practice-landing__next-label">继续</span>
                  <strong>{local.session.content.title}</strong>
                  <span className="practice-landing__next-action">继续 →</span>
                </a>
              ) : null}
              {local.queuedContentId ? (
                <a
                  className="surface-card"
                  href={practicePath(local.queuedContentId)}
                  aria-label={`开始稍后练：${queuedPractice?.title ?? "稍后练习"}`}
                >
                  <span className="practice-landing__next-label">稍后练</span>
                  <strong>{queuedPractice?.title ?? "稍后练习"}</strong>
                  <span className="practice-landing__next-action">开始 →</span>
                </a>
              ) : null}
            </section>
          ) : null}
          <nav className="practice-landing__skills" aria-label="按科目选择练习">
            {skillEntries.map((entry) => (
              <a
                className="surface-card"
                data-skill-card
                key={entry.skill}
                aria-label={entry.label}
                href={`/library/practice?skill=${entry.skill}`}
              >
                <MediaFrame
                  {...entry.photo}
                  aspect="thumbnail"
                  label={`${entry.label} visual`}
                />
                <span className="practice-landing__skill-copy">
                  <strong>{entry.label}</strong>
                  <span>{entry.description}</span>
                </span>
              </a>
            ))}
          </nav>
          <a
            className="practice-landing__material surface-card"
            aria-label="使用我的材料"
            href={practicePath("user-material")}
          >
            <span>
              <strong>使用我的材料</strong>
              <span>上传或粘贴题面，使用答题核对、稿纸和练习反馈。</span>
            </span>
            <span className="practice-landing__material-action">打开工作区 →</span>
          </a>
        </>
      )}
    </div>
  );
}
