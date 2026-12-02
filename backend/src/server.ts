import { createApp } from './app.js';
import { env } from './config/env.js';

const app = createApp();

app.listen(env.port, () => {
  console.log(
    `[Heal Bharat WorkDesk API] Listening on port ${env.port} (${env.nodeEnv})`
  );
});
