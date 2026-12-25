import '@expo/metro-runtime';
import { registerRootComponent } from 'expo';

import { App } from './src/App';
import { installBench } from './src/bench';

installBench();
registerRootComponent(App);
