import { practicePath } from "../../app/router";

export interface PracticeLandingProps {
  readonly unavailableContent?: boolean;
}

const skillEntries = [
  {
    label: "Listening",
    skill: "listening",
    description: "用音频和答题纸完成一次听力练习。",
  },
  {
    label: "Reading",
    skill: "reading",
    description: "阅读原文、作答并核对每道题的证据。",
  },
  {
    label: "Writing",
    skill: "writing",
    description: "选题、完成草稿，再进入练习反馈。",
  },
  {
    label: "Speaking",
    skill: "speaking",
    description: "用话题卡和转写文本保留可复盘证据。",
  },
] as const;

export function PracticeLanding({
  unavailableContent = false,
}: PracticeLandingProps) {
  return (
    <div className="page page--practice practice-landing">
      <header className="practice-landing__header">
        <p className="eyebrow">Practice</p>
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
          <nav className="practice-landing__skills" aria-label="按科目选择练习">
            {skillEntries.map((entry) => (
              <a
                key={entry.skill}
                aria-label={entry.label}
                href={`/library/practice?skill=${entry.skill}`}
              >
                <strong>{entry.label}</strong>
                <span>{entry.description}</span>
              </a>
            ))}
          </nav>
          <a
            className="practice-landing__material"
            aria-label="使用我的材料"
            href={practicePath("user-material")}
          >
            <strong>使用我的材料</strong>
            <span>上传或粘贴题面，使用答题核对、稿纸和练习反馈。</span>
          </a>
        </>
      )}
    </div>
  );
}
