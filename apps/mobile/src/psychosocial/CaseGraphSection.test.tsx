import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import type { CaseGraph } from '../api/types';
import { CaseGraphSection } from './CaseGraphSection';

function collectText(children: unknown): string {
  if (typeof children === 'string') return children;
  if (typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(collectText).join('');
  if (
    children !== null &&
    typeof children === 'object' &&
    'props' in (children as { props?: unknown })
  ) {
    const props = (children as { props?: { children?: unknown } }).props;
    return collectText(props?.children);
  }
  return '';
}

function treeText(tree: ReactTestRenderer): string {
  return tree.root
    .findAll(() => true)
    .map((node) => collectText(node.props?.children))
    .join('\n');
}

function buildApi(graph: CaseGraph) {
  return {
    getCaseGraph: async () => graph,
    correctCaseNode: jest.fn(),
    deleteCaseNode: jest.fn(),
  };
}

async function render(graph: CaseGraph): Promise<ReactTestRenderer> {
  const api = buildApi(graph);
  let tree: ReactTestRenderer | undefined;
  await act(async () => {
    tree = create(<CaseGraphSection api={api} />);
  });
  return tree!;
}

const GRAPH: CaseGraph = {
  nodes: [
    {
      id: 'n1',
      layer: 'cognitive',
      kindLabel: '念头',
      text: '我一到晚上就害怕',
      intensity: null,
    },
    {
      id: 'n2',
      layer: 'affective',
      kindLabel: '情绪',
      text: '心里发紧',
      intensity: 3,
    },
  ],
  edges: [
    {
      fromNodeId: 'n1',
      toNodeId: 'n2',
      relationLabel: '触发',
      note: '因为怕夜里低血糖',
    },
  ],
};

describe('CaseGraphSection', () => {
  it('says plainly that there is nothing recorded yet', async () => {
    const tree = await render({ nodes: [], edges: [] });

    expect(treeText(tree)).toContain('还没有记下什么');
  });

  it('lists what he said, with the intensity only where it belongs', async () => {
    const tree = await render(GRAPH);
    const text = treeText(tree);

    expect(text).toContain('我一到晚上就害怕');
    expect(text).toContain('心里发紧');
    expect(text).toContain('情绪 · 强度 3/5');
    expect(text).not.toContain('念头 · 强度');
  });

  it('draws the causal link with his own words on both ends', async () => {
    const tree = await render(GRAPH);

    expect(treeText(tree)).toContain(
      '我一到晚上就害怕 → 触发 → 心里发紧',
    );
  });

  it('keeps the explanation at the bottom instead of over the list', async () => {
    const tree = await render(GRAPH);
    const text = treeText(tree);

    expect(text).toContain('灰绿是念头，浅蓝是身上和心里的感觉');
    expect(text).toContain('可以随时修改或删除卡片');
  });

  it('keeps failed edits local and updates both ends of a link only after saving', async () => {
    const api = buildApi(GRAPH);
    const onChanged = jest.fn();
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(<CaseGraphSection api={api} onChanged={onChanged} />); });
    const item = (label: string) => tree.root.findByProps({ accessibilityLabel: label });
    const tap = async (label: string) => act(async () => { item(label).props.onPress(); });
    await tap('修改念头');
    await act(async () => item('修改记录内容').props.onChangeText('   '));
    expect(item('保存修改').props.disabled).toBe(true);
    await act(async () => item('修改记录内容').props.onChangeText('  我担心今晚睡不好  '));
    api.correctCaseNode.mockRejectedValueOnce(new Error('网络不可用'));
    await tap('保存修改');
    expect(item('修改记录内容').props.value.trim()).toBe('我担心今晚睡不好');
    expect(treeText(tree)).toContain('网络不可用');
    expect(onChanged).not.toHaveBeenCalled();
    await tap('保存修改');
    expect(api.correctCaseNode).toHaveBeenCalledWith('n1', '我一到晚上就害怕', '我担心今晚睡不好');
    expect(treeText(tree)).toContain('我担心今晚睡不好 → 触发 → 心里发紧');
    await tap('删除情绪');
    await tap('取消删除');
    expect(api.deleteCaseNode).not.toHaveBeenCalled();
    await tap('删除情绪');
    await tap('确认删除');
    expect(api.deleteCaseNode).toHaveBeenCalledWith('n2');
    expect(treeText(tree)).not.toContain('心里发紧');
    expect(treeText(tree)).not.toContain('触发');
    expect(treeText(tree)).toContain('我担心今晚睡不好');
    expect(onChanged).toHaveBeenCalledTimes(2);
  });
});
