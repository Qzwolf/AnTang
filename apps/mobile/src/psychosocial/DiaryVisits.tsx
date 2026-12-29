import { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, type ApiClient } from '../api/client';
import type { DiaryEntry, DiaryVisit, VisitMessage } from '../api/fear-diary';
import { colors } from '../ui/theme';
import { DiaryCardSummary } from './ChatDiaryCard';
import { accent, ReflectionSummary } from './DiaryVisuals';

export type VisitApi = Pick<ApiClient, 'getDiaryVisits' | 'changeDiaryVisit' | 'getFearDiary'>;
type Props = {
  api: VisitApi; entryId?: string; close: () => void;
  resume?: (id: string) => void; onChange?: () => void;
};

function stamp(value: string) {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
    pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function Action({ label, press, primary = false, disabled = false }: {
  label: string; press: () => void; primary?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    style={[s.action, primary && s.solid, disabled && s.disabled]} onPress={press} disabled={disabled}>
    <Text style={[s.link, primary && s.white]}>{label}</Text>
  </Pressable>;
}

export function DiaryVisits({ api, entryId, close, resume, onChange }: Props) {
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [rows, setRows] = useState<DiaryVisit[]>([]);
  const [selected, setSelected] = useState('');
  const [original, setOriginal] = useState(false);
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  const scroller = useRef<ScrollView>(null);
  const current = rows.find(v => v.id === selected);
  const entry = entries.find(e => e.id === current?.entry_id);
  const heading = (v: DiaryVisit) => v.topic || entries.find(e => e.id === v.entry_id)?.note || '日记回访';
  const needle = query.trim().toLowerCase();
  function back() {
    if (pending) return;
    if (original) setOriginal(false);
    else if (selected) { setSelected(''); setTarget(''); }
    else close();
  }
  useEffect(() => {
    let active = true;
    void Promise.all([api.getDiaryVisits(entryId), api.getFearDiary()]).then(([visits, diary]) => {
      if (!active) return;
      setEntries(diary); setRows(visits);
      if (entryId && visits.length === 1) setSelected(visits[0].id);
    }).catch(reason => { if (active) setError(errorMessage(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, entryId, attempt]);

  async function change(v: DiaryVisit, m: VisitMessage, patch: { marked: boolean } | { grouped: boolean }) {
    if (lock.current) return;
    lock.current = true; setPending(true); setError('');
    try {
      await api.changeDiaryVisit(v.id, m.id, patch);
      setRows(old => old.map(row => row.id !== v.id ? row : {
        ...row, messages: row.messages.map(msg => msg.id === m.id ? { ...msg, ...patch } : msg),
      }));
      onChange?.();
    } catch (reason) { Alert.alert('未能保存，请重试', errorMessage(reason)); }
    finally { setPending(false); lock.current = false; }
  }
  function group(v: DiaryVisit, m: VisitMessage) {
    if (m.grouped) { void change(v, m, { grouped: false }); return; }
    Alert.alert('把这条旧日记归入本次回访？', '“' + m.fragment +
      '”\n\n确认后只在本次回访中显示。原文保留，可在这里撤销。', [
      { text: '保持独立', style: 'cancel' },
      { text: '确认归入', onPress: () => void change(v, m, { grouped: true }) },
    ]);
  }
  const results = rows.filter(v => !needle || stamp(v.sent_at).includes(needle) ||
    heading(v).toLowerCase().includes(needle) ||
    v.messages.some(m => m.content.toLowerCase().includes(needle)));
  function open(v: DiaryVisit, found?: VisitMessage) {
    setSelected(v.id); setTarget(found?.id ?? '');
  }
  const focus = current?.messages.findIndex(m => m.id === target) ?? -1;
  const first = current && focus > 0 && current.messages[focus].role === 'user' ? focus - 1 : focus;
  return <Modal visible onRequestClose={back} presentationStyle="pageSheet" animationType="slide">
    <SafeAreaView style={s.screen}>
      <View style={s.header}>
        <Action label={selected ? '返回' : '关闭'} press={back} disabled={pending} />
        <Text style={s.title}>{original ? '原日记' : current ? '回访对话' : '回访记录'}</Text>
        {selected ? <Action label="关闭" press={close} disabled={pending} /> : <View style={{ width: 58 }} />}
      </View>
      <ScrollView ref={scroller} key={original ? 'origin' : selected || 'list'}
        keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        {loading ? <Text>正在读取回访…</Text> : error ? <>
          <Text accessibilityRole="alert" style={s.hint}>{error}</Text>
          <Action label="重新读取" press={() => { setError(''); setLoading(true); setAttempt(n => n + 1); }} />
        </> : original && entry ? <View style={s.card}>
          <Text style={s.link}>{stamp(entry.created_at)} · 担心日记</Text>
          {entry.reflection ? <ReflectionSummary note={entry.note} reflection={entry.reflection} /> :
            entry.chat_cards ? <DiaryCardSummary cards={entry.chat_cards} /> :
              <Text selectable style={s.body}>{entry.note}</Text>}
          {entry.answer && <Text selectable style={s.body}>我的补充　{entry.answer}</Text>}
          {entry.summary && <Text selectable style={s.body}>我确认的回顾　{entry.summary}</Text>}
        </View> : current ? <>
          <View style={s.card}>
            <Text style={s.title} numberOfLines={3}>{heading(current)}</Text>
            <Text style={s.hint}>{stamp(current.sent_at)} · 我回复了 {current.messages.filter(m => m.role === 'user').length} 次</Text>
            {!current.dedicated && <Text style={s.hint}>旧版共用关怀对话。这里按前后两次关怀的开场划分，可能包含其他话题。只有经你核对的旧日记才会归入。</Text>}
            {entry && <Action label="查看原日记" press={() => setOriginal(true)} />}
          </View>
          {current.messages.map((m, i) => {
            const mine = m.role === 'user';
            return <View key={m.id} style={[s.turn, m.id === target && s.match]}
              onLayout={i === first ? e => {
                const y = e.nativeEvent.layout.y;
                requestAnimationFrame(() => scroller.current?.scrollTo({ y, animated: false }));
              } : undefined}>
              <Text style={[s.hint, mine && s.right]}>{mine ? '我' : '糖糖'}　{stamp(m.created_at)}</Text>
              <Text selectable style={[s.body, mine && s.mine]}>{m.content}</Text>
              {mine && <View style={s.options}>
                <Action disabled={pending} label={m.marked ? '取消标记' : '标记这句话'}
                  press={() => void change(current, m, { marked: !m.marked })} />
                {m.fragment !== null && <Action disabled={pending} label={m.grouped ? '撤销归入' : '核对旧日记'}
                  press={() => group(current, m)} />}
              </View>}
            </View>;
          })}
          <Action label="回到开头" press={() => { setTarget(''); scroller.current?.scrollTo({ y: 0 }); }} />
        </> : <>
          <TextInput accessibilityLabel="搜索回访" placeholder="搜话题、日期或对话里的话" style={s.search}
            placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} maxLength={120} />
          {!results.length && <Text style={s.hint}>{needle ? '没有匹配的回访，试试更短的一句话。' :
            '还没有已发送的回访。你可以在担心日记里自愿预约。'}</Text>}
          {results.map(v => {
            const hit = needle ? v.messages.find(m => m.content.toLowerCase().includes(needle)) : undefined;
            const replies = v.messages.filter(m => m.role === 'user');
            return <View style={s.card} key={v.id}>
              <Text style={s.link}>{stamp(v.sent_at)} · {replies.length ? '我回复了 ' + replies.length + ' 次' : '尚未回复'}</Text>
              <Text style={s.title} numberOfLines={2}>{heading(v)}</Text>
              <Text numberOfLines={3} style={s.body}>{(hit ?? replies[0] ?? v.messages[0])?.content}</Text>
              <Action primary label={hit ? '定位到这轮对话' : '查看完整对话'} press={() => open(v, hit)} />
            </View>;
          })}
        </>}
      </ScrollView>
      {current && !original && current.dedicated && resume &&
        <View style={s.footer}><Action primary label="继续这次回访" disabled={pending}
          press={() => { close(); resume(current.conversation_id); }} /></View>}
    </SafeAreaView>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 12, backgroundColor: colors.paper },
  content: { padding: 16, gap: 15, paddingBottom: 38 },
  footer: { padding: 12, backgroundColor: colors.paper },
  card: { padding: 16, borderRadius: 18, backgroundColor: colors.paper, gap: 10 },
  title: { color: colors.ink, fontWeight: '700', fontSize: 18 },
  body: { fontSize: 16, lineHeight: 26, color: colors.ink },
  right: { textAlign: 'right' },
  turn: { padding: 7, gap: 6, borderRadius: 14 },
  match: { backgroundColor: '#FFF0CD' },
  mine: { alignSelf: 'flex-end', maxWidth: '92%', backgroundColor: accent, color: colors.white,
    borderRadius: 15, borderBottomRightRadius: 4, padding: 12 },
  options: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' },
  hint: { color: '#536e65', fontSize: 13, lineHeight: 21 },
  link: { color: accent, fontSize: 15, fontWeight: '600' },
  action: { minHeight: 44, borderRadius: 13, paddingHorizontal: 13, justifyContent: 'center',
    alignItems: 'center', backgroundColor: colors.primarySoft },
  solid: { backgroundColor: accent },
  white: { color: colors.white },
  disabled: { opacity: 0.5 },
  search: { color: colors.ink, paddingHorizontal: 14, backgroundColor: colors.paper, borderRadius: 14,
    minHeight: 48, fontSize: 16, borderWidth: 1, borderColor: colors.line },
});
