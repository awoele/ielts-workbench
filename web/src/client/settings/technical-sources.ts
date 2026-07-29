export type TechnicalSourceStatus = "connected" | "adapted" | "reference";

export interface TechnicalSource {
  readonly title: string;
  readonly owner: string;
  readonly url: string;
  readonly status: TechnicalSourceStatus;
  readonly useFor: string;
}

export const TECHNICAL_SOURCE_STATUS_LABELS: Readonly<
  Record<TechnicalSourceStatus, string>
> = {
  connected: "已接入",
  adapted: "已融入",
  reference: "参考源",
};

export const TECHNICAL_SOURCES: readonly TechnicalSource[] = [
  {
    title: "OpenIELTS-AI",
    owner: "Shpaldik",
    url: "https://github.com/Shpaldik/OpenIELTS-AI",
    status: "connected",
    useFor: "写作、口语文本和阅读错题的站内 AI 练习反馈。",
  },
  {
    title: "English Exam Coach",
    owner: "OleksiiDotsenko",
    url: "https://github.com/OleksiiDotsenko/english-exam-coach",
    status: "adapted",
    useFor: "四科训练流程、学习规划、进度复盘和证据化反馈。",
  },
  {
    title: "IELTS All-in-One Skills",
    owner: "Jobo16",
    url: "https://github.com/Jobo16/ielts-all-in-one-skills",
    status: "adapted",
    useFor: "错题复盘、写作修改、口语训练和词汇回忆工作流。",
  },
  {
    title: "my-ielts",
    owner: "hefengxian",
    url: "https://github.com/hefengxian/my-ielts",
    status: "reference",
    useFor: "学习资料结构与私有导入参考；不在本站重新分发来源不明的题面。",
  },
  {
    title: "IELTS",
    owner: "zeeklog",
    url: "https://github.com/zeeklog/IELTS",
    status: "reference",
    useFor: "大型材料目录与私有整理参考；不在本站重新分发来源不明的题面。",
  },
];
