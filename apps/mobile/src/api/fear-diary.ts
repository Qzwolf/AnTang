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
export const actionLabels = {
  extra_check: '额外测量', night_check: '夜间确认', comfort_meal: '担心而加餐',
  exercise_avoidance: '回避运动', insulin_hold: '推迟或减少用量', insulin_change: '自行调整用量',
};
export type ActionKind = keyof typeof actionLabels;
export type DiaryAction = { text: string; kind: ActionKind | null; count: number };
export type DiaryCards = {
  situation: string | null; thought: string | null; feeling: string | null; actions: DiaryAction[];
};
export type ChatDiaryProposal = DiaryCards & { source_message_id: string };
export type DiaryFollowUp = { due_at: string; status: string };
export type DiaryEntry = DiaryDraft & {
  has_linked_cards?: boolean;
  id: string; created_at: string; chat_cards?: DiaryCards | null; follow_up?: DiaryFollowUp | null;
};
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
    answer: value.answer, summary: value.summary, reflection: parseReflection(value.reflection),
    has_linked_cards: value.has_linked_cards === true,
    chat_cards: value.chat_cards == null ? null : parseCards(value.chat_cards),
    follow_up: value.follow_up == null ? null : parseDiaryFollowUp(value.follow_up) };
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

export function parseCards(value: unknown): DiaryCards {
  if (!isObject(value) || !optionalText(value.situation) || !optionalText(value.thought)
    || !optionalText(value.feeling) || !Array.isArray(value.actions)) throw new Error('回顾草稿格式有误');
  return { situation: value.situation, thought: value.thought, feeling: value.feeling,
    actions: value.actions.map((a: unknown) => {
      if (!isObject(a) || typeof a.text !== 'string' || typeof a.count !== 'number'
        || !Number.isInteger(a.count) || a.count < 1 || a.count > 50
        || !(a.kind === null || (typeof a.kind === 'string' && Object.prototype.hasOwnProperty.call(actionLabels, a.kind)))) {
        throw new Error('行为卡片格式有误');
      }
      return { text: a.text, count: a.count, kind: a.kind as ActionKind | null };
    }) };
}

export function parseDiaryFollowUp(value: unknown): DiaryFollowUp {
  if (!isObject(value) || typeof value.due_at !== 'string' || !Number.isFinite(Date.parse(value.due_at))
    || typeof value.status !== 'string') throw new Error('回访信息格式有误');
  return { due_at: value.due_at, status: value.status };
}
