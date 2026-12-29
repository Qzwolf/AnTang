import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { appClient } from '../api/app-client';
import { secureTokenStore } from '../auth/token-store';
import { checkLocalDiary, DIARY_TASK } from './diary-local';

TaskManager.defineTask(DIARY_TASK, async () => {
  try {
    if (await secureTokenStore.load()) await checkLocalDiary(appClient);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});
