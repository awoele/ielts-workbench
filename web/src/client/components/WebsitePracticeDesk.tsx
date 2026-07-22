import { useMemo, useState } from "react";

import {
  ZHIHU_ARTICLE_URL,
  ZHIHU_PRACTICE_SOURCES,
} from "../practice/zhihu-practice-sources";

export function WebsitePracticeDesk() {
  const [selectedSourceId, setSelectedSourceId] = useState(
    ZHIHU_PRACTICE_SOURCES.find(
      (source) => source.id === "breaking-news-english",
    )?.id ?? ZHIHU_PRACTICE_SOURCES[0]?.id ?? "",
  );
  const selectedSource = useMemo(
    () =>
      ZHIHU_PRACTICE_SOURCES.find(
        (source) => source.id === selectedSourceId,
      ) ?? ZHIHU_PRACTICE_SOURCES[0],
    [selectedSourceId],
  );

  if (selectedSource === undefined) {
    return null;
  }

  return (
    <section className="website-practice-desk" aria-labelledby="website-practice-desk-title">
      <header className="skill-notebook__header">
        <div>
          <p className="eyebrow">Live source practice</p>
          <h2 id="website-practice-desk-title">知乎题源 · 原站训练台</h2>
        </div>
        <p>
          从知乎文章实际列出的站点中筛出 12 个有题目或自检功能的来源。
          本站优先尝试直接嵌入原站页面，不复制题面、答案或音频；禁止嵌入时使用“原站打开”。
        </p>
      </header>

      <div className="website-practice-desk__toolbar">
        <label className="field">
          <span>选择题源</span>
          <select
            value={selectedSource.id}
            onChange={(event) => setSelectedSourceId(event.currentTarget.value)}
          >
            {ZHIHU_PRACTICE_SOURCES.map((source) => (
              <option key={source.id} value={source.id}>
                {source.title} · {source.owner}
              </option>
            ))}
          </select>
        </label>
        <div className="website-practice-desk__actions">
          <a href={selectedSource.url} target="_blank" rel="noreferrer">
            原站打开
          </a>
          <a href={ZHIHU_ARTICLE_URL} target="_blank" rel="noreferrer">
            查看知乎原清单
          </a>
        </div>
      </div>

      <div className="website-practice-desk__meta">
        <strong>{selectedSource.selfCheck ? "原站可核对" : "原站有题目/范例"}</strong>
        <span>{selectedSource.skills.join(" / ")}</span>
        <p>{selectedSource.note}</p>
      </div>

      <div className="website-practice-desk__frame">
        <iframe
          key={selectedSource.url}
          src={selectedSource.url}
          title={`${selectedSource.title} 原站练习`}
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
        />
        <p>
          如果原站设置了禁止嵌入，浏览器会显示空白或“拒绝连接”；使用上方“原站打开”即可，本站不会绕过限制。
        </p>
      </div>
    </section>
  );
}
