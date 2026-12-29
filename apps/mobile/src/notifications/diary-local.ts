import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';

import { diaryNotifications } from '../../modules/diary-notifications';
import type { ApiClient } from '../api/client';

export const DIARY_TASK = 'antang.diary.check-in';
const localKey = 'antang.diary.local.account';
export const seenKey = (id: string) => 'antang.diary.seen.' + id;
export const issueKey = (id: string) => 'antang.diary.issue.' + id;

async function checkChannel() {
  const status = await diaryNotifications().status();
  if (status === 'app_blocked') throw new Error('应用通知已关闭，请在系统中允许安糖心语发送通知。');
  if (status === 'channel_blocked') throw new Error('「日记回访」通知类别已关闭，请点下方按钮进入系统设置开启。');
  if (status !== 'ready') throw new Error('未找到「日记回访」通知类别，请检查系统通知设置。');
}

async function requestLocalPermission() {
  const current = await Notifications.getPermissionsAsync();
  const permission = current.status === 'undetermined' ? await Notifications.requestPermissionsAsync() : current;
  if (permission.status !== 'granted') throw new Error('请先在手机设置里允许安糖心语发送通知。');
  await checkChannel();
}

export async function localEnabled(id: string) {
  return (await SecureStore.getItemAsync(localKey)) === id && await TaskManager.isTaskRegisteredAsync(DIARY_TASK);
}

export async function changeLocal(id: string, enabled: boolean) {
  if (enabled) {
    await requestLocalPermission();
    await BackgroundTask.registerTaskAsync(DIARY_TASK, { minimumInterval: 15 });
    await SecureStore.setItemAsync(localKey, id);
  } else if ((await SecureStore.getItemAsync(localKey)) === id) {
    await SecureStore.deleteItemAsync(localKey);
    await BackgroundTask.unregisterTaskAsync(DIARY_TASK);
  }
  await SecureStore.deleteItemAsync(issueKey(id));
}

export async function testLocalNotification() {
  await requestLocalPermission();
  const result = await diaryNotifications().post(true);
  if (result === 'app_blocked') throw new Error('系统阻止了这条通知，请检查应用通知权限。');
  if (result === 'channel_blocked') throw new Error('请先开启「日记回访」通知类别。');
  if (result !== 'present') return '未在系统通知列表中确认这条测试消息。请检查通知设置后再试。';
  return '已在系统通知列表中确认这条测试消息。请下拉查看，横幅和声音由手机设置决定。';
}

type ReminderApi = Pick<ApiClient, 'me' | 'getSessionSignal' | 'latestDiaryInvitation' | 'claimDiaryReminder'>;

export async function checkLocalDiary(api: ReminderApi) {
  if (Platform.OS !== 'android' || AppState.currentState === 'active') return;
  const account = await SecureStore.getItemAsync(localKey);
  if (!account) return;
  const signal = api.getSessionSignal();
  try {
    const user = await api.me(signal);
    if (user.id !== account || user.role !== 'patient') return;
    if ((await Notifications.getPermissionsAsync()).status !== 'granted') {
      throw new Error('通知权限未开启');
    }
    const invitation = await api.latestDiaryInvitation(signal);
    await SecureStore.deleteItemAsync(issueKey(account));
    if (!invitation || signal.aborted) return;
    if ((await SecureStore.getItemAsync(seenKey(account))) === invitation.messageId) return;
    if ((await SecureStore.getItemAsync(localKey)) !== account) return;
    await checkChannel();
    if (!(await api.claimDiaryReminder(invitation.messageId, signal))) return;
    if ((await SecureStore.getItemAsync(localKey)) !== account || signal.aborted ||
        (AppState.currentState as string) === 'active') return;
    const status = await diaryNotifications().post(false);
    if (status !== 'present') {
      await SecureStore.setItemAsync(issueKey(account), '回访已到，系统未确认通知。可在对话侧边栏查看「回访历史」。');
    }
  } catch (error) {
    if (!signal.aborted) await SecureStore.setItemAsync(issueKey(account), '最近一次后台检查未成功，请检查网络和通知权限。');
    throw error;
  }
}
