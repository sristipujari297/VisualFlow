import 'dotenv/config';
import app from './app.js';

const port = Number.parseInt(process.env.PORT ?? '5000', 10) || 5000;

app.listen(port, () => {
  console.log(`VisualFlow backend listening on http://localhost:${port}`);
});
