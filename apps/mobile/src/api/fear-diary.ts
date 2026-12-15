export type DiaryQuestion = 'thought' | 'outcome' | 'support';
export type Reflection = {
  thought: string;
  feeling: string | null;
  action: string | null;
  outcome: string | null;
  perspective: string | null;
};
export type ReviewInput = {
  note: string;
  question?: DiaryQuestion | null;
  answer?: string | null;
  reflection?: Omit<Reflection, 'perspective'>;
};
export type DiaryDraft = {
  reflection?: Reflection | null;
  note: string;
  question?: DiaryQuestion | null;
  answer?: string | null;
  summary?: string | null;
};
export type DiaryEntry = DiaryDraft & { id: string; created_at: string };
export type DiaryReview =
  | { kind: 'question'; question: DiaryQuestion; text: string }
  | { kind: 'safety' | 'stop' }
  | { kind: 'summary'; text: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
function isQuestion(value: unknown): value is DiaryQuestion {
  return value === 'thought' || value === 'outcome' || value === 'support';
}
function optionalText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}
function parseReflection(value: unknown): Reflection | null {
  if (value == null) return null;
  if (!isObject(value) || typeof value.thought !== 'string' || !optionalText(value.feeling)
    || !optionalText(value.action) || !optionalText(value.outcome) || !optionalText(value.perspective)) {
    throw new Error('回顾格式有误');
  }
  return {
    thought: value.thought, feeling: value.feeling, action: value.action,
    outcome: value.outcome, perspective: value.perspective,
  };
}
export function parseEntry(value: unknown): DiaryEntry {
  if (!isObject(value) || typeof value.id !== 'string' || typeof value.created_at !== 'string'
    || typeof value.note !== 'string' || !(value.question === null || isQuestion(value.question))
    || !optionalText(value.summary) || !optionalText(value.answer)) throw new Error('日记格式有误');
  return { id: value.id, created_at: value.created_at, note: value.note, question: value.question,
    answer: value.answer, summary: value.summary, reflection: parseReflection(value.reflection) };
}
export function parseEntries(value: unknown): DiaryEntry[] {
  if (!Array.isArray(value)) throw new Error('日记列表格式有误');
  return value.map(parseEntry);
}
export function parseReview(value: unknown): DiaryReview {
  if (isObject(value)) {
    if (value.kind === 'safety' || value.kind === 'stop') return { kind: value.kind };
    if (typeof value.text === 'string' && value.text.trim()) {
      if (value.kind === 'question' && isQuestion(value.question)) {
        return { kind: 'question', question: value.question, text: value.text };
      }
      if (value.kind === 'summary') return { kind: 'summary', text: value.text };
    }
  }
  throw new Error('没有读到有效的回顾内容');
}
