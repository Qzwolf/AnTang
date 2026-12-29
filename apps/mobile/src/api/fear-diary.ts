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
export type DiaryFollowUp = { visit_id?: string; due_at: string; status: string; topic?: string | null };
export type DiaryEntry = DiaryDraft & {
  has_linked_cards?: boolean;
  visit_count?: number; marked_replies?: string[];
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
    ...(typeof value.visit_count === 'number' && value.visit_count > 0 ? { visit_count: value.visit_count } : {}),
    ...(Array.isArray(value.marked_replies) ? { marked_replies: value.marked_replies.filter((v): v is string => typeof v === 'string') } : {}),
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
  if (value.topic != null && typeof value.topic !== 'string') throw new Error('回访话题格式有误');
  return { due_at: value.due_at, status: value.status, topic: value.topic ?? null,
    ...(typeof value.visit_id === 'string' ? { visit_id: value.visit_id } : {}) };
}

export type VisitMessage = {
  id: string; content: string; role: 'user' | 'assistant'; created_at: string;
  marked: boolean; fragment: string | null; grouped: boolean;
};
export type DiaryVisit = {
  id: string; entry_id: string; conversation_id: string; dedicated: boolean;
  topic: string | null; sent_at: string; messages: VisitMessage[];
};

export function parseVisits(input: unknown): DiaryVisit[] {
  if (!Array.isArray(input)) throw new Error('回访列表格式有误');
  return input.map((v: unknown): DiaryVisit => {
    if (!isObject(v) || typeof v.id !== 'string' || typeof v.entry_id !== 'string' ||
        typeof v.conversation_id !== 'string' || typeof v.dedicated !== 'boolean' ||
        !optionalText(v.topic) || typeof v.sent_at !== 'string' || !Number.isFinite(Date.parse(v.sent_at)) ||
        !Array.isArray(v.messages)) throw new Error('回访记录格式有误');
    return { id: v.id, entry_id: v.entry_id, conversation_id: v.conversation_id,
      dedicated: v.dedicated, topic: v.topic, sent_at: v.sent_at,
      messages: v.messages.map((m: unknown): VisitMessage => {
        if (!isObject(m) || typeof m.id !== 'string' || typeof m.content !== 'string' ||
            (m.role !== 'assistant' && m.role !== 'user') || typeof m.created_at !== 'string' ||
            !Number.isFinite(Date.parse(m.created_at)) || !optionalText(m.fragment) ||
            typeof m.marked !== 'boolean' || typeof m.grouped !== 'boolean') throw new Error('回访对话格式有误');
        return { id: m.id, role: m.role, content: m.content, created_at: m.created_at,
          marked: m.marked, fragment: m.fragment, grouped: m.grouped };
      }),
    };
  });
}
