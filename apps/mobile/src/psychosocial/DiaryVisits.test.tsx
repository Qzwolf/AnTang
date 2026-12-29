import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Alert } from 'react-native';
import { parseVisits } from '../api/fear-diary';
import { DiaryVisits } from './DiaryVisits';

jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
const sent = '2026-12-22T12:53:00Z';
function sample(dedicated: boolean) {
  return parseVisits([{
    id: 'visit', entry_id: 'original', conversation_id: 'thread', sent_at: sent,
    dedicated, topic: '羽毛球', messages: ['想象中是什么感受？', '轻轻松松的', '谢谢你告诉我'].map((content, i) => ({
      id: 'm' + i, role: i === 1 ? 'user' : 'assistant', content, created_at: sent,
      marked: false, grouped: false, fragment: i === 1 && !dedicated ? '旧日记' : null,
    })),
  }]);
}
let tree: ReactTestRenderer;
const button = (label: string) => tree.root.findByProps({ accessibilityLabel: label });
async function tap(label: string) {
  await act(async () => { button(label).props.onPress(); });
}
async function render(dedicated: boolean) {
  const api = {
    getDiaryVisits: jest.fn().mockResolvedValue(sample(dedicated)),
    getFearDiary: jest.fn().mockResolvedValue([{ id: 'original', created_at: sent, note: '决定没去打球' }]),
    changeDiaryVisit: jest.fn().mockResolvedValue(undefined),
  };
  const resume = jest.fn();
  await act(async () => {
    tree = create(<DiaryVisits api={api} entryId={dedicated ? undefined : 'original'}
      close={jest.fn()} resume={resume} />);
  });
  return { api, resume };
}
afterEach(async () => { await act(async () => tree.unmount()); jest.restoreAllMocks(); });

test('short replies can be found with their question, marked, and resumed in the same visit', async () => {
  const { api, resume } = await render(true);
  await act(async () => button('搜索回访').props.onChangeText('轻轻松松的'));
  await tap('定位到这轮对话');
  expect(JSON.stringify(tree.toJSON())).toContain('想象中是什么感受？');
  await tap('标记这句话');
  expect(api.changeDiaryVisit).toHaveBeenCalledWith('visit', 'm1', { marked: true });
  await tap('取消标记');
  await tap('查看原日记');
  expect(JSON.stringify(tree.toJSON())).toContain('决定没去打球');
  await tap('返回');
  await tap('继续这次回访');
  expect(resume).toHaveBeenCalledWith('thread');
});

test('legacy folding requires explicit confirmation and can be undone', async () => {
  const { api } = await render(false);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  expect(api.getDiaryVisits).toHaveBeenCalledWith('original');
  expect(tree.root.findAllByProps({ accessibilityLabel: '继续这次回访' })).toHaveLength(0);
  await tap('核对旧日记');
  expect(api.changeDiaryVisit).not.toHaveBeenCalled();
  await act(async () => { alert.mock.calls[0][2]?.[1].onPress?.(); });
  expect(api.changeDiaryVisit).toHaveBeenCalledWith('visit', 'm1', { grouped: true });
  await tap('撤销归入');
  expect(api.changeDiaryVisit).toHaveBeenLastCalledWith('visit', 'm1', { grouped: false });
});
