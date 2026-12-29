import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import { errorMessage, type ApiClient } from '../api/client';
import type { DiaryCards, DiaryDraft, Reflection } from '../api/fear-diary';
import { formatEventTime } from '../ui/event-time-field';
import { colors, radii, spacing } from '../ui/theme';
import { accent, DiaryIcon, DiaryLandscape } from './DiaryVisuals';

type CardField = 'thought' | 'feeling' | 'action';
type FieldName = CardField | 'outcome' | 'perspective';
type Card = { text: string; detail: string };
type ReflectionApi = Pick<ApiClient, 'getCaseGraph' | 'getBeliefEvents' | 'getFearBehaviorLogs' | 'reviewFearDiary'>;
type Props = {
  api: ReflectionApi;
  initialCards?: DiaryCards | null;
  note: string;
  setNote: (text: string) => void;
  onClose: () => void;
  onSafety: () => void;
  onSave: (draft: DiaryDraft) => void;
  onDiscuss?: (draft: DiaryDraft, question: string) => void;
  saving: boolean;
  error: string;
  history: ReactNode;
};

const steps = [
  { label: '当时', title: '那一刻，你在担心什么？', help: '回想一件过去的事。可以自己写，也可以从已有卡片里选。' },
  { label: '后来', title: '后来发生了什么？', help: '把实际发生的事写下来。还有些事不确定，也可以留白。' },
  { label: '现在', title: '换个角度看一看', help: '如果好朋友也有过这段经历，你会对朋友说些什么？' },
];

const cardLabels = { thought: '念头', feeling: '感受', action: '行为' };

async function readCards(api: ReflectionApi, field: CardField): Promise<Card[]> {
  if (field === 'action') {
    const logs = await api.getFearBehaviorLogs();
    return logs.map((log) => ({
      text: log.note?.trim() || log.label,
      detail: formatEventTime(new Date(log.occurredAt)) + ' · ' + log.label,
    }));
  }
  const layer = field === 'thought' ? 'cognitive' : 'affective';
  const graph = api.getCaseGraph().then(({ nodes }) => nodes
    .filter((node) => node.layer === layer)
    .map((node) => ({ text: node.text, detail: node.kindLabel })));
  if (field === 'feeling') return graph;
  const beliefs = api.getBeliefEvents().then((events) => events.map((event) => ({
    text: event.quote, detail: formatEventTime(new Date(event.detectedAt)),
  })));
  const sources = await Promise.allSettled([graph, beliefs]);
  const cards = sources.flatMap((source) => source.status === 'fulfilled' ? source.value : []);
  if (!cards.length && sources.some((source) => source.status === 'rejected')) {
    throw new Error('暂时无法读取念头卡，你也可以直接写下自己的话。');
  }
  return Array.from(new Map(cards.map((card) => [card.text, card])).values());
}

function CardPicker({ api, field, onPick, onCancel }: {
  api: ReflectionApi;
  field: CardField;
  onPick: (value: string) => void;
  onCancel: () => void;
}) {
  const [items, setItems] = useState<Card[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    readCards(api, field).then(
      (data) => { if (active) setItems(data); },
      (reason) => { if (active) setError(errorMessage(reason)); },
    );
    return () => { active = false; };
  }, [api, field]);

  return <View style={s.stack}>
    <Text style={s.title}>从{cardLabels[field]}卡里选一句</Text>
    <Text style={s.hint}>只选属于这次经历的内容。选中的文字会替换这一栏，保存前可以修改。</Text>
    {error ? <Text style={s.hint}>{error}</Text> : !items ? <Text>正在读取…</Text> :
      !items.length ? <Text style={s.hint}>暂时没有合适的卡片，回去直接写也可以。</Text> :
      items.map((item, index) => (
        <Pressable key={index} accessibilityRole="button" accessibilityLabel={'选用 ' + item.text}
          onPress={() => onPick(item.text)} style={s.box}>
          <Text style={s.caption}>{item.detail}</Text>
          <Text style={s.content}>{item.text}</Text>
        </Pressable>
      ))}
    <Pressable accessibilityRole="button" onPress={onCancel} style={s.link}>
      <Text style={s.green}>返回自己写</Text>
    </Pressable>
  </View>;
}

function Field({ label, value, onChange, placeholder, pick, disabled = false }: {
  label: string; value: string; placeholder: string; onChange: (text: string) => void;
  disabled?: boolean;
  pick?: { field: CardField; onPress: () => void };
}) {
  return <View style={s.formRow}>
    <View style={s.row}>
      <Text style={s.label}>{label}</Text>
      {pick && <Pressable accessibilityRole="button" hitSlop={5}
        accessibilityLabel={'从' + cardLabels[pick.field] + '卡选'} onPress={pick.onPress} style={s.source}>
        <DiaryIcon name="cards" size={15} />
        <Text style={s.sourceText}>从{cardLabels[pick.field]}卡选</Text>
      </Pressable>}
    </View>
    <TextInput multiline accessibilityLabel={label} maxLength={2000} value={value} editable={!disabled}
      placeholderTextColor="#758B85" placeholder={placeholder} onChangeText={onChange} style={s.input} />
  </View>;
}

function Memory({ label, text }: { label: string; text: string }) {
  if (!text) return null;
  return <View style={s.memory}>
    <Text style={s.caption}>{label}</Text>
    <Text style={s.content}>{text}</Text>
  </View>;
}

export function GuidedReflection({ api, initialCards, note, setNote, onClose, onSafety, onSave, onDiscuss, saving, error, history }: Props) {
  const [step, setStep] = useState(0);
  const [picker, setPicker] = useState<CardField | null>(null);
  const [draft, setDraft] = useState(() => ({
    thought: initialCards?.thought ?? '', feeling: initialCards?.feeling ?? '',
    action: initialCards?.actions.map(item => item.text).join('；') ?? '',
    outcome: '', perspective: '',
  }));
  const [question, setQuestion] = useState('');
  const [aiStatus, setAiStatus] = useState<'idle' | 'busy' | 'asked' | 'stopped' | 'failed'>('idle');
  const requestId = useRef(0);
  const asking = useRef(false);
  useEffect(() => () => { requestId.current++; }, []);
  const hasBasics = !!note.trim() && !!draft.thought.trim();
  const current = steps[step];
  const waiting = aiStatus === 'busy';
  const reflection: Reflection = {
    thought: draft.thought.trim(),
    action: draft.action.trim() || null,
    feeling: draft.feeling.trim() || null,
    outcome: draft.outcome.trim() || null,
    perspective: draft.perspective.trim() || null,
  };
  function change(field: FieldName, value: string) {
    if (field !== 'perspective') setQuestion('');
    setDraft((previous) => ({ ...previous, [field]: value }));
  }
  function goBack() {
    if (picker) setPicker(null);
    else if (step > 0) {
      requestId.current++;
      asking.current = false;
      if (waiting) setAiStatus('stopped');
      setStep(step - 1);
    } else onClose();
  }
  async function ask() {
    if (asking.current) return;
    asking.current = true;
    const stamp = ++requestId.current;
    setAiStatus('busy');
    try {
      const { thought, action, feeling, outcome } = reflection;
      const result = await api.reviewFearDiary({ note: note.trim(), reflection: { thought, action, feeling, outcome } });
      if (stamp !== requestId.current) return;
      if (result.kind === 'safety') { onSafety(); return; }
      if (result.kind === 'stop') { setAiStatus('stopped'); return; }
      if (result.kind !== 'question') { setAiStatus('failed'); return; }
      setQuestion(result.text);
      setAiStatus('asked');
    } catch {
      if (stamp === requestId.current) setAiStatus('failed');
    } finally {
      if (stamp === requestId.current) asking.current = false;
    }
  }

  function cardField(field: CardField, label: string, placeholder: string) {
    return <Field label={label} value={draft[field]} placeholder={placeholder}
      onChange={(text) => change(field, text)} pick={{ field, onPress: () => setPicker(field) }} />;
  }
  function next() {
    if (step < 2) setStep(step + 1);
    else onSave({ note: note.trim(), reflection });
  }

  return <View style={s.screen}>
    <View style={s.toolbar}>
      <Pressable accessibilityRole="button" accessibilityLabel="上一步" disabled={saving} onPress={goBack} style={s.icon}>
        <DiaryIcon name="back" size={23} color={colors.ink} />
      </Pressable>
      <Text style={s.toolbarTitle}>担心日记</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="离开回顾" disabled={saving} onPress={onClose} style={s.icon}>
        <DiaryIcon name="close" size={21} color={colors.muted} />
      </Pressable>
    </View>
    {!picker && <View style={s.steps}>
      {steps.map((item, i) => <View key={item.label} style={s.step}>
        <View style={[s.track, i <= step && s.complete]} />
        <Text style={[s.caption, i === step && s.green]}>{item.label}</Text>
      </View>)}
    </View>}
    <ScrollView key={picker || step} style={s.screen} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
      {picker ? <CardPicker api={api} field={picker} onCancel={() => setPicker(null)}
        onPick={(value) => { change(picker, value); setPicker(null); }} /> : <>
        <View style={s.header}>
          <View style={s.intro}>
            <Text style={s.title}>{current.title}</Text>
            <Text style={s.hint}>{step === 2 && question ? '只写你认同的想法，暂时没有答案也可以。' : current.help}</Text>
          </View>
          <DiaryLandscape width={76} />
        </View>
        {step === 0 && <View style={s.form}>
          <Field label="当时发生了什么" value={note} onChange={(text) => { setNote(text); setQuestion(''); }}
            placeholder="当时你在哪里，正在做什么？" />
          {cardField('thought', '当时的念头', '那一刻，最担心发生什么？')}
          {cardField('feeling', '我的感受（选填）', '心情或身体的感觉')}
          {cardField('action', '我的行动（选填）', '你做了什么，或决定不做什么？')}
        </View>}
        {step === 1 && <>
          <View style={s.box}>
            <Memory label="当时我担心" text={draft.thought} />
            <Memory label="我做了什么" text={draft.action} />
          </View>
          <Field label="实际发生的事（选填）" value={draft.outcome}
            placeholder="哪些和预想的一样？哪些不一样？" onChange={(text) => change('outcome', text)} />
          {history}
        </>}
        {step === 2 && <>
          <View style={s.box}>
            <Memory label="当时我担心" text={draft.thought} />
            <Memory label="后来发生的事" text={draft.outcome} />
          </View>
          <View style={s.coach}>
            <View style={s.coachTitle}>
              <DiaryIcon name="spark" />
              <Text style={s.green}>糖糖的提问</Text>
            </View>
            {question ? <Text style={s.content}>{question}</Text> :
             aiStatus === 'stopped' || aiStatus === 'asked' ? <Text style={s.hint}>提问已结束，你可以按自己的想法写。</Text> :
              <>
                <Text style={s.hint}>{aiStatus === 'failed' ? '暂时无法提问，可以自己写或直接保存。' : '选择提问后，AI 会读取前两步的文字，不会收到历史血糖读数。'}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="请糖糖问我一句" disabled={waiting || saving}
                  onPress={() => void ask()} style={s.ask}>
                  <Text style={s.green}>{waiting ? '正在准备问题…' : '请糖糖问我一句'}</Text>
                </Pressable>
              </>}
          </View>
          <Field label={question ? '我的回答（选填）' : '留给自己的一句话（选填）'} value={draft.perspective} disabled={saving}
            placeholder={question ? '当时我希望……' : '现在回头看，我想对自己说……'} onChange={(text) => change('perspective', text)} />
          <Text style={s.hint}>{initialCards ? '确认后，回顾会保存在原来那条日记里。单独的心理卡片保持原样。' :
            '确认后，三步中填写的文字会一起保存到你的账号。'}</Text>
          {onDiscuss && <Text style={s.hint}>只保存不会发给糖糖。想接着聊，可以先预览、删改，再决定是否发送。</Text>}
        </>}
        {!!error && <Text accessibilityLiveRegion="polite" style={s.hint}>{error}</Text>}
      </>}
    </ScrollView>
    <View style={s.footer}>
      {!picker && <Pressable accessibilityRole="button" disabled={saving || !hasBasics || waiting}
        accessibilityLabel={step === 2 ? '确认保存这次回顾' : '下一步'}
        onPress={next} style={[s.primary, (saving || !hasBasics || waiting) && s.disabled]}>
        <Text style={s.primaryText}>{saving ? '正在保存…' : step === 2 ? '确认保存这次回顾' : '下一步'}</Text>
        <DiaryIcon name={step === 2 ? 'check' : 'next'} color={colors.white} />
      </Pressable>}
      {!picker && step === 2 && onDiscuss && aiStatus !== 'stopped' &&
        <Pressable accessibilityRole="button" accessibilityLabel="保存并让糖糖回应"
          disabled={saving || !hasBasics || waiting} style={[s.link, (saving || waiting) && s.disabled]}
          onPress={() => onDiscuss({ note: note.trim(), reflection }, question)}>
          <Text style={s.green}>保存并让糖糖回应　›</Text>
        </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="我现在可能低血糖" disabled={saving}
        onPress={() => { requestId.current++; onSafety(); }} style={s.link}>
        <Text style={s.help}>我现在可能低血糖</Text>
      </Pressable>
    </View>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingTop: 6 },
  toolbarTitle: { color: colors.ink, fontWeight: '600', fontSize: 17 },
  icon: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  steps: { flexDirection: 'row', paddingHorizontal: spacing.lg, gap: 8, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  step: { flex: 1, gap: 6 },
  track: { height: 4, borderRadius: 2, backgroundColor: '#DCE8E4' },
  complete: { backgroundColor: '#239B81' },
  body: { paddingHorizontal: spacing.lg, paddingTop: 10, paddingBottom: spacing.xl, gap: 17 },
  stack: { gap: spacing.md },
  header: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  intro: { flex: 1, gap: 6 },
  title: { fontSize: 22, lineHeight: 31, color: colors.ink, fontWeight: '700' },
  hint: { color: '#546C66', fontSize: 14, lineHeight: 21 },
  caption: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  content: { color: colors.ink, fontSize: 16, lineHeight: 24 },
  form: { gap: 14 },
  formRow: { gap: 7 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  label: { fontSize: 15, color: colors.ink, fontWeight: '600', lineHeight: 24 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, paddingHorizontal: 6 },
  sourceText: { color: accent, fontSize: 13, fontWeight: '500' },
  input: { borderColor: '#D6E4DF', borderWidth: 1, borderRadius: 15, backgroundColor: colors.paper,
    paddingHorizontal: 15, paddingVertical: 12, fontSize: 16, color: colors.ink, lineHeight: 24,
    minHeight: 74, textAlignVertical: 'top' },
  box: { gap: 14, padding: 17, backgroundColor: colors.paper, borderRadius: radii.md, borderColor: colors.line, borderWidth: 1 },
  memory: { gap: 4 },
  coach: { backgroundColor: '#E5F4EF', padding: 16, gap: 8, borderRadius: radii.md },
  coachTitle: { flexDirection: 'row', gap: 7, alignItems: 'center' },
  ask: { alignSelf: 'flex-start', backgroundColor: colors.paper, borderRadius: radii.pill,
    paddingHorizontal: 16, justifyContent: 'center', minHeight: 40, marginTop: 3 },
  green: { color: accent, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: 10, paddingBottom: 4, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  primary: { backgroundColor: accent, borderRadius: radii.md, minHeight: 50, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 10 },
  primaryText: { color: colors.white, fontSize: 16, fontWeight: '600' },
  link: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  help: { color: '#96513C', fontSize: 14 },
  disabled: { opacity: 0.45 },
});
