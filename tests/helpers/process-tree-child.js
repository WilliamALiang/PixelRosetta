import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
writeFileSync(process.argv[2], JSON.stringify({ parentPid: process.pid, grandchildPid: grandchild.pid }));
if (process.argv[3] === 'overflow') process.stdout.write('x'.repeat(4096));
setInterval(() => {}, 1000);
