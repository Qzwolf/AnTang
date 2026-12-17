import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { parseChatStreamEvent } from '../api/types';
import { ChatDiaryCard } from './ChatDiaryCard';
import { DiaryFollowUp, parseLocalAppointment } from './DiaryFollowUp';

const source = '91111111-1111-4111-8111-111111111111';
const proposal = {
  source_message_id: source, situation: '出门前', thought: '担心走到一半血糖会低', feeling: '紧张',
  actions: [{ text: '没去公园', kind: 'exercise_avoidance' as const, count: 1 }],
};
const api = {
  confirmChatDiary: jest.fn(), bookDiaryFollowUp: jest.fn(), cancelDiaryFollowUp: jest.fn(),
};
let tree: ReactTestRenderer;
const control = (label: string) => tree.root.findByProps({ accessibilityLabel: label });
async function tap(label: string) {
  await act(async () => { await control(label).props.onPress(); });
}
beforeEach(() => { jest.resetAllMocks(); });
afterEach(async () => { if (tree) await act(async () => tree.unmount()); });

test('a chat proposal can be declined with no psychological write or booking', async () => {
  const done = jest.fn();
  await act(async () => { tree = create(<ChatDiaryCard api={api} proposal={proposal} onClose={done} onSaved={jest.fn()} />); });
  await tap('不用了');
  expect(done).toHaveBeenCalled();
  expect(api.confirmChatDiary).not.toHaveBeenCalled();
  expect(api.bookDiaryFollowUp).not.toHaveBeenCalled();
});

test('saves edited words only and removes stale behavior classifications', async () => {
  const saved = jest.fn();
  api.confirmChatDiary.mockResolvedValue({ id: source });
  await act(async () => { tree = create(<ChatDiaryCard api={api} proposal={proposal} onClose={jest.fn()} onSaved={saved} />); });
  await tap('修改一下');
  await act(async () => control('修改感受').props.onChangeText('有些犹豫'));
  await act(async () => control('修改行为1').props.onChangeText('和朋友聊了聊'));
  await tap('保存到心理');
  expect(api.confirmChatDiary).toHaveBeenCalledWith(source, {
    situation: proposal.situation, thought: proposal.thought, feeling: '有些犹豫',
    actions: [{ text: '和朋友聊了聊', kind: null, count: 1 }],
  });
  expect(saved).toHaveBeenCalledWith(source);
  expect(api.bookDiaryFollowUp).not.toHaveBeenCalled();
});

test('only an explicit appointment books and cancellation is available', async () => {
  api.bookDiaryFollowUp.mockImplementation(async (_id, due) => ({ status: 'scheduled', due_at: due.toISOString() }));
  api.cancelDiaryFollowUp.mockResolvedValue(undefined);
  await act(async () => { tree = create(<DiaryFollowUp api={api} id={source} onClose={jest.fn()} />); });
  await tap('确认预约');
  expect(api.bookDiaryFollowUp).not.toHaveBeenCalled();
  await tap('三天后 19:00');
  expect(api.bookDiaryFollowUp).not.toHaveBeenCalled();
  await tap('确认预约');
  expect(api.bookDiaryFollowUp).toHaveBeenCalledTimes(1);
  const when = api.bookDiaryFollowUp.mock.calls[0][1];
  expect(when.getHours()).toBe(19);
  await tap('取消这次回访');
  expect(api.cancelDiaryFollowUp).toHaveBeenCalledWith(source);
});

test('validates local dates and parses the stream event without fabrication', () => {
  expect(parseLocalAppointment('2099-02-30 12:30')).toBeNull();
  expect(parseLocalAppointment('2001-02-03 12:30')).toBeNull();
  expect(parseLocalAppointment('2099-02-28 12:30')?.getMinutes()).toBe(30);
  const event = parseChatStreamEvent({ type: 'message_completed', sources: [], input_tokens: 1,
    output_tokens: 1, diary_proposal: proposal });
  expect(event).toMatchObject({ diaryProposal: proposal });
});
