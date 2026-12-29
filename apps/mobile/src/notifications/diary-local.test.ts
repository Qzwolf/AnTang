import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

import { changeLocal, checkLocalDiary, DIARY_TASK, seenKey, testLocalNotification } from './diary-local';

jest.mock('expo-task-manager', () => ({ isTaskRegisteredAsync: jest.fn() }));
jest.mock('expo-background-task', () => ({ registerTaskAsync: jest.fn(), unregisterTaskAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 }, SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
  setNotificationChannelAsync: jest.fn(), getPermissionsAsync: jest.fn(), scheduleNotificationAsync: jest.fn(),
}));
const mockStatus = jest.fn();
const mockPost = jest.fn();
jest.mock('../../modules/diary-notifications', () => ({
  diaryNotifications: () => ({ status: mockStatus, post: mockPost }),
}));
const storage = new Map<string, string>();
const original = Platform.OS;
const initialState = AppState.currentState;
const abort = new AbortController();
const api = {
  getSessionSignal: () => abort.signal,
  me: jest.fn(), latestDiaryInvitation: jest.fn(), claimDiaryReminder: jest.fn(),
};
const invitation = { messageId: 'm1', conversationId: 'c', sentAt: '2026-12-18T10:00:00Z' };

beforeEach(() => {
  Platform.OS = 'android';
  AppState.currentState = 'background';
  jest.clearAllMocks();
  storage.clear();
  mockStatus.mockResolvedValue('ready');
  mockPost.mockResolvedValue('present');
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async key => storage.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { storage.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async key => { storage.delete(key); });
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ status: 'granted' } as Notifications.NotificationPermissionsStatus);
  api.me.mockResolvedValue({ id: 'one', role: 'patient' });
  api.latestDiaryInvitation.mockResolvedValue(invitation);
  api.claimDiaryReminder.mockResolvedValue(true);
});
afterEach(() => { Platform.OS = original; AppState.currentState = initialState; });

test('手动测试无需令牌、网络或关怀任务', async () => {
  AppState.currentState = 'active';
  expect(await testLocalNotification()).toContain('已在系统通知列表中确认');
  expect(mockPost).toHaveBeenCalledWith(true);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  expect(api.me).not.toHaveBeenCalled();
  expect(BackgroundTask.registerTaskAsync).not.toHaveBeenCalled();
});

test('未开启、账号切换、前台、没有已发邀请和已经看过都不发本地通知', async () => {
  await checkLocalDiary(api);
  expect(api.me).not.toHaveBeenCalled();
  await changeLocal('two', true);
  await checkLocalDiary(api);
  expect(api.latestDiaryInvitation).not.toHaveBeenCalled();
  await changeLocal('one', true);
  AppState.currentState = 'active';
  await checkLocalDiary(api);
  expect(api.latestDiaryInvitation).not.toHaveBeenCalled();
  AppState.currentState = 'background';
  api.latestDiaryInvitation.mockResolvedValueOnce(null);
  await checkLocalDiary(api);
  storage.set(seenKey('one'), invitation.messageId);
  await checkLocalDiary(api);
  expect(api.claimDiaryReminder).not.toHaveBeenCalled();
  expect(mockPost).not.toHaveBeenCalled();
});

test('先向服务器领取一次提醒，频率限制生效，通知无日记正文或账号', async () => {
  await changeLocal('one', true);
  expect(BackgroundTask.registerTaskAsync).toHaveBeenCalledWith(DIARY_TASK, { minimumInterval: 15 });
  api.claimDiaryReminder.mockResolvedValueOnce(false);
  await checkLocalDiary(api);
  expect(mockPost).not.toHaveBeenCalled();
  await checkLocalDiary(api);
  expect(api.claimDiaryReminder).toHaveBeenCalledWith('m1', abort.signal);
  expect(mockPost).toHaveBeenCalledWith(false);
  await changeLocal('one', false);
  await checkLocalDiary(api);
  expect(mockPost).toHaveBeenCalledTimes(1);
});

test('领取期间关掉开关不会弹窗', async () => {
  await changeLocal('one', true);
  api.claimDiaryReminder.mockImplementationOnce(async () => {
    await changeLocal('one', false);
    return true;
  });
  await checkLocalDiary(api);
  expect(mockPost).not.toHaveBeenCalled();
});

test('系统未确认显示时如实告知，不把请求成功当作收到', async () => {
  mockPost.mockResolvedValueOnce('unconfirmed');
  expect(await testLocalNotification()).toContain('未在系统通知列表中确认');
});

test('通知类别被单独关闭时不消费真实回访配额', async () => {
  await changeLocal('one', true);
  mockStatus.mockResolvedValue('channel_blocked');
  await expect(testLocalNotification()).rejects.toThrow('通知类别已关闭');
  await expect(checkLocalDiary(api)).rejects.toThrow('通知类别已关闭');
  expect(api.claimDiaryReminder).not.toHaveBeenCalled();
  expect(mockPost).not.toHaveBeenCalled();
});
