/**
 * The store versions, made on this Mac. No build service, and no updates outside the stores.
 *
 *   npm run release -- build            checks, then both apps (add `ios` or `android` for one)
 *   npm run release -- upload ios --yes-upload
 *   npm run release -- upload android --yes-upload
 *
 * Building never uploads. An upload is a build for TestFlight, or a draft on the internal track of Google Play; neither sends anything
 * for review. Keys are read from ~/.config/rx-builder/release.env (see README) and are never printed or passed where others can see them.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const { expo } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')) as { expo: { version: string; ios: { bundleIdentifier: string; buildNumber: string }; android: { package: string; versionCode?: number } } };
const ID = expo.ios.bundleIdentifier;
const [step, ...rest] = process.argv.slice(2);
const flags = rest.filter((word) => word.startsWith('--'));
const named = rest.filter((word) => !word.startsWith('--'));
const KNOWN = ['--yes-upload', '--any-branch'];
const stop = (why: string): never => {
  console.error(`\nStopped: ${why}`);
  process.exit(1);
};
if (!['build', 'upload'].includes(step ?? '') || named.some((name) => name !== 'ios' && name !== 'android') || flags.some((flag) => !KNOWN.includes(flag)))
  stop('use `build [ios|android]` or `upload ios|android --yes-upload`.');

/** Where the finished files go, outside the repository. */
const OUT = join(homedir(), 'Documents/Rx Builder builds', `${expo.version} (${expo.ios.buildNumber})`);
const CONFIG = join(homedir(), '.config/rx-builder/release.env');

function keys(...names: string[]): Record<string, string> {
  const said = existsSync(CONFIG) ? readFileSync(CONFIG, 'utf8') : '';
  if (said && statSync(CONFIG).mode & 0o077) stop(`others on this Mac can read ${CONFIG}. Run: chmod 600 "${CONFIG}"`);
  const all = Object.fromEntries(said.split('\n').flatMap((line) => (/^([A-Z_]+)=(.+)$/.exec(line.trim()) ? [[RegExp.$1, RegExp.$2.replace(/^~(?=\/)/, homedir())]] : [])));
  const missing = names.filter((name) => !all[name]);
  if (missing.length) throw new Missing(`${missing.join(', ')} in ${CONFIG}`);
  const lost = names.filter((name) => name.endsWith('_FILE') && !existsSync(all[name]!));
  if (lost.length) throw new Missing(`the file of ${lost.join(', ')}`);
  return Object.fromEntries(names.map((name) => [name, all[name]!]));
}
class Missing extends Error {}

const logs = mkdtempSync(join(tmpdir(), 'rx-release-'));
/** Shows one line for each step. The rest goes to a log. */
function run(what: string, command: string, args: string[], { cwd = root, env = {} }: { cwd?: string; env?: Record<string, string> } = {}) {
  const log = join(logs, `${what.replace(/\W+/g, '-')}.log`);
  const start = performance.now();
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env: { ...process.env, LANG: 'en_US.UTF-8', ...env }, encoding: 'utf8', maxBuffer: 1 << 29 });
  writeFileSync(log, `${stdout ?? ''}${stderr ?? ''}`);
  if (status !== 0) stop(`${what} failed. See ${log}`);
  console.log(`✓ ${what} (${Math.round((performance.now() - start) / 1000)} s)`);
}
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

function check() {
  if (git('status', '--porcelain')) stop('there are changes that are not committed.');
  if (!flags.includes('--any-branch')) {
    git('fetch', '-q', 'origin', 'main');
    if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) stop('this is not the published version (origin/main). A trial build can be made with --any-branch.');
  }
  if (ID !== expo.android.package) stop('the two apps do not have the same identity.');
  run('data', 'npm', ['run', 'data']);
  run('types', 'npm', ['run', 'typecheck']);
  run('tests', 'npm', ['test']);
}

/** The newest profile of the App Store for this app. Only Apple can make one, so this never does. */
function storeProfile() {
  const folders = ['Library/Developer/Xcode/UserData/Provisioning Profiles', 'Library/MobileDevice/Provisioning Profiles'].map((folder) => join(homedir(), folder)).filter(existsSync);
  const found = folders
    .flatMap((folder) => readdirSync(folder).filter((name) => name.endsWith('.mobileprovision')).map((name) => join(folder, name)))
    .flatMap((path) => {
      const text = spawnSync('security', ['cms', '-D', '-i', path], { encoding: 'utf8' }).stdout ?? '';
      const ends = Date.parse(/<key>ExpirationDate<\/key>\s*<date>(.+?)<\/date>/.exec(text)?.[1] ?? '');
      const app = /<key>application-identifier<\/key>\s*<string>\w+\.(.+?)<\/string>/.exec(text)?.[1];
      return app === ID && !text.includes('<key>ProvisionedDevices</key>') && !text.includes('<key>ProvisionsAllDevices</key>') && ends > Date.now() ? [{ path, ends }] : [];
    });
  return found.sort((a, b) => b.ends - a.ends)[0]?.path;
}

const missing: string[] = [];
const done: string[] = [];
function keep(from: string, name: string) {
  mkdirSync(OUT, { recursive: true });
  const to = join(OUT, name);
  rmSync(to, { force: true, recursive: true });
  renameSync(from, to);
  const sum = statSync(to).isFile() ? createHash('sha256').update(readFileSync(to)).digest('hex') : '';
  if (sum) writeFileSync(`${to}.sha256`, `${sum}  ${name}\n`);
  done.push(`${to}${sum && ` (${(statSync(to).size / 1e6).toFixed(1)} MB)`}`);
}

/** The signing tool needs a Ruby library that CocoaPods brings along. Its place is in the starter of `pod`. */
// By name and not by path: Ruby splits a path with spaces.
const RUBY = { RUBYOPT: '-rjson-for-cocoapods', RUBYLIB: [join(root, 'scripts'), process.env.RUBYLIB].filter(Boolean).join(':') };
function podsLibraries(): Record<string, string> {
  const starter = spawnSync('which', ['pod'], { encoding: 'utf8' }).stdout.trim();
  const place = starter && /GEM_HOME="([^"]+)"/.exec(readFileSync(starter, 'utf8'))?.[1];
  return place ? { GEM_PATH: place } : {};
}

function buildIos() {
  const ios = join(root, 'ios');
  run('iPhone libraries', 'pod', ['install'], { cwd: ios, env: RUBY });
  const profile = storeProfile();
  const project = join(ios, 'RxBuilder.xcodeproj');
  const options = join(logs, 'export.plist');
  const archive = join(logs, 'RxBuilder.xcarchive');
  if (profile) run('iPhone signing', 'xcode-project', ['use-profiles', '--project', project, '--profile', profile, '--archive-method', 'app-store', '--export-options-plist', options], { env: { ...RUBY, ...podsLibraries() } });
  run('iPhone app', 'xcodebuild', [
    '-workspace', join(ios, 'RxBuilder.xcworkspace'), '-scheme', 'RxBuilder', '-configuration', 'Release', '-destination', 'generic/platform=iOS',
    '-archivePath', archive, 'archive', ...(profile ? [] : ['CODE_SIGNING_ALLOWED=NO']),
  ]);
  if (!profile) {
    missing.push(`iPhone: an App Store profile for ${ID}. Until then the build is NOT SIGNED and cannot be uploaded.`);
    return keep(archive, 'RxBuilder NOT SIGNED.xcarchive');
  }
  run('iPhone package', 'xcodebuild', ['-exportArchive', '-archivePath', archive, '-exportOptionsPlist', options, '-exportPath', join(logs, 'ipa')]);
  const app = join(archive, 'Products/Applications/RxBuilder.app');
  run('iPhone signature', 'codesign', ['--verify', '--deep', '--strict', app]);
  keep(join(logs, 'ipa', readdirSync(join(logs, 'ipa')).find((name) => name.endsWith('.ipa'))!), 'RxBuilder.ipa');
  // Turns addresses in crash reports into names.
  keep(join(archive, 'dSYMs'), 'dSYMs');
}

function buildAndroid() {
  const android = join(root, 'android');
  run('Android app', join(android, 'gradlew'), ['bundleRelease', '-q', '--no-daemon'], { cwd: android, env: { ANDROID_HOME: process.env.ANDROID_HOME ?? join(homedir(), 'Library/Android/sdk') } });
  const bundle = join(android, 'app/build/outputs/bundle/release/app-release.aab');
  // The project signs with the test key that everyone has. That signature goes, and the real one comes from outside the repository.
  spawnSync('zip', ['-q', '-d', bundle, 'META-INF/*.SF', 'META-INF/*.RSA', 'META-INF/*.DSA', 'META-INF/MANIFEST.MF']);
  try {
    const key = keys('ANDROID_KEYSTORE_FILE', 'ANDROID_KEY_ALIAS', 'ANDROID_KEYSTORE_PASSWORD_FILE');
    const secret = { RX_PASSWORD: readFileSync(key.ANDROID_KEYSTORE_PASSWORD_FILE!, 'utf8').trim() };
    run('Android signature', 'jarsigner', ['-keystore', key.ANDROID_KEYSTORE_FILE!, '-storepass:env', 'RX_PASSWORD', '-keypass:env', 'RX_PASSWORD', '-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256', bundle, key.ANDROID_KEY_ALIAS!], { env: secret });
    const said = execFileSync('jarsigner', ['-verify', bundle], { encoding: 'utf8' });
    if (!said.includes('jar verified')) stop('the signature of the Android bundle is not right.');
    keep(bundle, 'RxBuilder.aab');
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    missing.push(`Android: ${error.message}. Until then the bundle is NOT SIGNED and cannot be uploaded.`);
    keep(bundle, 'RxBuilder NOT SIGNED.aab');
  }
}

function upload(which: string) {
  if (!flags.includes('--yes-upload')) stop('nothing was uploaded. Add --yes-upload when the owner has said yes to this upload.');
  const file = join(OUT, which === 'ios' ? 'RxBuilder.ipa' : 'RxBuilder.aab');
  if (!existsSync(file)) stop(`there is no signed file at ${file}. Build first.`);
  const sum = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (!readFileSync(`${file}.sha256`, 'utf8').startsWith(sum)) stop('the file is not the one that was built.');
  if (which === 'ios') {
    const key = keys('APP_STORE_CONNECT_ISSUER_ID', 'APP_STORE_CONNECT_KEY_IDENTIFIER', 'APP_STORE_CONNECT_PRIVATE_KEY_FILE');
    run('Upload to TestFlight', 'app-store-connect', ['publish', '--path', file], {
      env: { APP_STORE_CONNECT_ISSUER_ID: key.APP_STORE_CONNECT_ISSUER_ID!, APP_STORE_CONNECT_KEY_IDENTIFIER: key.APP_STORE_CONNECT_KEY_IDENTIFIER!, APP_STORE_CONNECT_PRIVATE_KEY: `@file:${key.APP_STORE_CONNECT_PRIVATE_KEY_FILE}` },
    });
  } else {
    const key = keys('GOOGLE_PLAY_CREDENTIALS_FILE');
    run('Upload to Google Play, as a draft', 'google-play', ['bundles', 'publish', '--bundle', file, '--track', 'internal', '--draft'], { env: { GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS: `@file:${key.GOOGLE_PLAY_CREDENTIALS_FILE}` } });
  }
}

try {
  if (step === 'upload') {
    if (named.length !== 1) stop('say which one: ios or android.');
    upload(named[0]!);
  } else {
    check();
    const which = named.length ? named : ['ios', 'android'];
    run('native projects', 'npx', ['expo', 'prebuild', '--clean', '--no-install']);
    if (which.includes('ios')) buildIos();
    if (which.includes('android')) buildAndroid();
    console.log(`\nRx Builder ${expo.version}, build ${expo.ios.buildNumber}, ${git('rev-parse', '--short', 'HEAD')}\n${done.join('\n')}`);
    if (missing.length) stop(`something is missing.\n${missing.join('\n')}`);
    console.log('Nothing was uploaded.');
  }
} catch (error) {
  if (error instanceof Missing) stop(`missing: ${error.message}`);
  throw error;
}
