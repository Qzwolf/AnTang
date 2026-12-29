import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { errorMessage, type ApiClient } from '../api/client';
import { actionLabels, type ActionKind, type ChatDiaryProposal, type DiaryAction, type DiaryCards } from '../api/fear-diary';
import { colors } from '../ui/theme';
import { accent, DiaryIcon } from './DiaryVisuals';

const fields = [['situation', '当时'], ['thought', '念头'], ['feeling', '感受']] as const;
const tones = ['#F6F5EF', '#EAF5F0', '#EDF4FA', '#FAF1E8'];

function Row({ label, text, index }: { label: string; text: string; index: number }) {
  return <View style={[s.line, { backgroundColor: tones[index] }]}>
    <Text style={s.tag}>{label}</Text><Text selectable style={s.quote}>{text}</Text>
  </View>;
}

export function DiaryCardSummary({ cards }: { cards: DiaryCards }) {
  return <View style={s.stack}>
    {fields.map(([key, label], i) => cards[key] ?
      <Row key={key} label={label} text={cards[key]!} index={i} /> : null)}
    {cards.actions.map((item, i) => <Row key={i} label="行为" index={3}
      text={item.text + (item.kind ? '\n' + actionLabels[item.kind] + ' · ' + item.count + ' 次' : '')} />)}
  </View>;
}

type Props = {
  api: Pick<ApiClient, 'confirmChatDiary'>;
  proposal: ChatDiaryProposal;
  onClose: () => void;
  onSaved: (id: string) => void;
  manualSource?: string;
};

export function ChatDiaryCard({ api, proposal, onClose, onSaved, manualSource }: Props) {
  const [editing, setEditing] = useState(manualSource !== undefined);
  const [form, setForm] = useState<DiaryCards>(proposal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  function patch(index: number, next: Partial<DiaryAction>) {
    setForm({ ...form, actions: form.actions.map((a, i) => i === index ? { ...a, ...next } : a) });
  }
  function clean(): DiaryCards {
    return {
      situation: form.situation?.trim() || null, thought: form.thought?.trim() || null,
      feeling: form.feeling?.trim() || null,
      actions: form.actions.filter(a => a.text.trim()).map(a => ({ ...a, text: a.text.trim() })),
    };
  }
  function button(label: string, press: () => void) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={press}
      style={[s.button, busy && s.dim]}>
      <Text style={s.link}>{label}</Text>
    </Pressable>;
  }
  async function save() {
    if (lock.current) return;
    const cards = clean();
    if (!cards.thought && !cards.feeling && !cards.actions.length) {
      setError('至少保留一项念头、感受或行为，也可以选择不用了。'); return;
    }
    lock.current = true; setBusy(true); setError('');
    try {
      const saved = await api.confirmChatDiary(proposal.source_message_id, cards);
      onSaved(saved.id);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); lock.current = false; }
  }
  return <View style={s.card}>
    <View style={s.header}><DiaryIcon name="cards" size={17} color={accent} />
      <Text style={s.kicker}>担心日记  ·  未保存</Text></View>
    <Text style={s.title}>要把这段经历留给自己吗？</Text>
    {manualSource && editing && <>
      <Text style={s.hint}>原消息可长按复制。只填想留下的部分，至少写一项念头、感受或行为。</Text>
      <Text selectable style={s.original}>{manualSource}</Text>
    </>}
    {editing ? <>
      {fields.map(([key, label]) => <View key={key} style={s.stack}>
        <Text style={s.tag}>{label}</Text>
        <TextInput multiline maxLength={400} editable={!busy} accessibilityLabel={'修改' + label}
          value={form[key] || ''} onChangeText={value => setForm({ ...form, [key]: value })}
          style={s.input} placeholder="可留空" placeholderTextColor={colors.muted} />
      </View>)}
      {form.actions.map((a, i) => <View key={i} style={s.stack}>
        <Text style={s.tag}>行为 {i + 1}</Text>
        <TextInput multiline maxLength={200} editable={!busy} accessibilityLabel={'修改行为' + (i + 1)}
          value={a.text} style={s.input} onChangeText={text => patch(i, { text, kind: null, count: 1 })} />
        <View style={s.actions}>{([null, ...Object.keys(actionLabels)] as (ActionKind | null)[]).map(kind =>
          <Pressable key={kind || 'note'} disabled={busy} accessibilityRole="radio"
            accessibilityState={{ checked: kind === a.kind }} style={[s.option, kind === a.kind && s.chosen]}
            onPress={() => patch(i, { kind })}>
            <Text style={s.link}>{kind ? actionLabels[kind] : '仅放日记'}</Text>
          </Pressable>)}</View>
        <View style={s.actions}>
          {!!a.kind && <>
            {button('减少一次', () => patch(i, { count: Math.max(1, a.count - 1) }))}
            <Text style={s.tag}>{a.count} 次</Text>
            {button('增加一次', () => patch(i, { count: Math.min(50, a.count + 1) }))}
          </>}
          {button('移除行为', () => setForm({ ...form, actions: form.actions.filter((_, j) => i !== j) }))}
        </View>
      </View>)}
      {form.actions.length < 6 && button('补充行为', () => setForm({ ...form,
        actions: [...form.actions, { text: '', kind: null, count: 1 }] }))}
    </> : <DiaryCardSummary cards={form} />}
    <Text style={s.hint}>确认后存入担心日记。念头、感受和已分类的行为也会分别存入心理卡片。回访由你另选。</Text>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <View style={s.actions}>
      {button('不用了', onClose)}
      {button(editing ? '看一下' : '修改一下', () => { setForm(clean()); setEditing(!editing); setError(''); })}
      <Pressable accessibilityRole="button" accessibilityLabel="保存到心理" disabled={busy}
        style={[s.button, s.primary, busy && s.dim]} onPress={() => void save()}>
        <Text style={[s.link, s.white]}>{busy ? '正在保存…' : '保存到心理'}</Text>
      </Pressable>
    </View>
  </View>;
}

const s = StyleSheet.create({
  original: { color: colors.ink, fontSize: 15, lineHeight: 23, padding: 12,
    borderRadius: 12, backgroundColor: '#EFF7F4' },
  card: { padding: 15, backgroundColor: colors.paper, borderRadius: 20, gap: 12,
    borderWidth: 1, borderColor: '#D8E9E3', marginVertical: 6 },
  header: { flexDirection: 'row', gap: 7, alignItems: 'center' },
  kicker: { color: accent, fontWeight: '600', fontSize: 13 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.ink },
  stack: { gap: 7 },
  line: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, gap: 13 },
  tag: { color: '#46625D', fontSize: 13, fontWeight: '600', lineHeight: 22 },
  quote: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.ink },
  hint: { fontSize: 13, lineHeight: 20, color: '#556F6A' },
  error: { color: '#994334', fontSize: 14 },
  input: { minHeight: 45, color: colors.ink, backgroundColor: colors.background, fontSize: 15,
    borderWidth: 1, borderColor: '#D4E6E0', padding: 10, borderRadius: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  button: { minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  primary: { flexGrow: 1, backgroundColor: accent, borderRadius: 14 },
  link: { fontSize: 14, color: accent, fontWeight: '600' },
  option: { paddingHorizontal: 9, minHeight: 42, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.line },
  chosen: { backgroundColor: colors.primarySoft, borderColor: accent },
  white: { color: colors.white }, dim: { opacity: .5 },
});
