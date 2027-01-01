import 'dotenv/config';
import app from './app.js';

const port = Number.parseInt(process.env.PORT ?? '5000', 10) || 5000;
const host = process.env.HOST?.trim();

if (host) {
  app.listen(port, host, () => {
    console.log(`VisualFlow backend listening on http://${host}:${port}`);
  });
} else {
  app.listen(port, () => {
    console.log(`VisualFlow backend listening on http://localhost:${port}`);
  });
}
