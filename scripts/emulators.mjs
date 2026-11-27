import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const candidates = [
  '/opt/homebrew/opt/openjdk@21',
  '/usr/local/opt/openjdk@21',
  '/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home',
  process.env.JAVA_HOME,
].filter((value) => Boolean(value));

const javaHome = candidates.find((candidate) => {
  const java = path.join(candidate, 'bin/java');
  if (!existsSync(java)) return false;
  try {
    const result = spawnSync(java, ['-version'], { encoding: 'utf8' });
    const match = `${result.stderr}${result.stdout}`.match(/version "(\d+)/);
    return match ? Number(match[1]) >= 21 : false;
  } catch {
    return false;
  }
});

if (!javaHome) {
  console.error('Java 21+ is required for the Firebase emulators. Set JAVA_HOME to a JDK 21 installation.');
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME: javaHome,
  PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`,
};

const child = spawn(
  'pnpm',
  ['exec', 'firebase', 'emulators:start', '--project', 'demo-anydrive', '--only', 'auth,firestore'],
  { stdio: 'inherit', env },
);

const forward = (signal) => {
  if (!child.killed) child.kill(signal);
};
process.on('SIGINT', () => forward('SIGINT'));
process.on('SIGTERM', () => forward('SIGTERM'));
child.on('exit', (code) => process.exit(code ?? 1));
