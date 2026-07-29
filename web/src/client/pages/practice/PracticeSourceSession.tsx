import { useState } from "react";

import { formatDuration, skillLabels } from "../../catalog/format";
import {
  findPracticeItem,
  type OfficialPracticeIndexItem,
  type WebsitePracticeIndexItem,
} from "../../practice/question-index";
import { usePracticeInventory } from "../../practice/usePracticeInventory";
import { PracticeLanding } from "./PracticeLanding";

const OFFICIAL_DRAFTS_KEY = "ielts-workbench.official-drafts.v1";

export interface PracticeSourceSessionProps {
  readonly contentId: string;
}

export function PracticeSourceSession({ contentId }: PracticeSourceSessionProps) {
  const inventory = usePracticeInventory();
  const selected = findPracticeItem(inventory.items, contentId);

  if (inventory.status === "loading") {
    return (
      <div className="page page--practice">
        <section className="async-state" role="status">
          <p className="status-signal">正在加载练习</p>
        </section>
      </div>
    );
  }

  if (selected === null || selected.kind === "direct") {
    return <PracticeLanding unavailableContent />;
  }

  return (
    <div className="page page--practice practice-source-session">
      <header className="practice-source-session__header">
        <a className="text-action" aria-label="返回练习库" href="/library/practice">
          ← 返回练习库
        </a>
        <p className="eyebrow">
          {selected.kind === "official" ? "IELTS official sample" : "Original source"}
        </p>
        <h1>{selected.title}</h1>
        <p>{selected.sourceLabel}</p>
      </header>

      {selected.kind === "official" ? (
        <OfficialSourceWorkspace key={selected.item.exercise_id} item={selected} />
      ) : (
        <WebsiteSourceWorkspace item={selected} />
      )}
    </div>
  );
}

function OfficialSourceWorkspace({
  item,
}: {
  readonly item: OfficialPracticeIndexItem;
}) {
  const [responses, setResponses] = useState<Record<string, string>>(() =>
    loadOfficialResponses(item.item.exercise_id),
  );
  const [saveState, setSaveState] = useState<"idle" | "saved" | "error">("idle");
  const document = item.item.resources.find(
    (resource) =>
      resource.role === "question_document" ||
      resource.media_type === "application/pdf",
  );
  const audio = item.item.resources.find((resource) =>
    resource.media_type.startsWith("audio/"),
  );

  if (document === undefined) {
    return (
      <section className="async-state async-state--error" role="status">
        <p className="status-signal">练习不可用</p>
        <p>这项官方任务暂时没有可打开的题目文件。</p>
      </section>
    );
  }

  const page = document.page_start ?? 1;
  const documentUrl = `${document.url}#page=${page}`;

  return (
    <section className="practice-source-workspace practice-source-viewer" aria-label="官方样题作答区">
      <div className="practice-source-viewer__meta">
        <span>{skillLabels[item.item.skill]}</span>
        <span>{formatTaskType(item.item.task_type)}</span>
        <span>{item.item.question_count} 题</span>
        <span>{formatDuration(item.item.duration_seconds)}</span>
        <span>
          PDF 第 {page}
          {document.page_end !== undefined && document.page_end !== page
            ? `–${document.page_end}`
            : ""}{" "}
          页
        </span>
      </div>
      {audio === undefined ? null : (
        <audio controls preload="none">
          <source src={audio.url} type={audio.media_type} />
        </audio>
      )}
      <iframe
        src={documentUrl}
        title={`${item.title} IELTS.org 官方题目`}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <form
        className="official-response-pad"
        onSubmit={(event) => {
          event.preventDefault();
          setSaveState(
            saveOfficialResponses(item.item.exercise_id, responses) ? "saved" : "error",
          );
        }}
      >
        <header>
          <h2>作答</h2>
        </header>
        <div className="official-response-pad__fields">
          {item.item.response_schema.fields.map((field) => (
            <label
              className={field.kind === "long_text" ? "official-response-pad__field--long" : undefined}
              key={field.field_id}
            >
              <span>{field.label}</span>
              {field.kind === "long_text" ? (
                <textarea
                  rows={8}
                  value={responses[field.field_id] ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setResponses((current) => ({ ...current, [field.field_id]: value }));
                    setSaveState("idle");
                  }}
                />
              ) : (
                <input
                  type="text"
                  value={responses[field.field_id] ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setResponses((current) => ({ ...current, [field.field_id]: value }));
                    setSaveState("idle");
                  }}
                />
              )}
            </label>
          ))}
        </div>
        <div className="official-response-pad__actions">
          <button type="submit">保存本次作答</button>
          {saveState === "saved" ? <p role="status">已保存</p> : null}
          {saveState === "error" ? (
            <p className="field-error" role="alert">
              保存失败，请检查浏览器存储设置。
            </p>
          ) : null}
        </div>
      </form>
      <footer className="practice-source-viewer__footer">
        <a href={documentUrl} target="_blank" rel="noopener noreferrer">
          打开官方原件
        </a>
      </footer>
    </section>
  );
}

function WebsiteSourceWorkspace({
  item,
}: {
  readonly item: WebsitePracticeIndexItem;
}) {
  return (
    <section className="practice-source-workspace practice-source-viewer" aria-label="原站练习区">
      <div className="practice-source-viewer__meta">
        <span>{item.skills.map((skill) => skillLabels[skill]).join(" / ")}</span>
        <span>{formatTaskType(item.taskType)}</span>
        <span>{item.selfCheck ? "原站核对" : "原站练习"}</span>
      </div>
      {item.item.embedMode === "iframe" ? (
        <iframe
          key={item.item.url}
          src={item.item.url}
          title={`${item.title} 原站练习`}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
        />
      ) : (
        <div className="practice-source-viewer__unavailable" role="status">
          <strong>该网站不允许嵌入其他页面。</strong>
        </div>
      )}
      <footer className="practice-source-viewer__footer">
        <a href={item.item.url} target="_blank" rel="noopener noreferrer">
          打开原站
        </a>
      </footer>
    </section>
  );
}

function formatTaskType(taskType: string): string {
  return taskType.replaceAll("_", " ").replaceAll("-", " ");
}

function loadOfficialResponses(exerciseId: string): Record<string, string> {
  try {
    const stored = window.localStorage.getItem(OFFICIAL_DRAFTS_KEY);
    if (stored === null) return {};
    const parsed = JSON.parse(stored) as Record<string, { responses?: unknown }>;
    const responses = parsed[exerciseId]?.responses;
    if (typeof responses !== "object" || responses === null) return {};
    return Object.fromEntries(
      Object.entries(responses).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

function saveOfficialResponses(
  exerciseId: string,
  responses: Record<string, string>,
): boolean {
  try {
    const stored = window.localStorage.getItem(OFFICIAL_DRAFTS_KEY);
    const parsed = stored === null ? {} : (JSON.parse(stored) as Record<string, unknown>);
    window.localStorage.setItem(
      OFFICIAL_DRAFTS_KEY,
      JSON.stringify({
        ...parsed,
        [exerciseId]: { responses, savedAt: new Date().toISOString() },
      }),
    );
    return true;
  } catch {
    return false;
  }
}
