import { createApp } from 'vue';
import { Dark, Dialog, Quasar } from 'quasar';
import '@quasar/extras/material-icons/material-icons.css';
import 'quasar/dist/quasar.css';
import '@sj-tech-sweden/ui/fonts.css';
import '@sj-tech-sweden/ui/tokens.css';
import '@sj-tech-sweden/ui/quasar.css';
import '@sj-tech-sweden/ui/base.css';
import '@sj-tech-sweden/ui/components.css';
import brand from '@sj-tech-sweden/ui/brand.json';
import './css/console.css';
import App from './App.vue';
import { listenToFingers } from './touch.js';

listenToFingers();

// Dark unless the operator chose something else: a console usually stands in a dark room.
createApp(App)
  .use(Quasar, { plugins: { Dark, Dialog }, config: { brand, dark: true } })
  .mount('#app');
