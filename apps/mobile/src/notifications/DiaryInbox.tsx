import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import type { ApiClient } from '../api/client';
import type { DiaryInvitation } from '../api/types';
import { colors } from '../ui/theme';
import { seenKey } from './diary-local';

type Props = {
  api: ApiClient;
  userId: string;
  disabled: boolean;
  visible: boolean;
  messageIds: Set<string>;
  open: (id: string) => void;
};

export function DiaryInbox({ api, userId, disabled, visible, messageIds, open }: Props) {
  const [pointer, setPointer] = useState<DiaryInvitation | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = seenKey(userId);
  useEffect(() => {
    if (!visible) return;
    let busy = false;
    let active = AppState.currentState === 'active';
    const abort = new AbortController();
    async function refresh() {
      if (busy || !active) return;
      busy = true;
      try {
        const latest = await api.latestDiaryInvitation(abort.signal);
        const seen = latest && await SecureStore.getItemAsync(key);
        if (!abort.signal.aborted) {
          setPointer(latest?.messageId === seen ? null : latest);
          setFailed(false);
        }
      } catch {
        if (!abort.signal.aborted) { setFailed(true); setPointer(null); }
      } finally { busy = false; }
    }
    const timer = setInterval(() => void refresh(), 60_000);
    const subscription = AppState.addEventListener('change', state => {
      active = state === 'active';
      if (active) void refresh();
    });
    void refresh();
    return () => { abort.abort(); subscription.remove(); clearInterval(timer); };
  }, [api, key, visible, retry]);

  const loaded = pointer !== null && messageIds.has(pointer.messageId);
  useEffect(() => {
    if (!visible || !pointer || !loaded || disabled) return;
    void SecureStore.setItemAsync(key, pointer.messageId).catch(() => setFailed(true));
  }, [key, loaded, pointer, visible, disabled]);

  if (!visible) return null;
  if (failed) return <Pressable accessibilityRole="button" style={s.box} onPress={() => setRetry(n => n + 1)}>
    <Text style={s.hint}>回访状态未更新，点此重试</Text>
  </Pressable>;
  if (!pointer || loaded) return null;
  return <View style={s.box}>
    <Pressable accessibilityRole="button" accessibilityLabel="查看回访消息" disabled={disabled}
      style={s.open} onPress={() => open(pointer.conversationId)}>
      <Text style={s.link}>糖糖有一条新消息　查看 ›</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="忽略本次提示" hitSlop={8} onPress={() => {
      void SecureStore.setItemAsync(key, pointer.messageId).then(() => setPointer(null)).catch(() => setFailed(true));
    }}><Text style={s.hint}>稍后看</Text></Pressable>
  </View>;
}
const s = StyleSheet.create({
  box: { paddingHorizontal: 18, minHeight: 48, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', backgroundColor: colors.paperMuted },
  open: { flex: 1, paddingVertical: 12 },
  link: { color: colors.primaryPressed, fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 14, color: colors.muted },
});
