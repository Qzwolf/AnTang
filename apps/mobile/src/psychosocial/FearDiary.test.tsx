import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import type { DiaryReview } from '../api/fear-diary';
import { parseEntry } from '../api/fear-diary';
import { FearDiary } from './FearDiary';

jest.mock('expo-crypto', () => ({ randomUUID: () => '6e56ee36-99bc-4a14-a251-1db042382f96' }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));

function diaryApi() {
  return {
    getFearDiary: jest.fn().mockResolvedValue([]),
    saveFearDiary: jest.fn().mockResolvedValue({}),
    deleteFearDiary: jest.fn().mockResolvedValue(undefined),
    bookDiaryFollowUp: jest.fn(), cancelDiaryFollowUp: jest.fn(), completeChatReflection: jest.fn(),
    reviewFearDiary: jest.fn(),
    getCaseGraph: jest.fn().mockResolvedValue({ nodes: [], edges: [] }),
    getBeliefEvents: jest.fn().mockResolvedValue([]),
    getFearBehaviorLogs: jest.fn().mockResolvedValue([]),
    getCgmSamples: jest.fn(),
  };
}

let tree: ReactTestRenderer;
let api: ReturnType<typeof diaryApi>;
let openChat: jest.Mock;

function control(label: string) {
  return tree.root.findByProps({ accessibilityLabel: label });
}

async function tap(label: string) {
  expect(control(label).props.disabled).not.toBe(true);
  await act(async () => { control(label).props.onPress(); });
}

async function write(label: string, value: string) {
  await act(async () => { control(label).props.onChangeText(value); });
}

beforeEach(async () => {
  api = diaryApi();
  openChat = jest.fn();
  await act(async () => { tree = create(<FearDiary api={api} onOpenChat={openChat} />); });
  await tap('写一条日记');
});

afterEach(async () => {
  await act(async () => tree.unmount());
  jest.restoreAllMocks();
});

test('只记原话时无需模型或手环，保存失败后重试同一条', async () => {
  const note = '我现在担心今晚低血糖。';
  await write('我的原话', note);
  api.saveFearDiary.mockRejectedValueOnce(new Error('暂时断开'));
  await tap('只保存我的原话');
  expect(control('我的原话').props.value).toBe(note);
  await tap('只保存我的原话');
  expect(api.saveFearDiary.mock.calls).toEqual([
    [expect.any(String), { note }], [api.saveFearDiary.mock.calls[0][0], { note }],
  ]);
  expect(api.getFearDiary).toHaveBeenCalledTimes(1);
  expect(api.reviewFearDiary).not.toHaveBeenCalled();
  expect(api.getCgmSamples).not.toHaveBeenCalled();
});

test('跳过追问时舍弃未提交的回答，手动编辑摘要后才保存', async () => {
  const note = '昨晚睡前我担心听不见报警。';
  api.reviewFearDiary
    .mockResolvedValueOnce({ kind: 'question', question: 'support', text: '当时你希望得到什么支持？' })
    .mockResolvedValueOnce({ kind: 'summary', text: note });
  await write('我的原话', note);
  await tap('请糖糖陪我回顾一次');
  await write('我的回答', '我还没决定要不要说这句。');
  await tap('跳过问题，整理原话');
  expect(api.reviewFearDiary.mock.calls[1][0]).toEqual({ note, question: 'support', answer: null });
  expect(api.saveFearDiary).not.toHaveBeenCalled();
  const summary = '昨晚睡前担心的是听不到声音。';
  await write('编辑回顾摘要', summary);
  await tap('确认并保存回顾');
  expect(api.saveFearDiary).toHaveBeenCalledWith(expect.any(String), { note, question: 'support', answer: null, summary });
});

test('回顾服务不可用后保留原话，可以单独保存', async () => {
  api.reviewFearDiary.mockRejectedValue(new Error('回顾暂时不可用'));
  const note = '昨晚散步前犹豫了一会。';
  await write('我的原话', note);
  await tap('请糖糖陪我回顾一次');
  await tap('只保存我的原话');
  expect(api.saveFearDiary).toHaveBeenCalledWith(expect.any(String), { note });
});

test('用户主动暂停后忽略迟到的模型回复，返回聊天不发送草稿', async () => {
  let resolve!: (result: DiaryReview) => void;
  api.reviewFearDiary.mockReturnValue(new Promise<DiaryReview>((done) => { resolve = done; }));
  await write('我的原话', '回想昨晚的一次担心。');
  await tap('请糖糖陪我回顾一次');
  await tap('我现在可能低血糖');
  await act(async () => { resolve({ kind: 'question', question: 'outcome', text: '后来呢？' }); });
  expect(tree.root.findAllByProps({ accessibilityLabel: '我的回答' })).toHaveLength(0);
  await tap('结束回顾，返回对话');
  expect(openChat).toHaveBeenCalledTimes(1);
  expect(api.saveFearDiary).not.toHaveBeenCalled();
});

test('模型返回可能正在发生低血糖时停止追问，仍可明确选择保存原话', async () => {
  api.reviewFearDiary.mockResolvedValue({ kind: 'safety' });
  const note = '我现在可能低血糖。';
  await write('我的原话', note);
  await tap('请糖糖陪我回顾一次');
  expect(api.saveFearDiary).not.toHaveBeenCalled();
  await tap('只保留原话并结束');
  expect(api.saveFearDiary).toHaveBeenCalledWith(expect.any(String), { note });
});

test('切换账号会卸载旧草稿并丢弃迟到的回顾回复', async () => {
  let resolve!: (result: DiaryReview) => void;
  api.reviewFearDiary.mockReturnValue(new Promise<DiaryReview>((done) => { resolve = done; }));
  await write('我的原话', '只属于第一个账号的草稿。');
  await tap('请糖糖陪我回顾一次');
  const otherApi = diaryApi();
  await act(async () => {
    tree.update(<FearDiary key="other-user" api={otherApi} onOpenChat={openChat} />);
    resolve({ kind: 'summary', text: '旧回复' });
  });
  await tap('写一条日记');
  expect(control('我的原话').props.value).toBe('');
  expect(tree.root.findAllByProps({ accessibilityLabel: '编辑回顾摘要' })).toHaveLength(0);
  expect(otherApi.saveFearDiary).not.toHaveBeenCalled();
});

test('历史读数仅在主动查询时加载，模型只收到日记文字', async () => {
  const when = new Date(2026, 11, 10, 9, 30);
  jest.spyOn(Date, 'now').mockReturnValue(when.getTime() + 3600000);
  api.getCgmSamples.mockResolvedValue({ samples: [
    { recordedAt: when.toISOString(), valueMgDl: 98 },
    { recordedAt: new Date(when.getTime() - 3600000).toISOString(), valueMgDl: 77 },
  ] });
  await tap('对照历史 CGM（可选）');
  expect(api.getCgmSamples).not.toHaveBeenCalled();
  await write('经历时间', '2026-12-10 09:30');
  await tap('查看这个时段');
  expect(api.getCgmSamples).toHaveBeenCalledWith(7);
  expect(JSON.stringify(tree.toJSON())).toContain('5.4');
  expect(JSON.stringify(tree.toJSON())).not.toContain('4.3');
  const note = '那天出门前犹豫了。';
  await write('我的原话', note);
  api.reviewFearDiary.mockResolvedValue({ kind: 'stop' });
  await tap('请糖糖陪我回顾一次');
  expect(api.reviewFearDiary).toHaveBeenCalledWith({ note, question: undefined, answer: null });
  expect(api.saveFearDiary).not.toHaveBeenCalled();
});

async function openReflection() {
  await tap('离开日记');
  await tap('回顾一次担心');
  await write('当时发生了什么', '和朋友约好去散步。');
}

test('回应先保存再预览，保存失败时保留回答，不发消息也不创建回访', async () => {
  const discuss = jest.fn();
  await act(async () => tree.update(<FearDiary api={api} onOpenChat={openChat} discuss={discuss} />));
  await openReflection();
  await write('当时的念头', '如果大家都围着看呢？');
  await tap('下一步');
  await tap('下一步');
  api.reviewFearDiary.mockResolvedValue({ kind: 'question', question: 'support', text: '希望对方怎么帮你？' });
  await tap('请糖糖问我一句');
  await write('我的回答（选填）', '我吃糖时请在旁边陪我一会儿');
  api.saveFearDiary.mockRejectedValueOnce(new Error('没保存成功')).mockImplementation(async (id, draft) => ({ id, ...draft }));
  await tap('保存并让糖糖回应');
  expect(discuss).not.toHaveBeenCalled();
  expect(control('我的回答（选填）').props.value).toContain('吃糖');
  await tap('保存并让糖糖回应');
  expect(discuss).toHaveBeenCalledTimes(1);
  expect(discuss.mock.calls[0][0]).toContain('糖糖刚才问我　希望对方怎么帮你？\n我的回答　我吃糖时请在旁边陪我一会儿');
  expect(api.bookDiaryFollowUp).not.toHaveBeenCalled();
});

test('自主回顾可以只写情境和念头，不读取卡片、AI 或传感器', async () => {
  await openReflection();
  expect(control('下一步').props.disabled).toBe(true);
  await write('当时的念头', '有点担心路上低血糖。');
  await tap('下一步');
  await tap('下一步');
  await tap('确认保存这次回顾');
  expect(api.saveFearDiary).toHaveBeenCalledWith(expect.any(String), {
    note: '和朋友约好去散步。',
    reflection: { thought: '有点担心路上低血糖。', feeling: null, action: null, outcome: null, perspective: null },
  });
  expect(api.getCaseGraph).not.toHaveBeenCalled();
  expect(api.getCgmSamples).not.toHaveBeenCalled();
  expect(api.reviewFearDiary).not.toHaveBeenCalled();
});

test('按本人选择引用卡片，可以回退修改，AI 只收到确认过的前两步', async () => {
  await openReflection();
  api.getCaseGraph.mockResolvedValue({ nodes: [
    { text: '担心路上没人帮忙。', layer: 'cognitive' },
    { text: '紧张。', layer: 'affective' },
  ] });
  api.getFearBehaviorLogs.mockResolvedValue([{ label: '调整活动', note: '改了计划。', occurredAt: new Date().toISOString() }]);
  api.reviewFearDiary.mockResolvedValue({ kind: 'question', question: 'support', text: '希望得到什么支持？' });
  await tap('从念头卡选');
  expect(tree.root.findAllByProps({ accessibilityLabel: '选用 紧张。' })).toHaveLength(0);
  await tap('选用 担心路上没人帮忙。');
  await tap('从行为卡选');
  await tap('选用 改了计划。');
  await tap('下一步');
  await write('实际发生的事（选填）', '和朋友说了。');
  await tap('上一步');
  await write('我的行动（选填）', '取消了散步。');
  await tap('下一步');
  expect(control('实际发生的事（选填）').props.value).toBe('和朋友说了。');
  await tap('下一步');
  await write('留给自己的一句话（选填）', '不想发给模型的文字。');
  expect(api.reviewFearDiary).not.toHaveBeenCalled();
  await tap('请糖糖问我一句');
  const context = { thought: '担心路上没人帮忙。', action: '取消了散步。', feeling: null, outcome: '和朋友说了。' };
  expect(api.reviewFearDiary).toHaveBeenCalledWith({ note: '和朋友约好去散步。', reflection: context });
  expect(api.saveFearDiary).not.toHaveBeenCalled();
  await tap('确认保存这次回顾');
  const draft = api.saveFearDiary.mock.calls[0][1];
  const entry = parseEntry({ id: 'id', created_at: '2026-12-15T11:00:00Z', ...draft, answer: null, question: null, summary: null });
  expect(entry.reflection).toEqual({ ...context, perspective: '不想发给模型的文字。' });
});

test('分步回顾遇到当前风险后立即暂停，未确认的内容不自动保存', async () => {
  await openReflection();
  await write('当时的念头', '怕路上不舒服');
  await tap('下一步');
  await tap('下一步');
  api.reviewFearDiary.mockResolvedValue({ kind: 'safety' });
  await tap('请糖糖问我一句');
  expect(tree.root.findAllByProps({ accessibilityLabel: '确认保存这次回顾' })).toHaveLength(0);
  expect(api.saveFearDiary).not.toHaveBeenCalled();
  await tap('关闭');
});

test('关联删除需逐次勾选，取消和网络失败都不移除本地日记', async () => {
  await tap('离开日记');
  const entry = { id: 'diary', note: '担心', created_at: new Date().toISOString(),
    has_linked_cards: true, chat_cards: { thought: '担心', actions: [] } };
  api.getFearDiary.mockResolvedValue([entry]);
  await tap('查看已保存的日记');
  const together = '同时删除本次生成的卡片';
  await tap('删除这条日记');
  expect(control(together).props.accessibilityState.checked).toBe(false);
  await tap(together);
  await tap('取消删除日记');
  expect(api.deleteFearDiary).not.toHaveBeenCalled();
  await tap('删除这条日记');
  expect(control(together).props.accessibilityState.checked).toBe(false);
  api.deleteFearDiary.mockRejectedValueOnce(new Error('未连接'));
  await tap('确认删除日记');
  expect(api.deleteFearDiary).toHaveBeenCalledWith('diary', false);
  await tap(together);
  await tap('确认删除日记');
  expect(api.deleteFearDiary).toHaveBeenCalledWith('diary', true);
  expect(tree.root.findAllByProps({ accessibilityLabel: '删除这条日记' })).toHaveLength(0);
});

test('手写日记不提供关联删除', async () => {
  await tap('离开日记');
  api.getFearDiary.mockResolvedValue([{ id: 'plain', note: '担心', created_at: new Date().toISOString() }]);
  await tap('查看已保存的日记');
  await tap('删除这条日记');
  expect(tree.root.findAllByProps({ accessibilityLabel: '同时删除本次生成的卡片' })).toHaveLength(0);
  await tap('确认删除日记');
  expect(api.deleteFearDiary).toHaveBeenCalledWith('plain', false);
});

test('从聊天卡片回顾同一件事，补写结果时沿用原日记', async () => {
  await tap('离开日记');
  const item = { id: 'my-entry', note: '昨晚', created_at: new Date().toISOString(),
    chat_cards: { situation: '昨晚', thought: '担心走到一半血糖低', feeling: '紧张',
      actions: [{ text: '没去散步', kind: 'exercise_avoidance', count: 1 }] } };
  api.getFearDiary.mockResolvedValue([item]);
  api.completeChatReflection.mockResolvedValue(item);
  await tap('查看已保存的日记');
  await tap('继续回顾这件事');
  expect(control('当时发生了什么').props.value).toBe('昨晚');
  expect(control('当时的念头').props.value).toBe('担心走到一半血糖低');
  expect(control('我的感受（选填）').props.value).toBe('紧张');
  expect(control('我的行动（选填）').props.value).toBe('没去散步');
  await tap('下一步');
  await write('实际发生的事（选填）', '后来和朋友聊了聊');
  await tap('下一步');
  await tap('确认保存这次回顾');
  expect(api.completeChatReflection).toHaveBeenCalledWith('my-entry', {
    note: '昨晚', reflection: { thought: '担心走到一半血糖低', feeling: '紧张', action: '没去散步',
      outcome: '后来和朋友聊了聊', perspective: null },
  });
  expect(api.reviewFearDiary).not.toHaveBeenCalled();
  expect(api.saveFearDiary).not.toHaveBeenCalled();
  expect(api.bookDiaryFollowUp).not.toHaveBeenCalled();
});


test('只把点选的日记交给对话预览，不包含其他日记或预约信息', async () => {
  const discuss = jest.fn();
  const change = jest.fn();
  const preference = { change, enabled: false, error: '', pending: false };
  api.getFearDiary.mockResolvedValue([
    { id: 'one', created_at: new Date().toISOString(), note: '昨天打球前很紧张', answer: '后来找朋友聊了聊' },
    { id: 'two', created_at: new Date().toISOString(), note: '另一条私人内容' },
  ]);
  await act(async () => {
    tree.update(<FearDiary key="new" api={api} onOpenChat={openChat} preference={preference}
      discuss={discuss} openDiary />);
  });
  await act(async () => control('聊天自动记日记').props.onValueChange(true));
  expect(change).toHaveBeenCalledWith(true);
  expect(discuss).not.toHaveBeenCalled();
  await act(async () => tree.root.findAllByProps({ accessibilityLabel: '和糖糖聊聊' })[0].props.onPress());
  const text = discuss.mock.calls[0][0];
  expect(text).toContain('昨天打球前很紧张');
  expect(text).toContain('后来找朋友聊了聊');
  expect(text).not.toContain('另一条私人内容');
  expect(api.reviewFearDiary).not.toHaveBeenCalled();
});
