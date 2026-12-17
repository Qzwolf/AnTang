import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { errorMessage, type ApiClient } from '../api/client';
import type { DiaryFollowUp as Appointment } from '../api/fear-diary';
import { colors } from '../ui/theme';
import { accent } from './DiaryVisuals';

type Props = {
  api: Pick<ApiClient, 'bookDiaryFollowUp' | 'cancelDiaryFollowUp'>;
  id: string;
  initial?: Appointment | null;
  onClose?: () => void;
};

const pad = (value: number) => String(value).padStart(2, '0');
function localDate(value: Date) {
  return [value.getFullYear(), pad(value.getMonth() + 1), pad(value.getDate())].join('-')
    + ' ' + pad(value.getHours()) + ':' + pad(value.getMinutes());
}
export function parseLocalAppointment(input: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(input.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const when = new Date(year, month - 1, day, hour, minute);
  return localDate(when) === input.trim() && when.getTime() > Date.now() ? when : null;
}

export function DiaryFollowUp({ api, id, initial, onClose }: Props) {
  const [appointment, setAppointment] = useState(initial);
  const [open, setOpen] = useState(!!onClose);
  const [time, setTime] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const active = appointment && ['scheduled', 'running'].includes(appointment.status);
  function choose(days: number) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    date.setHours(19, 0, 0, 0);
    setError(''); setTime(localDate(date));
  }
  async function update(cancel: boolean) {
    if (lock.current) return;
    const due = parseLocalAppointment(time);
    if (!cancel && !due) { setError('请填写有效的未来时间，格式为 YYYY-MM-DD HH:mm。'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      if (cancel) {
        await api.cancelDiaryFollowUp(id);
        setAppointment(null); setOpen(false); setTime('');
      } else if (due) {
        setAppointment(await api.bookDiaryFollowUp(id, due));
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
      <Text style={s.label}>已约一次回访 · {localDate(new Date(appointment.due_at))}</Text>
      <Text style={s.hint}>请在「关怀消息」里查看。免打扰或频率上限可能让回访推迟或取消。</Text>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="取消这次回访" disabled={busy}
          style={[s.button, busy && s.dim]} onPress={() => void update(true)}>
          <Text style={s.link}>取消这次回访</Text>
        </Pressable>
        {onClose && button('完成', onClose, true)}</View>
    </> : appointment ? <>
      <Text style={s.hint}>{appointment.status === 'completed' ? '已发送回访消息' :
        appointment.status === 'cancelled' ? '这次回访已取消' : '这次回访已结束，未发送消息'}</Text>
      {onClose && button('完成', onClose)}
    </> : open ? <>
      <Text style={s.label}>之后还想聊聊这件事吗？</Text>
      <Text style={s.hint}>只约一次，默认不回访。可改成本地时间，受免打扰和频率上限约束。</Text>
      <View style={s.row}>{button('明天 19:00', () => choose(1))}{button('三天后 19:00', () => choose(3))}</View>
      <TextInput accessibilityLabel="自选回访时间" editable={!busy} value={time}
        placeholder="YYYY-MM-DD HH:mm" placeholderTextColor={colors.muted}
        onChangeText={(value) => { setError(''); setTime(value); }} style={s.input} />
      <View style={s.row}>
        {button('暂时不用', () => { setOpen(false); setError(''); setTime(''); onClose?.(); })}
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
