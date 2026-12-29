import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DiaryEntry } from '../api/fear-diary';
import { colors, spacing } from '../ui/theme';

export function discussionText(entry: DiaryEntry, question = ''): string {
  const lines = ['我想和你聊聊这篇担心日记。'];
  const add = (label: string, text?: string | null) => {
    if (text?.trim()) lines.push(label + '　' + text.trim());
  };
  const { chat_cards: cards, reflection: r } = entry;
  if (r) {
    add('当时', entry.note);
    add('念头', r.thought);
    add('感受', r.feeling);
    add('行为', r.action);
    add('后来', r.outcome);
    if (question) add('糖糖刚才问我', question);
    add(question ? '我的回答' : '现在', r.perspective);
  } else if (cards) {
    add('当时', cards.situation);
    add('念头', cards.thought);
    add('感受', cards.feeling);
    cards.actions.forEach(action => add('行为', action.text));
  } else {
    add('日记', entry.note);
    add('补充', entry.answer);
    add('回顾', entry.summary);
  }
  return lines.join('\n');
}

export function DiaryDiscussion({ initial, busy, onCancel, onSend }: {
  initial: string; busy: boolean; onCancel: () => void; onSend: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  const invalid = busy || !text.trim() || text.length > 2000;
  return <Modal visible presentationStyle="pageSheet" onRequestClose={onCancel}>
    <SafeAreaView style={s.page}>
      <KeyboardAvoidingView style={s.body} behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}>
        <Text style={s.title}>和糖糖聊聊这篇日记</Text>
        <Text style={s.hint}>可以修改或删去不想分享的部分。发送后，下方文字会留在对话里，原日记不变。</Text>
        <TextInput multiline accessibilityLabel="要分享的日记内容" value={text}
          onChangeText={setText} style={s.input} textAlignVertical="top" />
        <Text style={s.hint}>{text.length > 2000 ? '请先将分享内容缩短到 2000 字以内。' :
          busy ? '请等当前对话完成后再发送。' : '也可以补一句你想聊的问题。'}</Text>
        <View style={s.row}>
          <Pressable accessibilityLabel="取消分享" accessibilityRole="button" onPress={onCancel}
            style={s.action}><Text style={s.cancel}>取消</Text></Pressable>
          <Pressable accessibilityLabel="发送这篇日记" accessibilityRole="button" disabled={invalid}
            onPress={() => onSend(text.trim())} style={[s.action, s.send, invalid && { opacity: 0.45 }]}>
            <Text style={s.text}>发送给糖糖</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: colors.ink, fontWeight: '600', fontSize: 20 },
  hint: { color: colors.muted, lineHeight: 22, fontSize: 14 },
  input: { flex: 1, padding: 16, backgroundColor: colors.paper, borderRadius: 16,
    color: colors.ink, fontSize: 16, lineHeight: 25 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  action: { flex: 1, padding: 14, alignItems: 'center', borderRadius: 14 },
  send: { backgroundColor: colors.primaryPressed },
  cancel: { color: colors.primaryPressed, fontWeight: '600' },
  text: { color: colors.white, fontWeight: '600' },
});
