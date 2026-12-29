import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

export function useDiaryPreference(userId: string) {
  const key = 'antang.autoDiary.' + userId;
  const [enabled, setEnabled] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    // PatientShell is keyed by user ID, so a new account starts disabled.
    void SecureStore.getItemAsync(key).then(value => {
      if (active) setEnabled(value === 'on');
    }).catch(() => {
      if (active) setError('没能读取设置，暂按手动确认处理。');
    }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [key]);

  async function change(value: boolean) {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await SecureStore.setItemAsync(key, value ? 'on' : 'off');
      setEnabled(value);
    } catch {
      setError('保存设置失败，请重试。当前开关保持原样。');
    } finally {
      setPending(false);
    }
  }
  return { enabled, pending, error, change };
}
export type DiaryPreference = ReturnType<typeof useDiaryPreference>;
