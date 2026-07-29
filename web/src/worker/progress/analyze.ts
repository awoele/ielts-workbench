import {
  ProgressResponseSchema,
  type AttemptRecord,
  type CoachNextSession,
  type ProgressResponse,
} from "../../shared/attempts";
import type { PracticeSetSummary } from "../../shared/practice";

interface WrongEvidence {
  attemptId: string;
  practiceId: string;
  title: string | null;
  questionId: string;
  submittedAt: string;
}

interface TaskEvidence {
  answered: number;
  incorrect: number;
  wrong: WrongEvidence[];
}

const TASK_TYPE_LABELS: Readonly<Record<string, string>> = {
  multiple_choice: "阅读选择题",
  sentence_completion: "句子填空",
  true_false_not_given: "TRUE / FALSE / NOT GIVEN",
};

const TASK_PRIORITIES: Readonly<Record<string, readonly string[]>> = {
  multiple_choice: [
    "先圈出题干限定词，再用同义替换回原文定位。",
    "每个未选选项都写一句排除理由，避免只凭印象选答案。",
  ],
  sentence_completion: [
    "定位后先判断空格所需词性，再检查题目规定的词数上限。",
    "答案必须直接取自原文；提交前复查单复数和拼写。",
  ],
  true_false_not_given: [
    "每题先写原文证据句，再判断题干是同义、矛盾还是原文未说明。",
    "把“没有找到”与“原文没有说明”分开，避免把 NOT GIVEN 当作猜测项。",
  ],
};

const TASK_COMPLETION: Readonly<Record<string, string>> = {
  multiple_choice: "完成后能为每个干扰项写出一条排除理由。",
  sentence_completion: "完成后逐题核对定位句、词数、词性和拼写。",
  true_false_not_given:
    "完成后为每题标出证据句，并解释 FALSE 与 NOT GIVEN 的区别。",
};

function taskLabel(taskType: string): string {
  return TASK_TYPE_LABELS[taskType] ?? taskType.replaceAll("_", " ");
}

function chooseNextSession(
  attempts: readonly AttemptRecord[],
  practiceSets: readonly PracticeSetSummary[],
  weakness: string | null,
): CoachNextSession | null {
  if (practiceSets.length === 0) {
    return null;
  }

  const attemptCounts = new Map<string, number>();
  for (const attempt of attempts) {
    attemptCounts.set(
      attempt.practice_id,
      (attemptCounts.get(attempt.practice_id) ?? 0) + 1,
    );
  }

  const matching =
    weakness === null
      ? practiceSets
      : practiceSets.filter((practiceSet) =>
          practiceSet.task_types.includes(
            weakness as PracticeSetSummary["task_types"][number],
          ),
        );
  const pool = matching.length > 0 ? matching : practiceSets;
  const selected = [...pool].sort(
    (left, right) =>
      (attemptCounts.get(left.set_id) ?? 0) -
        (attemptCounts.get(right.set_id) ?? 0) ||
      left.set_id.localeCompare(right.set_id),
  )[0];

  if (selected === undefined) {
    return null;
  }

  const focus = weakness ?? selected.task_types[0] ?? null;
  return {
    practice_id: selected.set_id,
    title: selected.title,
    duration_minutes: Math.min(
      30,
      Math.max(15, Math.round(selected.duration_seconds / 60)),
    ),
    completion_condition:
      (focus === null ? undefined : TASK_COMPLETION[focus]) ??
      "完成后逐题核对答案，并为每道错题写出原文证据。",
  };
}

function evidenceLine(item: WrongEvidence): string {
  const title = item.title ?? item.practiceId;
  return `${item.submittedAt.slice(0, 10)} · ${title} · ${item.questionId} 未答对（记录 ${item.attemptId}）。`;
}

export function analyzeProgress(
  attempts: readonly AttemptRecord[],
  practiceSets: readonly PracticeSetSummary[],
  syncSequence: number,
  historyTruncated = false,
): ProgressResponse {
  const practiceTitles = new Map(
    practiceSets.map((practiceSet) => [
      practiceSet.set_id,
      practiceSet.title,
    ]),
  );
  const ordered = [...attempts].sort(
    (left, right) => right.server_sequence - left.server_sequence,
  );
  const correct = attempts.reduce(
    (total, attempt) => total + attempt.correct,
    0,
  );
  const total = attempts.reduce((sum, attempt) => sum + attempt.total, 0);
  const taskEvidence = new Map<string, TaskEvidence>();

  for (const attempt of attempts) {
    if (attempt.marking_mode !== "server_marked") {
      continue;
    }
    for (const result of attempt.question_results) {
      if (result.task_type === null) {
        continue;
      }
      const bucket = taskEvidence.get(result.task_type) ?? {
        answered: 0,
        incorrect: 0,
        wrong: [],
      };
      bucket.answered += 1;
      if (!result.correct) {
        bucket.incorrect += 1;
        bucket.wrong.push({
          attemptId: attempt.attempt_id,
          practiceId: attempt.practice_id,
          title:
            attempt.title ??
            practiceTitles.get(attempt.practice_id) ??
            null,
          questionId: result.question_id,
          submittedAt: attempt.submitted_at,
        });
      }
      taskEvidence.set(result.task_type, bucket);
    }
  }

  const weaknessEntry = [...taskEvidence.entries()]
    .filter(([, evidence]) => evidence.answered >= 2 && evidence.incorrect >= 2)
    .sort(
      ([leftType, left], [rightType, right]) =>
        right.incorrect / right.answered - left.incorrect / left.answered ||
        right.incorrect - left.incorrect ||
        leftType.localeCompare(rightType),
    )[0];
  const weakness = weaknessEntry?.[0] ?? null;
  const nextSession = chooseNextSession(attempts, practiceSets, weakness);

  let conclusion: string;
  let evidence: string[];
  let priorities: string[];

  if (attempts.length === 0) {
    conclusion = "还没有足够证据判断薄弱项，先完成一次阅读诊断。";
    evidence = [];
    priorities = ["完成练习并提交答案，让后续建议建立在真实错题上。"];
  } else if (weaknessEntry === undefined) {
    conclusion = "已有练习记录，但重复错误证据还不足以确定稳定薄弱项。";
    evidence = ordered.slice(0, 2).map(
      (attempt) =>
        `${attempt.submitted_at.slice(0, 10)} · ${attempt.title ?? practiceTitles.get(attempt.practice_id) ?? attempt.practice_id} · ${attempt.correct}/${attempt.total}（记录 ${attempt.attempt_id}）。`,
    );
    priorities = [
      "继续完成一套原创练习，并在核对时保留题号与错误原因。",
      "同一题型出现至少两次错误后，再把它列为优先弱项。",
    ];
  } else {
    const [taskType, task] = weaknessEntry;
    conclusion = `${taskLabel(taskType)}是当前最需要优先处理的题型。`;
    evidence = task.wrong.slice(-3).reverse().map(evidenceLine);
    priorities = [
      ...(TASK_PRIORITIES[taskType] ?? [
        "先记录每道错题的定位证据，再解释错误原因。",
      ]),
      "完成下一练后，立即重做本次错题，直到能说清判断依据。",
    ].slice(0, 3);
  }

  return ProgressResponseSchema.parse({
    schema_version: "progress.v1",
    summary: {
      attempt_count: attempts.length,
      correct,
      total,
      accuracy_percent:
        total === 0 ? 0 : Math.round((correct / total) * 1_000) / 10,
    },
    recent_attempts: ordered.slice(0, 100),
    sync_sequence: syncSequence,
    history_truncated: historyTruncated,
    coach: {
      conclusion,
      evidence,
      priorities,
      next_session: nextSession,
    },
  });
}
