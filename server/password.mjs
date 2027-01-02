// npm run password: sets the password for opening the viewer from other computers; `-- off` takes it away. The running server uses it at once.
import { setPassword, hasPassword } from './auth.mjs';
if (process.argv[2] === 'off') {
  await setPassword(null);
  console.log('No password any more: the viewer only answers on this computer.');
  process.exit();
}
if (!process.stdin.isTTY) {
  console.error('Run this in a terminal window of your own, so the password can be typed unseen.');
  process.exit(1);
}
const ask = t =>
  new Promise(done => {
    process.stdout.write(t);
    let s = '';
    const i = process.stdin;
    i.setRawMode(true);
    i.setEncoding('utf8');
    i.resume();
    const on = d => {
      for (const c of d) {
        if (c === '\r' || c === '\n') {
          i.off('data', on);
          i.setRawMode(false);
          i.pause();
          process.stdout.write('\n');
          return done(s);
        }
        if (c === '\u0003') {
          i.setRawMode(false);
          process.stdout.write('\n');
          process.exit(1);
        }
        if (c === '\u007f' || c === '\b') s = s.slice(0, -1);
        else if (c >= ' ') s += c;
      }
    };
    i.on('data', on);
  });
const a = await ask(
  `${hasPassword() ? 'New password' : 'Password'} (12 characters or more, it does not show): `,
);
if (a.length < 12) {
  console.error('Too short. Nothing changed.');
  process.exit(1);
}
if ((await ask('Once more: ')) !== a) {
  console.error('Those two differ. Nothing changed.');
  process.exit(1);
}
await setPassword(a);
console.log(
  'Set. The viewer can now be opened through a tunnel such as `ngrok http 5180`, with this password. Whoever was signed in has to sign in again.',
);
