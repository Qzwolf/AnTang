import { registerRootComponent } from 'expo';

import './src/health-connect/background-health-sync';
import './src/notifications/diary-background';
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
