// The publik version on this computer, against the stand-in in mock-publik.mjs. The secrets here are made up and only work with it.
import { spawn } from 'node:child_process';

const mock = `http://localhost:${process.env.MOCK_PORT ?? 4600}`;
Object.assign(process.env, {
  VITE_PUBLIK: '1',
  VITE_PUBLIK_ORIGIN: mock,
  PUBLIK_ORIGIN: mock,
  PUBLIK_APP_TOKEN: 'pat_stand-in',
  PUBLIK_INSTALL_SECRET: 'only-for-the-stand-in-on-this-computer',
});
const children = [
  spawn(process.execPath, ['scripts/mock-publik.mjs'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5174', '--strictPort'], { stdio: 'inherit' }),
];
const stop = () => children.forEach(c => c.kill());
children.forEach(c => c.on('exit', code => { stop(); process.exitCode = code ?? 0; }));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
