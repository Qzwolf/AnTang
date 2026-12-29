import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { errorMessage, type ApiClient } from '../api/client';
import type { DiaryFollowUp as Appointment } from '../api/fear-diary';
import { colors } from '../ui/theme';
import { appointmentInput, readableAppointment } from './appointment-time';
import { accent } from './DiaryVisuals';

type Props = {
  api: Pick<ApiClient, 'bookDiaryFollowUp' | 'cancelDiaryFollowUp'>;
  id: string;
  initial?: Appointment | null;
  onClose?: () => void;
};

export { parseLocalAppointment } from './appointment-time';

export function DiaryFollowUp({ api, id, initial, onClose }: Props) {
  const [appointment, setAppointment] = useState(initial);
  const [open, setOpen] = useState(!!onClose);
  const [time, setTime] = useState('');
  const [reference, setReference] = useState(() => new Date());
  const preview = appointmentInput(time, reference);
  function editTime(input: string) {
    setTime(input); setReference(new Date()); setError('');
  }
  const [topic, setTopic] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const active = appointment && ['scheduled', 'running'].includes(appointment.status);
  function choose(days: number) {
    editTime(days === 1 ? '明天晚上7点' : '三天后晚上7点');
  }
  async function update(cancel: boolean) {
    if (lock.current) return;
    const due = preview.when;
    if (!cancel && !due) { setError(preview.hint); return; }
    if (!cancel && due && due <= new Date()) {
      setError('预览时间已过，请重新选择。'); return;
    }
    lock.current = true; setBusy(true); setError('');
    try {
      if (cancel) {
        await api.cancelDiaryFollowUp(id);
        setAppointment(null); setOpen(false); setTime(''); setTopic('');
      } else if (due) {
        const args = [id, due, topic.trim() || undefined] as const;
        setAppointment(appointment?.visit_id
          ? await api.bookDiaryFollowUp(...args, appointment.visit_id)
          : await api.bookDiaryFollowUp(...args));
        setTopic('');
        setOpen(false);
      }
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); lock.current = false; }
  }
  function button(label: string, press: () => void, solid = false) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy}
      style={[s.button, solid && s.solid, busy && s.dim]} onPress={press}>
      <Text style={[s.link, solid && s.white]}>{label}</Text>
    </Pressable>;
  }
  return <View style={s.body}>
    {active && appointment ? <>
      <Text style={s.label}>已约一次回访 · {readableAppointment(new Date(appointment.due_at))}</Text>
      <Text style={s.hint}>{appointment.topic ? '回访话题　' + appointment.topic : '只发一句邀请，不提日记内容。'}</Text>
      <Text style={s.hint}>可在「心理 → 回访记录」里查看。免打扰或频率上限可能让回访推迟或取消。</Text>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="取消这次回访" disabled={busy}
          style={[s.button, busy && s.dim]} onPress={() => void update(true)}>
          <Text style={s.link}>取消这次回访</Text>
        </Pressable>
        {onClose && button('完成', onClose, true)}</View>
    </> : appointment && !open ? <>
      <Text style={s.hint}>{appointment.status === 'completed' ? '已发送回访消息' :
        appointment.status === 'cancelled' ? '这次回访已取消' : '这次回访已结束，未发送消息'}</Text>
      {button(appointment.status === 'completed' ? '再约一次回访' : '重新预约', () => setOpen(true))}
      {onClose && button('完成', onClose)}
    </> : open ? <>
      <Text style={s.label}>之后还想聊聊这件事吗？</Text>
      <Text style={s.hint}>按手机当地时间预约一次。免打扰和联系次数上限仍然生效。</Text>
      <View style={s.row}>{button('明天 19:00', () => choose(1))}{button('三天后 19:00', () => choose(3))}</View>
      <TextInput accessibilityLabel="自选回访时间" editable={!busy} value={time}
        placeholder="例如，明天下午5点" placeholderTextColor={colors.muted}
        maxLength={48} onChangeText={editTime} style={s.input} />
      {preview.when ? <Text style={s.preview} accessibilityLiveRegion="polite">
        预约时间　{readableAppointment(preview.when)}
      </Text> : !error && <Text style={s.hint}>{preview.hint}</Text>}
      <Text style={s.label}>回访时想聊什么？（选填）</Text>
      <TextInput accessibilityLabel="回访话题（选填）" maxLength={80} value={topic}
        placeholder="例如，和朋友打羽毛球时的担心" editable={!busy}
        placeholderTextColor={colors.muted} onChangeText={setTopic} style={s.input} />
      <Text style={s.hint}>留空只发邀请。填写后，糖糖会用这句话生成本次回访，不读取日记正文。话题可能出现在对话里，锁屏不显示。</Text>
      <View style={s.row}>
        {button('暂时不用', () => { setOpen(false); setError(''); setTime(''); setTopic(''); onClose?.(); })}
        <Pressable accessibilityRole="button" accessibilityLabel="确认预约" disabled={busy}
          style={[s.button, s.solid, busy && s.dim]} onPress={() => void update(false)}>
          <Text style={[s.link, s.white]}>{busy ? '正在预约…' : '确认预约'}</Text>
        </Pressable>
      </View>
    </> : <View style={s.row}>{button('约一次回访', () => setOpen(true))}{onClose && button('完成', onClose)}</View>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </View>;
}

const s = StyleSheet.create({
  body: { gap: 8, marginTop: 6 },
  preview: { fontSize: 15, lineHeight: 23, color: accent, fontWeight: '600', paddingVertical: 4 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '600', color: colors.ink },
  hint: { fontSize: 13, lineHeight: 20, color: colors.muted },
  button: { minHeight: 44, borderRadius: 13, justifyContent: 'center', paddingHorizontal: 13, backgroundColor: colors.paperMuted },
  solid: { backgroundColor: accent }, link: { color: accent, fontWeight: '600', fontSize: 14 },
  white: { color: colors.white }, dim: { opacity: .55 },
  input: { borderColor: '#CBDDD8', borderWidth: 1, minHeight: 46, color: colors.ink, fontSize: 16,
    borderRadius: 12, backgroundColor: colors.paper, paddingHorizontal: 12 },
  error: { color: '#994334', fontSize: 14, lineHeight: 20 },
});
