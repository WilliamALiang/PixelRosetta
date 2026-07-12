import { createApp, h } from 'vue'; import { mounts } from './generated-mounts'; const selected = mounts[0]; createApp({ render:()=>h(selected.component) }).mount('#app');
