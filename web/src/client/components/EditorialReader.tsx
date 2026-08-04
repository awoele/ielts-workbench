import type {
  EditorialAsset,
  EditorialReaderDocument,
} from "../../shared/editorial";
import { editorialAssetPath } from "../editorial/api";
import { STUDY_PHOTOS } from "../media/study-photos";
import type { EditorialExpression } from "../review/repository";
import { MediaFrame } from "./MediaFrame";

function publishedDate(value: string | null): string | null {
  if (value === null) return null;
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(value));
  } catch {
    return null;
  }
}

function expressionKind(kind: EditorialExpression["kind"]): string {
  switch (kind) {
    case "word":
      return "WORD";
    case "phrase":
      return "PHRASE";
    case "sentence":
      return "SENTENCE";
  }
}

export interface EditorialReaderProps {
  readonly document: EditorialReaderDocument;
  readonly assets: readonly EditorialAsset[];
  readonly savedExpressionIds: ReadonlySet<string>;
  readonly saveMessage: string | null;
  readonly deleteConfirmationOpen: boolean;
  readonly deleting: boolean;
  readonly deleteMessage: string | null;
  onSaveExpression(expression: EditorialExpression): void;
  onRequestDelete(): void;
  onCancelDelete(): void;
  onConfirmDelete(): void;
}

export function EditorialReader({
  document,
  assets,
  savedExpressionIds,
  saveMessage,
  deleteConfirmationOpen,
  deleting,
  deleteMessage,
  onSaveExpression,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: EditorialReaderProps) {
  const date = publishedDate(document.source.published_at);
  const sourceMeta = [document.source.author, document.source.publisher, date]
    .filter((value): value is string => value !== null)
    .join(" · ");
  const heroAsset = assets.find((asset) => asset.kind === "image");
  const heroPhoto = heroAsset
    ? {
        src: editorialAssetPath(document.article_slug, heroAsset.id),
        alt: `${document.title_zh} · 文章图片`,
        focalPoint: "50% 50%",
      }
    : STUDY_PHOTOS.editorial;

  return (
    <article className="editorial-reader" aria-labelledby="editorial-reader-title">
      <header className="editorial-reader__masthead">
        <div className="editorial-reader__topline">
          <a className="editorial-reader__back" href="/library/editorial">
            ← 返回外刊
          </a>
          <span>IELTS {document.baseline_band.toFixed(1)}</span>
        </div>
        <p className="editorial-reader__source-name">{document.source.publisher}</p>
        <h1 id="editorial-reader-title">{document.title_en}</h1>
        <h2 lang="zh-CN">{document.title_zh}</h2>
        <p className="editorial-reader__dek" lang="zh-CN">
          {document.dek_zh}
        </p>
        <MediaFrame
          {...heroPhoto}
          aspect="reader"
          className="editorial-reader__hero"
          label="Editorial visual"
        />
        <div className="editorial-reader__source">
          <div>
            <p>{sourceMeta}</p>
            <p>{document.source.citation}</p>
          </div>
          <a
            className="button button--quiet"
            href={document.source.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            阅读来源原文
          </a>
        </div>
        <p className="editorial-reader__level-note" lang="zh-CN">
          {document.level_note_zh}
        </p>
      </header>

      <nav className="editorial-reader__jump" aria-label="文章章节">
        <ol>
          {document.sections.map((section, index) => (
            <li key={section.id}>
              <a href={`#editorial-section-${section.id}`}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                {section.heading_en}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="editorial-reader__sections">
        {document.sections.map((section, sectionIndex) => (
          <section
            id={`editorial-section-${section.id}`}
            className="editorial-reader-section"
            key={section.id}
            aria-labelledby={`editorial-section-title-${section.id}`}
          >
            <header className="editorial-reader-section__heading">
              <span>{String(sectionIndex + 1).padStart(2, "0")}</span>
              <div>
                <p>{section.kicker_en}</p>
                <h2 id={`editorial-section-title-${section.id}`} lang="en">
                  {section.heading_en}
                </h2>
                <p lang="zh-CN">{section.heading_zh}</p>
              </div>
            </header>

            <ol className="editorial-entry-list">
              {section.entries.map((entry, entryIndex) => (
                <li className="editorial-entry" key={entry.id}>
                  <span className="editorial-entry__number">
                    {String(entryIndex + 1).padStart(2, "0")}
                  </span>
                  <div
                    className="editorial-entry__english"
                    data-reader-column="english"
                    lang="en"
                  >
                    <p>{entry.learning_text_en}</p>
                    {entry.source_excerpt !== null ? (
                      <blockquote>{entry.source_excerpt}</blockquote>
                    ) : null}
                  </div>
                  <div
                    className="editorial-entry__chinese"
                    data-reader-column="chinese"
                    lang="zh-CN"
                  >
                    <p>{entry.learning_text_zh}</p>
                  </div>
                  <div className="editorial-entry__notes" lang="zh-CN">
                    <p>
                      <strong>Language</strong>
                      {entry.language_note_zh}
                    </p>
                    <p>
                      <strong>Writing</strong>
                      {entry.writing_note_zh}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      <section className="editorial-toolkit" aria-labelledby="editorial-toolkit-title">
        <header>
          <p>STUDY NOTES</p>
          <h2 id="editorial-toolkit-title">Reading Toolkit</h2>
        </header>
        <ol>
          {document.toolkit.map((item, index) => (
            <li key={item.id}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <div>
                <p>{item.label_en}</p>
                <h3 lang="zh-CN">{item.title_zh}</h3>
                <p lang="zh-CN">{item.body_zh}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {assets.length > 0 ? (
        <EditorialAssets
          articleSlug={document.article_slug}
          assets={assets}
          title={document.title_zh}
        />
      ) : null}

      <section className="editorial-article-map" aria-labelledby="editorial-map-title">
        <header>
          <p>STRUCTURE</p>
          <h2 id="editorial-map-title">Article Map</h2>
        </header>
        <ol>
          {document.article_map.map((item, index) => (
            <li key={item.section_id}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <strong lang="zh-CN">{item.role_zh}</strong>
              <p lang="zh-CN">{item.key_point_zh}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="editorial-expression-bank" aria-labelledby="editorial-bank-title">
        <header>
          <div>
            <p>REVIEW</p>
            <h2 id="editorial-bank-title">Expression Bank</h2>
          </div>
          {saveMessage !== null ? <p role="status">{saveMessage}</p> : null}
        </header>
        {document.expression_bank.length === 0 ? (
          <p className="editorial-reader__empty">这篇外刊没有单独的表达卡片。</p>
        ) : (
          <ol>
            {document.expression_bank.map((expression, index) => {
              const saved = savedExpressionIds.has(expression.id);
              return (
                <li key={expression.id}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <p>{expressionKind(expression.kind)}</p>
                    <h3 lang="en">{expression.target}</h3>
                    <p lang="zh-CN">{expression.meaning_zh}</p>
                    <p lang="zh-CN">{expression.usage_zh}</p>
                  </div>
                  <button
                    type="button"
                    className="button button--quiet"
                    disabled={saved}
                    aria-label={`${saved ? "已保存" : "保存到复习"}：${expression.target}`}
                    onClick={() => onSaveExpression(expression)}
                  >
                    {saved ? "已保存" : "保存到复习"}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <footer className="editorial-reader__footer">
        <a className="button button--quiet" href="/library/editorial">
          返回我的外刊
        </a>
        {!deleteConfirmationOpen ? (
          <button
            type="button"
            className="button button--danger"
            onClick={onRequestDelete}
          >
            删除外刊
          </button>
        ) : (
          <div className="editorial-delete-confirmation" role="group" aria-label="删除确认">
            <p>删除后无法恢复。确认删除？</p>
            <button
              type="button"
              className="button button--danger"
              disabled={deleting}
              onClick={onConfirmDelete}
            >
              {deleting ? "正在删除" : "确认删除"}
            </button>
            <button
              type="button"
              className="button button--quiet"
              disabled={deleting}
              onClick={onCancelDelete}
            >
              取消删除
            </button>
          </div>
        )}
        {deleteMessage !== null ? <p role="alert">{deleteMessage}</p> : null}
      </footer>
    </article>
  );
}

function EditorialAssets({
  articleSlug,
  assets,
  title,
}: {
  articleSlug: string;
  assets: readonly EditorialAsset[];
  title: string;
}) {
  const counters = new Map<string, number>();

  return (
    <section className="editorial-assets" aria-labelledby="editorial-assets-title">
      <header>
        <p>ARCHIVE</p>
        <h2 id="editorial-assets-title">附件</h2>
      </header>
      <ul>
        {assets.map((asset) => {
          const category = asset.kind === "attachment" && asset.content_type === "text/html"
            ? "html"
            : asset.kind;
          const index = (counters.get(category) ?? 0) + 1;
          counters.set(category, index);
          const path = editorialAssetPath(articleSlug, asset.id);

          if (asset.kind === "image") {
            return (
              <li className="editorial-asset editorial-asset--image" key={asset.id}>
                <a
                  href={path}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`查看图片 ${index}`}
                >
                  <MediaFrame
                    aspect="landscape"
                    className="editorial-asset__media"
                    src={path}
                    alt={`${title} · 图片 ${index}`}
                    label="Editorial attachment"
                  />
                </a>
              </li>
            );
          }

          const isHtml = asset.content_type === "text/html";
          const label = isHtml
            ? `下载 HTML ${index}`
            : asset.kind === "pdf"
              ? `查看 PDF ${index}`
              : `下载附件 ${index}`;
          return (
            <li className="editorial-asset" key={asset.id}>
              <span>{String(index).padStart(2, "0")}</span>
              <a
                href={path}
                target={isHtml ? undefined : "_blank"}
                rel={isHtml ? undefined : "noopener noreferrer"}
                download={isHtml ? "" : undefined}
              >
                {label}
              </a>
              <small>{asset.content_type}</small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
