const express = require('express');
const path = require('path');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
  etag: true
}));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'Signalstone Family Archive', timestamp: new Date().toISOString() });
});

app.get('/api/config', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    appName: process.env.APP_NAME || 'The Family Archive'
  });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module && process.env.VERCEL !== '1') {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`Family Archive running at http://localhost:${port}`));
}

module.exports = app;
