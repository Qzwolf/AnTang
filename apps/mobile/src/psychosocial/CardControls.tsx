import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import { type ActionKind } from '../api/fear-diary';
import { colors, radii, spacing } from '../ui/theme';

type Props = {
  label: string;
  text: string;
  onDelete: () => Promise<void>;
} & (
  | { behavior?: undefined; onSave: (text: string) => Promise<void> }
  | {
      behavior: { kind: string; count: number; labels: Record<ActionKind, string> };
      onSave: (text: string, kind: ActionKind, count: number) => Promise<void>;
    }
);

export function CardControls(props: Props) {
  const { label, text, behavior } = props;
  const [mode, setMode] = useState<'edit' | 'delete' | null>(null);
  const [draft, setDraft] = useState(text);
  const [kind, setKind] = useState(behavior?.kind);
  const [count, setCount] = useState(String(behavior?.count ?? 1));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const deleting = mode === 'delete';
  const validCount = /^(?:[1-9]|[1-4][0-9]|50)$/.test(count);
  const changed = draft.trim() !== text || (behavior && (
    kind !== behavior.kind || Number(count) !== behavior.count
  ));
  const invalid = !draft.trim() || !changed || (behavior && (!validCount || !kind));
  const disabled = busy || (!deleting && !!invalid);

  function open(next: 'edit' | 'delete') {
    setDraft(text);
    setKind(behavior?.kind);
    setCount(String(behavior?.count ?? 1));
    setError('');
    setMode(next);
  }

  async function submit() {
    if (disabled || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      if (deleting) await props.onDelete();
      else if (props.behavior) await props.onSave(draft.trim(), kind as ActionKind, Number(count));
      else await props.onSave(draft.trim());
      setMode(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '操作未完成，请稍后再试。');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <View style={s.links}>
    <Pressable accessibilityRole="button" accessibilityLabel={'修改' + label}
      onPress={() => open('edit')} style={s.link}>
      <Text style={s.accent}>修改</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={'删除' + label}
      onPress={() => open('delete')} style={s.link}>
      <Text style={s.muted}>删除</Text>
    </Pressable>
    {mode && <Modal transparent visible animationType="fade"
      onRequestClose={() => { if (!busy) setMode(null); }}>
      <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={s.sheet} accessibilityViewIsModal>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
            <Text style={s.title}>{deleting ? '删掉这条？' : '修改' + label}</Text>
            {deleting ? <>
              <Text style={s.quote}>{text || label}</Text>
              <Text style={s.hint}>{behavior
                ? '这条行为会从你的记录和统计中移除。授权医护仍可查看已撤回的记录。'
                : '这张卡片和它的连线会一起删除，其他卡片保留。'}
                原聊天、日记和已预约的日记回访会保留。</Text>
            </> : <>
              <TextInput multiline accessibilityLabel="修改记录内容" maxLength={behavior ? 200 : 400}
                value={draft} onChangeText={setDraft} editable={!busy} style={s.input}
                placeholder="用自己的话写下来" placeholderTextColor={colors.muted} />
              {behavior && <>
                <Text style={s.label}>行为分类</Text>
                <View style={s.choices}>
                  {Object.entries(behavior.labels).map(([key, title]) =>
                    <Pressable key={key} disabled={busy} accessibilityRole="radio"
                      accessibilityLabel={title} accessibilityState={{ checked: kind === key }}
                      style={[s.option, kind === key && s.chosen]} onPress={() => setKind(key)}>
                      <Text style={kind === key ? s.accent : s.muted}>{title}</Text>
                    </Pressable>)}
                </View>
                <View style={s.row}>
                  <Text style={s.label}>次数（1 到 50）</Text>
                  <TextInput accessibilityLabel="行为次数" value={count} onChangeText={setCount}
                    editable={!busy} keyboardType="number-pad" style={[s.input, s.count]} />
                </View>
                {!validCount && <Text style={s.error}>请输入 1 到 50 的整数。</Text>}
              </>}
              <Text style={s.hint}>关联日记中的卡片会同步修改，原聊天和写好的回顾保持原样。
                {behavior ? '原行为会标为已撤回，授权医护可查看。' : ''}</Text>
            </>}
            {!!error && <Text accessibilityLiveRegion="polite" style={s.error}>{error}</Text>}
            <View style={s.row}>
              <Pressable accessibilityRole="button" accessibilityLabel={deleting ? '取消删除' : '取消修改'}
                disabled={busy} onPress={() => setMode(null)} style={s.cancel}>
                <Text style={s.muted}>取消</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={deleting ? '确认删除' : '保存修改'}
                disabled={disabled} accessibilityState={{ disabled }} onPress={() => void submit()}
                style={[s.confirm, deleting && s.destructive, disabled && s.disabled]}>
                <Text style={s.confirmText}>{busy ? '处理中…' : deleting ? '确认删除' : '保存修改'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>}
  </View>;
}

const s = StyleSheet.create({
  links: { flexDirection: 'row', gap: spacing.md, justifyContent: 'flex-end' },
  link: { minHeight: 42, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  muted: { color: colors.muted, fontSize: 14 },
  accent: { color: colors.primaryPressed, fontWeight: '600' },
  overlay: { flex: 1, padding: spacing.lg, justifyContent: 'center', backgroundColor: '#142D3059' },
  sheet: { maxHeight: '90%', backgroundColor: colors.paper, borderRadius: radii.lg, overflow: 'hidden' },
  body: { padding: spacing.lg, gap: spacing.sm },
  title: { color: colors.ink, fontSize: 19, fontWeight: '600' },
  quote: { backgroundColor: colors.paperMuted, borderRadius: radii.sm, padding: 14,
    color: colors.ink, fontSize: 16, lineHeight: 24 },
  input: { borderWidth: 1, borderColor: '#B5CDC8', borderRadius: radii.sm, padding: 12,
    color: colors.ink, fontSize: 16, minHeight: 86, textAlignVertical: 'top' },
  label: { color: colors.text, fontSize: 15, fontWeight: '500' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { paddingHorizontal: 12, justifyContent: 'center', minHeight: 42, borderRadius: radii.sm,
    borderColor: colors.line, borderWidth: 1 },
  chosen: { backgroundColor: colors.primarySoft, borderColor: colors.primaryPressed },
  count: { minHeight: 44, width: 72, textAlign: 'center', textAlignVertical: 'center' },
  hint: { fontSize: 13, color: colors.muted, lineHeight: 21 },
  error: { color: '#A03732', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, justifyContent: 'space-between' },
  cancel: { flex: 1, minHeight: 46, justifyContent: 'center', alignItems: 'center' },
  confirm: { flex: 2, minHeight: 46, justifyContent: 'center', alignItems: 'center',
    backgroundColor: '#12745F', borderRadius: radii.sm },
  destructive: { backgroundColor: '#AF423B' },
  confirmText: { color: colors.white, fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});
