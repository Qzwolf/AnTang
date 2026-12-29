import { useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, type ApiClient } from '../api/client';
import type { DiaryDraft, DiaryEntry, DiaryQuestion } from '../api/fear-diary';
import type { CgmSample } from '../api/types';
import { colors, radii, spacing } from '../ui/theme';
import { formatEventTime } from '../ui/event-time-field';
import { discussionText } from './DiaryDiscussion';
import type { DiaryPreference } from './useDiaryPreference';
import { DiaryCardSummary } from './ChatDiaryCard';
import { DiaryVisits, type VisitApi } from './DiaryVisits';
import { DiaryFollowUp } from './DiaryFollowUp';
import { GuidedReflection } from './GuidedReflection';
import { accent, DiaryIcon, DiaryLandscape, ReflectionSummary } from './DiaryVisuals';

type DiaryApi = Partial<VisitApi> & Pick<ApiClient, 'getFearDiary' | 'saveFearDiary' | 'deleteFearDiary' | 'completeChatReflection' | 'bookDiaryFollowUp' | 'cancelDiaryFollowUp' | 'reviewFearDiary' | 'getCgmSamples' | 'getCaseGraph' | 'getBeliefEvents' | 'getFearBehaviorLogs'>;
type Mode = 'plain' | 'guided';
type Props = {
  api: DiaryApi; onOpenChat: () => void;
  revision?: number; onCardsRemoved?: () => void;
  preference?: DiaryPreference; discuss?: (text: string) => void;
  resumeVisit?: (id: string) => void;
  openDiary?: boolean; onDiaryOpened?: () => void;
};
type Question = { question: DiaryQuestion; text: string };

function Button({ label, onPress, disabled = false }: {
  label: string; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    accessibilityState={{ disabled }} onPress={onPress} style={[s.button, disabled && s.disabled]}>
    <Text style={s.buttonText}>{label}</Text>
  </Pressable>;
}

function HistorySamples({ api }: { api: DiaryApi }) {
  const [opened, setOpened] = useState(false);
  const [when, setWhen] = useState('');
  const [result, setResult] = useState<CgmSample[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function fetchNearby() {
    setError('');
    setResult(null);
    const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(when.trim());
    const [year, month, day, hour, minute] = (match?.slice(1) ?? []).map(Number);
    const date = new Date(year, month - 1, day, hour, minute);
    if (!match || date.getFullYear() !== year || date.getMonth() !== month - 1 ||
        date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute ||
        date.getTime() > Date.now() || Date.now() - date.getTime() > 7 * 86400000) {
      setError('请输入近七天的本地日期和时间，格式为 年-月-日 时:分。'); return;
    }
    setBusy(true);
    try {
      const series = await api.getCgmSamples(7);
      const distance = (sample: CgmSample) => Math.abs(Date.parse(sample.recordedAt) - date.getTime());
      setResult(series.samples.filter((sample) => distance(sample) <= 30 * 60000)
        .sort((a, b) => distance(a) - distance(b)).slice(0, 5)
        .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt)));
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  const toggleLabel = opened ? '收起历史 CGM' : '对照历史 CGM（可选）';
  return <View style={s.history}>
    <Pressable accessibilityRole="button" accessibilityLabel={toggleLabel}
      accessibilityState={{ expanded: opened }} onPress={() => setOpened(!opened)} style={s.historyHeader}>
      <DiaryIcon name="chart" />
      <Text style={s.historyLabel}>{toggleLabel}</Text>
      <Text style={s.toggle}>{opened ? '−' : '+'}</Text>
    </Pressable>
    {opened && <>
      <Text style={s.hint}>输入近七天的本地时间，查看前后半小时内最近的五条读数。仅供回看，不发给 AI。</Text>
      <View style={s.query}>
        <TextInput accessibilityLabel="经历时间" editable={!busy} placeholder="YYYY-MM-DD HH:mm"
          placeholderTextColor={colors.muted} style={s.timeInput} maxLength={16}
          value={when} onChangeText={(value) => { setWhen(value); setResult(null); setError(''); }} />
        <Pressable accessibilityRole="button" accessibilityLabel="查看这个时段" disabled={busy}
          onPress={() => void fetchNearby()} style={s.queryButton}>
          <Text style={s.linkText}>{busy ? '查询中' : '查看'}</Text>
        </Pressable>
      </View>
      {!!error && <Text style={s.hint}>{error}</Text>}
      {result?.length === 0 && <Text style={s.hint}>这个时段没有已导入的读数。</Text>}
      {!!result?.length && <Text style={s.unit}>历史读数 · mmol/L</Text>}
      {!!result?.length && <View style={s.readings}>
        {result.map((point, i) => {
          const time = new Date(point.recordedAt);
          const day = time.toDateString() === new Date(when.replace(' ', 'T')).toDateString()
            ? '' : (time.getMonth() + 1) + '/' + time.getDate() + ' ';
          const clock = day + String(time.getHours()).padStart(2, '0') + ':' + String(time.getMinutes()).padStart(2, '0');
          return <View style={s.point} key={point.recordedAt + i}>
            <Text style={s.number}>{(point.valueMgDl / 18).toFixed(1)}</Text>
            <Text style={s.time}>{clock}</Text>
          </View>;
        })}
      </View>}
    </>}
  </View>;
}

function DiaryEditor({ api, mode, origin, onClose, onOpenChat, onSaved, discuss }: Props & {
  mode: Mode;
  origin?: DiaryEntry;
  onClose: () => void; onSaved: () => void;
}) {
  const [id] = useState(() => origin?.id ?? randomUUID());
  const [note, setNote] = useState(origin?.chat_cards?.situation ?? '');
  const [ask, setAsk] = useState<Question | null>(null);
  const [answer, setAnswer] = useState('');
  const [summary, setSummary] = useState<string | null>(null);
  const [safety, setSafety] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'ai' | 'save' | null>(null);
  const inFlight = useRef(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);

  function stopForSafety() {
    generation.current++;
    setBusy(null); inFlight.current = false;
    setSafety(true); setError('');
  }
  function close() {
    if (busy === 'save') return;
    if ((!note.trim() && mode === 'plain') || safety) { onClose(); return; }
    Alert.alert('放弃这次草稿？', '离开后，这次未保存的文字会清空。', [
      { text: '继续编辑', style: 'cancel' }, { text: '放弃草稿', style: 'destructive', onPress: onClose },
    ]);
  }
  async function review(skip = false) {
    if (inFlight.current) return;
    const reply = skip ? '' : answer.trim();
    if (skip) setAnswer('');
    const stamp = ++generation.current;
    inFlight.current = true; setBusy('ai'); setError('');
    try {
      const result = await api.reviewFearDiary({ note, question: ask?.question, answer: reply || null });
      if (generation.current !== stamp) return;
      if (result.kind === 'safety') { stopForSafety(); return; }
      if (result.kind === 'stop') {
        setAsk(null); setAnswer(''); setSummary(null); setError('回顾已结束。你可以只保存原话或离开。');
      } else if (result.kind === 'question' && !ask) {
        setAsk({ question: result.question, text: result.text });
      } else if (result.kind === 'summary' && ask) {
        setSummary(result.text);
      } else throw new Error('这次回顾未完成，可以只保存原话。');
    } catch (reason) { if (generation.current === stamp) setError(errorMessage(reason)); }
    finally { if (generation.current === stamp) { inFlight.current = false; setBusy(null); } }
  }
  async function save(withReview: boolean) {
    if (inFlight.current) return;
    const draft: DiaryDraft = { note: note.trim() };
    if (withReview && ask && summary?.trim()) {
      Object.assign(draft, { question: ask.question, answer: answer.trim() || null, summary: summary.trim() });
    }
    await persist(draft);
  }

  async function persist(draft: DiaryDraft, shareQuestion?: string) {
    if (inFlight.current) return;
    const stamp = ++generation.current;
    inFlight.current = true; setBusy('save'); setError('');
    try {
      const saved = origin ? await api.completeChatReflection(id, draft) : await api.saveFearDiary(id, draft);
      if (generation.current !== stamp) return;
      onSaved();
      // This opens an editable preview. Only its separate send action starts a chat.
      if (shareQuestion !== undefined) discuss?.(discussionText(saved, shareQuestion));
    } catch (reason) {
      if (generation.current === stamp) setError(errorMessage(reason));
    } finally {
      if (generation.current === stamp) { inFlight.current = false; setBusy(null); }
    }
  }
  if (mode === 'guided' && !safety) {
    return <Modal visible onRequestClose={close} presentationStyle="pageSheet">
      <SafeAreaView style={s.screen}>
        <GuidedReflection api={api} initialCards={origin?.chat_cards} note={note} setNote={setNote} onClose={close}
          onSafety={stopForSafety} saving={busy === 'save'} error={error}
          onSave={(draft) => void persist(draft)}
          onDiscuss={discuss ? (draft, question) => void persist(draft, question) : undefined} history={<HistorySamples api={api} />} />
      </SafeAreaView>
    </Modal>;
  }
  return <Modal visible onRequestClose={close} presentationStyle="pageSheet">
    <SafeAreaView style={s.screen}><ScrollView contentContainerStyle={s.editor} keyboardShouldPersistTaps="handled">
      <Text style={s.title}>{safety ? '先照顾现在的情况' : '写一条担心日记'}</Text>
      {safety ? <>
        <Text style={s.note}>回顾已暂停。如果此刻可能低血糖，请先按你和医疗团队商定的低血糖处理计划行动。</Text>
        <View style={s.urgent}>
          <Text style={s.note}>如果意识不清、无法吞咽或需要他人帮助，请立即寻求身边的人和当地急救帮助，别等聊天回复。</Text>
        </View>
        {!!note.trim() && <Button label="只保留原话并结束" disabled={!!busy} onPress={() => void save(false)} />}
        {!!error && <Text accessibilityLiveRegion="polite" style={s.hint}>{error}</Text>}
        <Button label="结束回顾，返回对话" disabled={!!busy} onPress={onOpenChat} />
        <Button label="关闭" disabled={!!busy} onPress={onClose} />
      </> : <>
        <Text style={s.hint}>回想一次已经过去的经历。只保存原话会将日记存入你的账号。选择 AI 回顾时，这次输入会交给模型处理。</Text>
        <Button label="我现在可能低血糖" disabled={busy === 'save'} onPress={stopForSafety} />
        <Text style={s.label}>我的原话</Text>
        <TextInput accessibilityLabel="我的原话" placeholder="当时发生了什么，你想记下什么？" multiline maxLength={2000}
          editable={!busy && !ask} value={note} onChangeText={setNote} style={s.field} />
        {ask && <>
          <Text style={s.label}>{ask.text}</Text>
          <TextInput accessibilityLabel="我的回答" placeholder="可以跳过" multiline maxLength={2000}
            editable={!busy && summary === null} value={answer} onChangeText={setAnswer} style={s.field} />
        </>}
        {summary !== null && <>
          <Text style={s.label}>糖糖整理的草稿 · 可修改</Text>
          <TextInput accessibilityLabel="编辑回顾摘要" value={summary} onChangeText={setSummary}
            editable={!busy} multiline maxLength={4002} style={s.field} />
          <Button label="确认并保存回顾" disabled={!!busy || !summary.trim()} onPress={() => void save(true)} />
        </>}
        {!ask && <Button label="请糖糖陪我回顾一次" disabled={!!busy || !note.trim()} onPress={() => void review()} />}
        {ask && summary === null && <>
          <Button label="整理我的回答" disabled={!!busy || !answer.trim()} onPress={() => void review()} />
          <Button label="跳过问题，整理原话" disabled={!!busy} onPress={() => void review(true)} />
        </>}
        <Button label="只保存我的原话" disabled={!!busy || !note.trim()} onPress={() => void save(false)} />
        {busy && <Text style={s.hint}>{busy === 'ai' ? '糖糖正在整理…' : '正在保存…'}</Text>}
        {!!error && <Text accessibilityLiveRegion="polite" style={s.hint}>{error}</Text>}
        <HistorySamples api={api} />
        <Button label="离开日记" disabled={busy === 'save'} onPress={close} />
      </>}
    </ScrollView></SafeAreaView>
  </Modal>;
}

function DeleteDiary({ entry, disabled, onRemove }: {
  entry: DiaryEntry; disabled: boolean; onRemove: (includeCards: boolean) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [includeCards, setIncludeCards] = useState(false);
  const linked = !!entry.chat_cards && !!entry.has_linked_cards;
  if (!confirming) return <Pressable accessibilityRole="button" accessibilityLabel="删除这条日记"
    style={s.remove} disabled={disabled} onPress={() => { setIncludeCards(false); setConfirming(true); }}>
    <Text style={s.removeText}>删除这条日记</Text>
  </Pressable>;

  return <View style={s.confirm}>
    <Text style={s.label}>删除这条日记？</Text>
    <Text style={s.hint}>日记和回访入口会删除，待发的回访会取消。原聊天会保留，已归入的旧日记将恢复独立显示。</Text>
    {linked && <>
      <Pressable accessibilityRole="checkbox" accessibilityLabel="同时删除本次生成的卡片"
        accessibilityState={{ checked: includeCards, disabled }} disabled={disabled}
        onPress={() => setIncludeCards(value => !value)} style={s.checkboxRow}>
        <View style={[s.box, includeCards && s.checked]}>
          <Text style={s.tick}>{includeCards ? '✓' : ''}</Text>
        </View>
        <Text style={s.optionLabel}>同时删除本次生成的卡片</Text>
      </Pressable>
      <Text style={s.hint}>{includeCards
        ? '会删除本次关联的念头、感受及连线，撤回关联行为。授权医护仍可查看已撤回的行为。'
        : '保留独立的念头、感受和行为卡片。'}</Text>
    </>}
    <View style={s.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel="取消删除日记" disabled={disabled}
        onPress={() => setConfirming(false)} style={s.choice}>
        <Text style={s.linkText}>取消</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="确认删除日记" disabled={disabled}
        onPress={() => onRemove(linked && includeCards)} style={s.choice}>
        <Text style={s.removeText}>{linked && includeCards ? '删除日记和卡片' : '仅删除日记'}</Text>
      </Pressable>
    </View>
  </View>;
}

export function FearDiary({ api, resumeVisit, onOpenChat, revision = 0, onCardsRemoved, preference, discuss, openDiary, onDiaryOpened }: Props) {
  const [editing, setEditing] = useState<Mode | DiaryEntry | null>(null);
  const [visits, setVisits] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(Boolean(openDiary));
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(Boolean(openDiary));
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (openDiary) onDiaryOpened?.();
  }, [openDiary, onDiaryOpened]);

  function load() {
    setExpanded(true); setLoading(true); setError('');
    setReload(n => n + 1);
  }
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    void api.getFearDiary().then(data => {
      if (active) { setEntries(data); setError(''); }
    }).catch(reason => {
      if (active) { setEntries([]); setError(errorMessage(reason)); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, expanded, reload, revision]);

  async function remove(id: string, includeCards: boolean) {
    setPending(id); setError('');
    try {
      await api.deleteFearDiary(id, includeCards);
      setEntries(rows => rows.filter(entry => entry.id !== id));
      if (includeCards) onCardsRemoved?.();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setPending(null); }
  }
  return <View style={s.card}>
    <View style={s.invitation}>
      <View style={s.description}>
        <Text style={s.title}>担心日记</Text>
        <Text style={s.hint}>写下当时的念头，再看看后来发生了什么。</Text>
      </View>
      <DiaryLandscape />
    </View>
    {preference && <View style={{ gap: 4 }}>
      <View style={s.historyHeader}>
        <Text style={s.historyLabel}>聊天自动记日记</Text>
        <Switch accessibilityLabel="聊天自动记日记" value={preference.enabled}
          style={{ marginLeft: 'auto' }} disabled={preference.pending} onValueChange={preference.change} />
      </View>
      <Text style={s.hint}>回访回复留在原对话里。开启后，AI 会整理本机此账号的普通文字对话，按原话记录你提到的担心经历。不会自动计入行为统计或预约回访。关闭后由你确认保存。</Text>
      {!!preference.error && <Text accessibilityRole="alert" style={s.hint}>{preference.error}</Text>}
    </View>}
    <Pressable accessibilityRole="button" accessibilityLabel="回顾一次担心" disabled={!!pending}
      style={s.start} onPress={() => setEditing('guided')}>
      <Text style={s.startText}>回顾一次担心</Text>
      <DiaryIcon name="next" color={colors.white} />
    </Pressable>
    <View style={s.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel="写一条日记" disabled={!!pending}
        onPress={() => setEditing('plain')} style={s.choice}>
        <DiaryIcon name="edit" size={17} /><Text style={s.linkText}>写一条日记</Text>
      </Pressable>
      <View style={s.divider} />
      <Pressable accessibilityRole="button" accessibilityLabel={expanded ? '收起日记' : '查看已保存的日记'}
        disabled={!!pending} onPress={() => expanded ? setExpanded(false) : void load()} style={s.choice}>
        <DiaryIcon name="diary" size={17} /><Text style={s.linkText}>{expanded ? '收起日记' : '查看日记'}</Text>
      </Pressable>
    </View>
    {api.getDiaryVisits && <Button label="回访记录" onPress={() => setVisits('')} />}
    {visits !== null && api.getDiaryVisits && api.changeDiaryVisit &&
      <DiaryVisits api={api as VisitApi} entryId={visits || undefined} resume={resumeVisit}
        close={() => setVisits(null)} onChange={() => setReload(n => n + 1)} />}
    {expanded && <>
      {!!error && <><Text style={s.hint}>{error}</Text><Button label="重新读取日记" onPress={() => void load()} /></>}
      {loading ? <Text>正在读取…</Text> : entries.map((entry) => <View style={s.entry} key={entry.id}>
        <Text style={s.historyLabel}>{entry.reflection ? '我的回顾' : '我的日记'}　{formatEventTime(new Date(entry.created_at))}</Text>
        {entry.reflection ? <ReflectionSummary note={entry.note} reflection={entry.reflection} /> :
          entry.chat_cards ? <DiaryCardSummary cards={entry.chat_cards} /> :
          <Text selectable style={s.note}>{entry.note}</Text>}
        {entry.answer && <Text selectable>我的补充　{entry.answer}</Text>}
        {entry.summary && <Text selectable>我确认的回顾　{entry.summary}</Text>}
        {entry.chat_cards && !entry.reflection && <Button label="继续回顾这件事"
          disabled={pending !== null} onPress={() => setEditing(entry)} />}
        {discuss && <Button label="和糖糖聊聊" disabled={pending !== null}
          onPress={() => discuss(discussionText(entry))} />}
        {!!entry.visit_count && api.getDiaryVisits && <View style={s.history}>
          <Text style={s.historyLabel}>后来的回访 · {entry.visit_count} 次</Text>
          {!!entry.marked_replies?.length && <Text style={s.hint}>我在回访中标记的话</Text>}
          {entry.marked_replies?.map((text, index) =>
            <Text key={index} selectable style={s.note}>“{text}”</Text>)}
          <Button label={entry.visit_count === 1 ? '查看这次对话' : '查看历次回访'}
            onPress={() => setVisits(entry.id)} />
        </View>}
        <DiaryFollowUp api={api} id={entry.id} initial={entry.follow_up} />
        <DeleteDiary entry={entry} disabled={pending !== null}
          onRemove={includeCards => void remove(entry.id, includeCards)} />
      </View>)}
      {!loading && !error && !entries.length && <Text style={s.hint}>还没有保存日记。</Text>}
    </>}
    {editing && <DiaryEditor discuss={discuss} mode={typeof editing === 'string' ? editing : 'guided'}
      origin={typeof editing === 'string' ? undefined : editing} api={api} onClose={() => setEditing(null)}
      onOpenChat={() => { setEditing(null); onOpenChat(); }}
      onSaved={() => { setEditing(null); void load(); }} />}
  </View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.paper, borderRadius: radii.lg, padding: spacing.lg, paddingBottom: 12,
    gap: spacing.sm, borderColor: '#DAEBE5', borderWidth: 1 },
  invitation: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  description: { flex: 1, gap: 7 },
  start: { flexDirection: 'row', gap: 10, minHeight: 48, marginTop: 5, alignItems: 'center',
    justifyContent: 'center', backgroundColor: accent, borderRadius: radii.md },
  startText: { color: colors.white, fontSize: 16, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center' },
  divider: { width: 1, height: 16, backgroundColor: colors.line },
  choice: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', minHeight: 44, gap: 7 },
  linkText: { fontSize: 14, color: accent, fontWeight: '600' },
  note: { lineHeight: 23, color: colors.ink, fontSize: 16 },
  history: { paddingHorizontal: 15, paddingVertical: 10, borderRadius: radii.md, gap: 8, backgroundColor: colors.paper },
  historyHeader: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 40 },
  historyLabel: { fontSize: 15, lineHeight: 24, fontWeight: '600', color: accent },
  toggle: { marginLeft: 'auto', color: accent, fontSize: 23 },
  readings: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', backgroundColor: '#EFF8F4', borderRadius: 12, paddingVertical: 10 },
  point: { minWidth: 48, paddingVertical: 2, alignItems: 'center', gap: 4 },
  number: { fontWeight: '600', fontSize: 17, color: colors.ink },
  time: { fontSize: 12, color: colors.muted },
  query: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  queryButton: { paddingHorizontal: 18, backgroundColor: colors.primarySoft, minHeight: 44,
    alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  timeInput: { flexGrow: 1, minWidth: 158, paddingHorizontal: 10, minHeight: 44,
    borderColor: colors.line, borderWidth: 1, borderRadius: 12, color: colors.ink, fontSize: 15 },
  unit: { fontSize: 13, color: colors.muted, marginTop: 2 },
  confirm: { backgroundColor: '#FFF7F4', borderRadius: radii.md, padding: 14, gap: 8 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  box: { height: 22, width: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 6,
    borderColor: colors.muted, backgroundColor: colors.paper, borderWidth: 1 },
  checked: { backgroundColor: accent, borderColor: accent },
  tick: { color: colors.white, fontSize: 15, fontWeight: '700' },
  optionLabel: { flex: 1, fontSize: 15, color: colors.ink, fontWeight: '500' },
  remove: { alignSelf: 'flex-end', justifyContent: 'center', minHeight: 44 },
  removeText: { fontSize: 14, color: '#955449' },
  urgent: { padding: spacing.md, borderRadius: radii.md, backgroundColor: '#FCEDE5' },
  screen: { backgroundColor: colors.background, flex: 1 },
  editor: { gap: spacing.md, padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { fontSize: 21, fontWeight: '700', color: colors.ink },
  label: { fontWeight: '600', color: colors.ink }, hint: { color: '#546C66', fontSize: 14, lineHeight: 21 },
  field: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1, borderRadius: radii.md,
    color: colors.ink, minHeight: 55, padding: spacing.sm, textAlignVertical: 'top' },
  button: { minHeight: 44, paddingHorizontal: spacing.md, justifyContent: 'center', alignItems: 'center',
    backgroundColor: colors.primarySoft, borderRadius: radii.md },
  disabled: { opacity: 0.5 }, buttonText: { color: colors.ink, fontWeight: '600' },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line, paddingTop: spacing.sm, gap: spacing.xs },
});
