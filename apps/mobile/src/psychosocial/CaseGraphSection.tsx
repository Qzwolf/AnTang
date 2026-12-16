import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { ApiClient } from '../api/client';
import type { CaseGraph } from '../api/types';
import { colors, radii, spacing, typefaces } from '../ui/theme';

import { CardControls } from './CardControls';

const THOUGHT_COLOR = '#8BA8A0';
const FEELING_COLOR = '#7FA7C9';

const LAYER_COLORS: Record<string, string> = {
  cognitive: THOUGHT_COLOR,
  affective: FEELING_COLOR,
};

function layerColor(layer: string): string {
  return LAYER_COLORS[layer] ?? THOUGHT_COLOR;
}

export type CaseGraphSectionProps = {
  api: Pick<ApiClient, 'getCaseGraph' | 'correctCaseNode' | 'deleteCaseNode'>;
  onChanged?: () => void;
};

export function CaseGraphSection({ api, onChanged }: CaseGraphSectionProps) {
  const [graph, setGraph] = useState<CaseGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .getCaseGraph()
      .then((next) => {
        if (!active) return;
        setGraph(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : '读取失败');
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const textOf = (id: string): string => {
    const node = graph?.nodes.find((item) => item.id === id);
    return node === undefined ? '' : node.text;
  };

  const hasNodes = (graph?.nodes.length ?? 0) > 0;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>你和我说过的话</Text>
      </View>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      {loadError !== null ? <Text style={styles.error}>{loadError}</Text> : null}
      {!loading && loadError === null && !hasNodes ? (
        <Text style={styles.empty}>
          还没有记下什么。即使当时没测血糖，也可以在聊天里说说你担心什么，比如「我怕今晚睡着后血糖会低」。
        </Text>
      ) : null}
      {graph?.nodes.map((node) => (
        <View key={node.id} style={styles.row}>
          <View style={[styles.bar, { backgroundColor: layerColor(node.layer) }]} />
          <View style={styles.rowBody}>
            <Text style={styles.rowText}>{node.text}</Text>
            <Text style={styles.rowMeta}>
              {node.kindLabel}
              {node.intensity === null ? '' : ` · 强度 ${node.intensity}/5`}
            </Text>
            <CardControls label={node.kindLabel} text={node.text}
              onSave={async (text) => {
                await api.correctCaseNode(node.id, node.text, text);
                setGraph(current => current && ({
                  ...current,
                  nodes: current.nodes.map(item => item.id === node.id ? { ...item, text } : item),
                }));
                onChanged?.();
              }}
              onDelete={async () => {
                await api.deleteCaseNode(node.id);
                setGraph(current => current && ({
                  nodes: current.nodes.filter(item => item.id !== node.id),
                  edges: current.edges.filter(edge =>
                    edge.fromNodeId !== node.id && edge.toNodeId !== node.id),
                }));
                onChanged?.();
              }}
            />
          </View>
        </View>
      ))}
      {graph !== null && graph.edges.length > 0 ? (
        <View style={styles.edgeBlock}>
          <Text style={styles.edgeLabel}>你说过的联系</Text>
          {graph.edges.map((edge) => (
            <Text key={`${edge.fromNodeId}-${edge.toNodeId}`} style={styles.edgeText}>
              {textOf(edge.fromNodeId)} → {edge.relationLabel} →{' '}
              {textOf(edge.toNodeId)}
            </Text>
          ))}
        </View>
      ) : null}
      {hasNodes ? (
        <Text style={styles.legend}>灰绿是念头，浅蓝是身上和心里的感觉</Text>
      ) : null}
      {hasNodes && <Text style={styles.footnote}>可以随时修改或删除卡片，原聊天会保留。</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.paper,
    borderRadius: radii.md,
    gap: spacing.sm,
    padding: spacing.lg,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  title: {
    color: colors.ink,
    fontFamily: typefaces.serif,
    fontSize: 18,
  },
  empty: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 14,
    lineHeight: 22,
  },
  error: {
    color: colors.danger,
    fontFamily: typefaces.sans,
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  bar: {
    alignSelf: 'stretch',
    borderRadius: 2,
    marginVertical: 3,
    width: 3,
  },
  rowBody: {
    flex: 1,
    gap: 3,
  },
  rowText: {
    color: colors.ink,
    fontFamily: typefaces.sans,
    fontSize: 16,
    lineHeight: 23,
  },
  rowMeta: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 12,
  },
  edgeBlock: {
    borderTopColor: colors.paperMuted,
    borderTopWidth: 1,
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
  },
  edgeLabel: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 12,
  },
  edgeText: {
    color: colors.ink,
    fontFamily: typefaces.sans,
    fontSize: 14,
    lineHeight: 21,
  },
  legend: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 12,
    lineHeight: 18,
  },
  footnote: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 12,
  },
});
