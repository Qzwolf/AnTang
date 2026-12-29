import { requireOptionalNativeModule } from 'expo';

type Status = 'ready' | 'app_blocked' | 'channel_blocked' | 'channel_missing' | 'present' | 'unconfirmed';

type NativeDiaryNotifications = {
  status(): Promise<Status>;
  post(test: boolean): Promise<Status>;
  openSettings(): Promise<void>;
};

export function diaryNotifications(): NativeDiaryNotifications {
  const module = requireOptionalNativeModule<NativeDiaryNotifications>('DiaryNotifications');
  if (!module) throw new Error('当前安装包缺少本机通知组件，请检查应用版本。');
  return module;
}
