export const ZHIHU_ARTICLE_URL = "https://zhuanlan.zhihu.com/p/265752658";

export const IELTS_PRACTICE_SKILLS = [
  "listening",
  "reading",
  "writing",
  "speaking",
] as const;

export type IeltsPracticeSkill = (typeof IELTS_PRACTICE_SKILLS)[number];

export interface ZhihuPracticeSource {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly owner: string;
  readonly skills: readonly IeltsPracticeSkill[];
  readonly selfCheck: boolean;
  readonly note: string;
}

/**
 * A reviewed directory of high-value practice sites named by the Zhihu article.
 *
 * This module contains links and study-routing notes only. The linked exercises,
 * answer keys and media remain on their owners' sites and are not mirrored here.
 */
export const ZHIHU_PRACTICE_SOURCES: readonly ZhihuPracticeSource[] = [
  {
    id: "ielts-org-academic-samples",
    title: "IELTS Academic Sample Test Questions",
    url: "https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test",
    owner: "IELTS.org",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "官方 Academic 样题与答案，适合熟悉题型和限时练习；不等同于近期真题。",
  },
  {
    id: "ielts-exam",
    title: "IELTS Exam Practice Tests",
    url: "https://www.ielts-writing.info/EXAM/",
    owner: "IELTS Exam",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "知乎原文中 IELTS-Exam.net 的当前跳转入口，含非官方模拟题、答案和写作参考。",
  },
  {
    id: "ielts-liz",
    title: "IELTS Liz",
    url: "https://ieltsliz.com/",
    owner: "IELTS Liz",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "按四科和题型组织的免费课程、练习、答案与范例；内容为站长编写，非官方题库。",
  },
  {
    id: "ielts-buddy",
    title: "IELTS Buddy Practice",
    url: "https://www.ieltsbuddy.com/ielts-practice.html",
    owner: "IELTS Buddy",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "含阅读和听力练习、写作范例、口语练习与部分解析，适合按题型专项训练。",
  },
  {
    id: "ielts-game",
    title: "IELTS Game",
    url: "https://ieltsgame.com/",
    owner: "IELTS Game",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "免费 IELTS 模拟练习和四科备考素材；站点可能会对自动访问返回 403，建议在浏览器中直接打开。",
  },
  {
    id: "ielts-mentor",
    title: "IELTS Mentor",
    url: "https://www.ielts-mentor.com/",
    owner: "IELTS Mentor",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "四科练习、参考答案与大量写作样例，适合做题后对照和积累表达。",
  },
  {
    id: "magoosh-free-practice-test",
    title: "Magoosh Free IELTS Practice Test",
    url: "https://ielts.magoosh.com/practice_tests/free",
    owner: "Magoosh",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "免费全长模拟入口，客观题可核对；部分功能可能需要注册或属于付费课程。",
  },
  {
    id: "breaking-news-english",
    title: "Breaking News English",
    url: "https://breakingnewsenglish.com/",
    owner: "Breaking News English",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "新闻分级课程，含多速度音频、阅读、在线测验和答案；用于能力训练，不是 IELTS 模拟卷。",
  },
  {
    id: "ideas-in-english",
    title: "Ideas in English",
    url: "https://ideasinenglish.com/",
    owner: "Ideas in English",
    skills: ["reading"],
    selfCheck: true,
    note: "心理学主题文章配 IELTS 风格阅读题，页面底部附答案；难度通常略低于正式考试。",
  },
  {
    id: "bbc-six-minute-english",
    title: "BBC 6 Minute English",
    url: "https://www.bbc.co.uk/learningenglish/english/features/6-minute-english",
    owner: "BBC Learning English",
    skills: ["listening", "reading", "speaking"],
    selfCheck: true,
    note: "六分钟主题听力，配逐字稿、词汇和小测，适合精听、复述和口语素材积累。",
  },
  {
    id: "engvid-ielts",
    title: "engVid IELTS Lessons",
    url: "https://www.engvid.com/topic/ielts/",
    owner: "engVid",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "IELTS 主题视频课程与课后测验，适合题型方法、词汇、口语和写作基础训练。",
  },
  {
    id: "my-english-pages",
    title: "My English Pages Exercises",
    url: "https://www.myenglishpages.com/exercises/",
    owner: "My English Pages",
    skills: ["listening", "reading", "writing", "speaking"],
    selfCheck: true,
    note: "通用英语语法、词汇、阅读和听力互动练习，多数附答案；用于补基础，不是 IELTS 专用题库。",
  },
];
