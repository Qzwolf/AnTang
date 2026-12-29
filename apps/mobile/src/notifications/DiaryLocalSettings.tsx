import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { diaryNotifications } from '../../modules/diary-notifications';
import { colors } from '../ui/theme';
import { changeLocal, issueKey, localEnabled, testLocalNotification } from './diary-local';

export function DiaryLocalSettings({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let active = true;
    void Promise.all([localEnabled(userId), SecureStore.getItemAsync(issueKey(userId))])
      .then(([value, issue]) => {
        if (active) { setEnabled(value); setNotice(issue ?? ''); }
      }).catch(error => { if (active) setNotice(error instanceof Error ? error.message : '本机检查状态读取失败。'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [userId]);

  if (Platform.OS !== 'android') return null;

  async function run(value?: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (value === undefined) {
        setNotice('正在向系统发送测试消息…');
        setNotice(await testLocalNotification());
      } else {
        await changeLocal(userId, value);
        setEnabled(value);
        setNotice(value ? '已开启本机检查。可在下方测试系统通知。' : '已关闭本机检查。');
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '本机通知操作未完成，请检查系统通知设置。');
    } finally { setBusy(false); }
  }

  return <View style={s.box}>
    <View style={s.row}>
      <Text style={s.title}>本机检查日记回访</Text>
      <Switch accessibilityLabel="本机检查日记回访" value={enabled}
        disabled={busy} onValueChange={value => void run(value)} />
    </View>
    <Text style={s.hint}>无需 Google 服务或手环。开启后立即生效，仅检查这个账号已收到的日记回访。后台检查间隔至少 15 分钟，省电限制可能让提醒延迟或缺席。低血糖报警请使用监测设备。</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="测试本机通知" disabled={busy}
      style={s.button} onPress={() => void run()}>
      <Text style={s.link}>测试本机通知</Text>
    </Pressable>
    <Text style={s.hint}>点击后立即测试，停留在本页即可。不会预约回访或占用联系次数。</Text>
    {!!notice && <Text selectable accessibilityLiveRegion="polite" style={s.hint}>{notice}</Text>}
    <Pressable accessibilityRole="button" accessibilityLabel="打开系统通知设置" disabled={busy}
      style={s.button} onPress={() => void diaryNotifications().openSettings().catch(() =>
        setNotice('请到手机设置 → 通知 → 安糖心语，查看「日记回访」通知类别。'))}>
      <Text style={s.link}>打开系统通知设置</Text>
    </Pressable>
  </View>;
}
const s = StyleSheet.create({
  box: { backgroundColor: colors.paperMuted, padding: 14, gap: 8, borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.ink, fontSize: 16, fontWeight: '600', flex: 1 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  button: { backgroundColor: colors.paper, padding: 12, borderRadius: 12, alignItems: 'center' },
  link: { fontWeight: '600', color: colors.primaryPressed },
});
