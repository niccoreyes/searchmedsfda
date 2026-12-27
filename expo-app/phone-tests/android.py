#!/usr/bin/env python3
"""The app as a person uses it, on an Android emulator. Everyone in it is made up.

  npm run test:android -- [--keep] [tour directions_grow suggestions_in_view reminders restart reminder_in_app offline lock demo store]

Without names: all but store. Uses the app of `./gradlew assembleRelease`, or RX_APK.
Starts the emulator RX_AVD itself, read-only, so that nothing done here is kept, and shuts it down after. It never touches one that someone else runs.
--keep leaves its own one running for the next time.
"""
import json, os, re, signal, subprocess, sys, tempfile, time
import xml.etree.ElementTree as ET
from pathlib import Path

ID = 'com.niccoreyes.rxbuilder'
SDK = Path(os.environ.get('ANDROID_HOME', Path.home() / 'Library/Android/sdk'))
AVD = os.environ.get('RX_AVD', 'Parity')
APK = os.environ.get('RX_APK', Path(__file__).parent.parent / 'android/app/build/outputs/apk/release/app-release.apk')
OUT = Path(tempfile.gettempdir()) / 'rx-phone-tests/pictures'
PHONE = 'emulator-5570'
MARK = 'debug.rx.phone.tests'
NOTES = f'/data/data/{ID}/files'


class Failed(Exception):
    pass


def adb(*words, **more):
    return subprocess.run([SDK / 'platform-tools/adb', '-s', PHONE, *words], capture_output=True, timeout=90, **more).stdout
def sh(words):
    return adb('shell', words).decode(errors='replace')
def shot(name):
    (OUT / f'android-{name}.png').write_bytes(adb('exec-out', 'screencap', '-p'))
def until(what, check, seconds=10):
    end = time.time() + seconds
    while not (found := check()):
        if time.time() > end:
            shot('missing')
            raise Failed(what)
        time.sleep(0.5)
    return found


# What is on the screen: (words, kind, middle, box)
def nodes():
    for _ in range(6):
        text = adb('exec-out', 'uiautomator', 'dump', '/dev/tty').decode(errors='replace')
        start, end = text.find('<?xml'), text.rfind('</hierarchy>')
        if end > 0:
            break
        time.sleep(0.5)
    found = []
    for node in ET.fromstring(text[start:end + 12]).iter('node'):
        a = node.attrib
        x0, y0, x1, y1 = map(int, re.findall(r'\d+', a['bounds']))
        # Whatever is behind a bar is reported with a box that is upside down.
        if x1 > x0 and y1 > y0:
            found.append((a.get('content-desc') or a.get('text') or a.get('hint') or '', a['class'].split('.')[-1], ((x0 + x1) // 2, (y0 + y1) // 2), (x0, y0, x1, y1)))
    return found
def find(pattern, kind=None):
    return next((n for n in nodes() if re.search(pattern, n[0]) and (kind is None or n[1] == kind)), None)
def see(pattern, seconds=10):
    return until(f'not there: {pattern}', lambda: find(pattern), seconds)
def gone(pattern):
    if find(pattern):
        raise Failed(f'still there: {pattern}')
def picture(name):
    """The pictures of the store advertise: no name of a shop or a laboratory in them."""
    gone('(?i)RiteMED|TGP|South Star|MedExpress|Hi-Precision')
    shot(name)
def tap(pattern, kind=None):
    """Goes down the page for it, to the end."""
    end = time.time() + 1
    while not (node := find(pattern, kind)) and time.time() < end:
        pass
    before, still = None, 0
    while not node:
        now = nodes()
        # A busy phone can miss a swipe.
        still = still + 1 if now == before else 0
        if still == 3:
            shot('missing')
            raise Failed(f'not there: {pattern}')
        before = now
        sh('input swipe 540 1450 540 450 400')
        time.sleep(0.4)
        node = find(pattern, kind)
    sh('input tap %d %d' % node[2])
    time.sleep(0.8)
def typed(words):
    sh("input text '%s'" % words.replace(' ', '%s'))
    time.sleep(0.6)
def keys_away():
    if 'mInputShown=true' in sh('dumpsys input_method'):
        sh('input keyevent 4')
        time.sleep(0.6)
def write(label, words):
    tap(label, 'EditText')
    typed(words)
    keys_away()
def top():
    for _ in range(3):
        sh('input swipe 540 600 540 1500 150')
        time.sleep(0.2)


# The app
def launch():
    sh(f'monkey -p {ID} -c android.intent.category.LAUNCHER 1')
    see('^About$|Step 1 of 5', 25)
def kill():
    sh(f'am force-stop {ID}')
def home():
    sh('input keyevent 3')
    time.sleep(0.7)
def fresh(tour=False):
    sh(f'pm clear {ID}')
    launch()
    if not tour:
        see('Step 1 of 5')
        tap('Skip the tour')
def tab(name):
    # The lowest one: a filter can have the same name.
    node = until(f'no tab {name}', lambda: max((n for n in nodes() if re.search(f'^{name}(, |$)', n[0])), key=lambda n: n[2][1], default=None))
    sh('input tap %d %d' % node[2])
    time.sleep(0.8)
def form():
    tab('Rx')
    tap('^Prescription')
def paper():
    form()
    write('Patient name', 'Rosa Villar')
    tap('^Custom medicine')
    write('Generic name', 'Zinc oxide')
def save_with_words():
    tap('^Save$')
    see('Protect saved patients')
    write('^Passphrase$', 'green river seven lamp')
    write('^Passphrase again$', 'green river seven lamp')
    tap('Set passphrase and save')


# The app's own notes, and the reminder that the phone holds
def note(name):
    try:
        return json.loads(sh(f'cat {NOTES}/{name}.txt'))
    except ValueError:
        return {}
def put(name, value):
    with tempfile.NamedTemporaryFile('w', suffix='.txt') as file:
        file.write(json.dumps(value))
        file.flush()
        adb('push', file.name, '/data/local/tmp/note.txt')
    at = f'{NOTES}/{name}.txt'
    sh(f'cp /data/local/tmp/note.txt {at}; chown $(stat -c %u:%g {NOTES}) {at}; restorecon {at}')
def now():
    return int(sh('date +%s')) * 1000
def alarm():
    text = sh('dumpsys alarm')
    found = re.search(r'RTC #\d+: Alarm\{[^\n]*' + ID + r'[^\n]*\n(?:.*\n){0,4}?.*origWhen=([\d-]+ [\d:]+)', text)
    return found and found[1]
def planned(yes=True):
    until(f'planned should be {yes}: {note("support")}, {alarm()}', lambda: bool(note('support').get('planned')) == yes and bool(alarm()) == yes)
def shown():
    return 'Tap to see how you can help' in sh('dumpsys notification --noredact').split('Archive')[0]
MONTHLY = '^Also remind me with a notification'


def tour():
    fresh(tour=True)
    for step in range(1, 6):
        see(f'Step {step} of 5')
        tap('^Next$' if step < 5 else '^Start$')
    kill()
    launch()
    gone('Step 1 of 5')


def directions_grow():
    """Directions that the app puts in are longer than what was typed. The field grows with them and shrinks again."""
    fresh()
    tab('Rx')
    write('Search drugs', 'amlodipine 5')
    tap('^Add to Rx')
    tap('^Prescription')
    write('^Sig 1', '1 tab od am x 30 days with food')
    height = lambda: (lambda box: box[3] - box[1])(find('^Sig 1', 'EditText')[3])
    low = height()
    tap('^Use: 1 tablet')
    until(f'one line for two lines of text: {low}, then {height()}', lambda: height() > low + 8)
    tap('^Back to')
    until('it did not shrink', lambda: abs(height() - low) < 4)


def suggestions_in_view():
    """What helps with the directions is worth nothing under the keyboard or the buttons above it."""
    fresh()
    tab('Rx')
    write('Search drugs', 'amlodipine 5')
    tap('^Add to Rx')
    tap('^Prescription')
    top()
    tap('^Sig 1', 'EditText')
    typed('1 tab od am x 30 days')
    see('^Use: 1 tablet')
    shot('suggestions')
    frame = re.search(r'touchable region=SkRegion\(\((\d+),(\d+)', sh('dumpsys window InputMethod'))
    bar = find('^View page$')
    low = min(([bar[3][1]] if bar else []) + ([int(frame[2])] if frame else []))
    for words in ('^Use: 1 tablet', '^Quantity 30, '):
        box = see(words)[3]
        if box[3] > low or box[3] - box[1] < 40:
            raise Failed(f'covered: {words} {box}, free until {low}')
    tap('^Use: 1 tablet')
    see('^Back to')
    if find('^Sig 1', 'EditText')[3][3] > low:
        raise Failed('the field itself went out of view')


def reminders():
    fresh()
    tab('About')
    see('raised')
    shot('support')
    tap(MONTHLY)
    tap("^Don.t allow$")
    planned(False)
    tap(MONTHLY)
    see('Notifications for Rx Builder are off')
    allow = lambda yes: sh(f'pm {"grant" if yes else "revoke"} {ID} android.permission.POST_NOTIFICATIONS')
    allow(True)
    home()
    launch()
    tap(MONTHLY)
    planned()
    # Ten o'clock, wherever the phone is.
    zone = sh('getprop persist.sys.timezone').strip()
    try:
        for place in ('Asia/Tokyo', zone):
            sh(f'service call alarm 3 s16 {place}')
            until('not at ten', lambda: (alarm() or '').endswith('10:00:00'))
    finally:
        sh(f'service call alarm 3 s16 {zone}')
    # Taken away in the settings, and given back.
    allow(False)
    launch()
    planned(False)
    allow(True)
    home()
    launch()
    planned()
    # The goal ended, and came back.
    goal = note('goal')
    kill()
    put('goal', {'goal': 'none', 'read': now()})
    launch()
    planned(False)
    kill()
    put('goal', goal)
    launch()
    planned()
    # Switched off and on.
    tab('About')
    tap('^Remind me now and then')
    planned(False)
    gone(MONTHLY)
    tap('^Remind me now and then')
    tap(MONTHLY)
    planned()


def restart():
    """After `reminders`: the reminder outlives a restart, comes on its day, leads to About and does not come twice."""
    before = alarm()
    if not before:
        raise Failed('nothing is planned: run it after `reminders`')
    adb('reboot')
    started()
    until('gone after the restart', lambda: alarm() == before, 40)
    # A clock set by hand, like a person who travels in time.
    day = before[:10]
    month, date, year = day[5:7], day[8:], day[:4]
    try:
        sh(f'date {month}{date}0955{year}.00')
        time.sleep(2)
        if shown():
            raise Failed('too early')
        sh(f'date {month}{date}1105{year}.00')
        until('no reminder on its day', shown, 40)
        sh('cmd statusbar expand-notifications')
        time.sleep(1)
        shot('reminder')
        tap('Tap to see how you can help')
        see('^HELP KEEP RX BUILDER GOING$|^Help keep Rx Builder going$')
        until('no next one', lambda: note('support').get('planned', '') > day)
        home()
        sh(f'date {month}{date}1330{year}.00')
        time.sleep(4)
        if shown():
            raise Failed('a second one')
    finally:
        sh(time.strftime('date %m%d%H%M%Y.%S'))


def reminder_in_app():
    fresh()
    kill()
    put('support', {'finished': list('abcd'), 'days': ['2026-01-01', '2026-01-02']})
    launch()
    paper()
    save_with_words()
    see('Can you help', 25)
    shot('reminder-in-app')
    if not note('support').get('quietUntil'):
        raise Failed('it would come again')


def offline():
    online = lambda: '1 received' in sh('ping -c1 -W1 rxbuilder.vercel.app')
    until('the emulator has no network', online, 30)
    sh('svc wifi disable; svc data disable')
    time.sleep(1)
    try:
        fresh()
        tab('About')
        see('Support on Ko-fi')
        gone('raised')
    finally:
        sh('svc wifi enable; svc data enable')
    until('no network again', online, 40)
    home()
    launch()
    see('raised', 15)
    kill()
    goal = note('goal')
    put('goal', {**goal, 'read': goal['read'] - 15 * 86_400_000})
    put('goal-asked', now())
    launch()
    tab('About')
    see('Support on Ko-fi')
    gone('raised')


def lock():
    """This emulator has no fingerprint, so a passphrase is the way in."""
    fresh()
    paper()
    save_with_words()
    see('Saved on this device', 20)
    kill()
    launch()
    form()
    see('locked away')
    gone('Rosa Villar')
    tap('^Unlock$')
    write('^Passphrase$', 'green river seven')
    tap('^Unlock$')
    see('That is not the passphrase')
    tap('^Passphrase$', 'EditText')
    sh('input keyevent 123; input keyevent ' + ' '.join(['67'] * 22))
    typed('green river seven lamp')
    sh('input keyevent 66')
    see('Rosa Villar', 15)


def demo():
    """Goes to the public test server, with the made-up patient of that server."""
    # The sign-in is in the browser of the phone, and this one can be switched off.
    sh('pm enable com.android.chrome')
    fresh()
    paper()
    tab('About')
    # The row starts half under the bottom bar: it is brought into view first.
    sh('input swipe 540 1450 540 750 600')
    time.sleep(1)
    tap('^Health record')
    tap('Try with a demo record')
    for _ in range(12):
        hit = find('Use without an account|No thanks|^Got it|Ms. Charita Adams|^Approve$')
        if find('Demo, with the made-up|^About$'):
            break
        if hit:
            sh('input tap %d %d' % hit[2])
        time.sleep(3)
    form()
    see('Demo, with the made-up')
    gone('Rosa Villar')
    tap('^Custom medicine')
    write('Generic name', 'Zinc oxide')
    tap('Send to the record')
    see('Do not enter real patient details')
    shot('demo-send')
    tap('^Send 1 order')
    see('Sent to the record', 30)
    tap('^Done$')
    kill()
    launch()
    form()
    gone('Demo, with')
    see('Rosa Villar')


def store():
    """The pictures of Google Play. Look at each before it is used."""
    try:
        # Google takes pictures that are at most twice as high as wide.
        sh('wm size 1080x1920; wm density 400; settings put global sysui_demo_allowed 1')
        time.sleep(4)
        for part in ('enter', 'clock -e hhmm 0941', 'battery -e level 100 -e plugged false', 'notifications -e visible false', 'network -e wifi show -e level 4 -e fully true', 'network -e mobile hide'):
            sh(f'am broadcast -a com.android.systemui.demo -e command {part}')
        fresh()
        tab('Rx')
        write('Search drugs', 'losartan hydrochlorothiazide 50')
        picture('store1')
        tap('^Add to Rx')
        tap('^Prescription')
        top()
        tap('^Add your details$')
        for label, words in (('^Prescriber name', 'Ana Lopez, MD'), ('^Specialty', 'Family Medicine'), ('^Clinic name', 'Sample Family Clinic'), ('^Clinic address', '123 Sample Street, Quezon City'), ('^PRC', '0000000')):
            write(label, words)
        top()
        tap('^Done with prescriber$')
        write('^Patient name', 'Rosa Villar')
        write('^Age$', '54')
        tap('^Female$')
        write('^Patient address', '45 Example Road, Quezon City')
        tap('^Sig 1', 'EditText')
        typed('1 tab od am x 30 days')
        see('^Use: 1 tablet')
        picture('store2')
        keys_away()
        tap('^Quantity 30, ')
        tap('^Use: 1 tablet')
        top()
        time.sleep(0.5)
        picture('store3')
        tap('^Sign$', 'Button')
        x0, y0, x1, y1 = see('^Signature area')[3]
        at = lambda p: '%d %d' % (x0 + p[0] * (x1 - x0), y0 + p[1] * (y1 - y0))
        points = [(.15, .6), (.22, .25), (.28, .7), (.33, .35), (.38, .65), (.45, .4), (.5, .62), (.57, .42), (.62, .6), (.7, .45), (.85, .5)]
        between = [(a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * (k / 4) ** 2 * (3 - k / 2)) for a, b in zip(points, points[1:]) for k in range(1, 5)]
        sh(';'.join([f'input motionevent DOWN {at(points[0])}', *(f'input motionevent MOVE {at(p)}' for p in between), f'input motionevent UP {at(points[-1])}']))
        tap('^Use signature$')
        tap('^View page$')
        time.sleep(3)
        picture('store4')
        tab('Labs')
        for test in ('^CBC with platelet count', '^Fasting Blood Sugar', '^HbA1c', '^Serum Creatinine'):
            tap(test)
        top()
        picture('store5')
    finally:
        sh('wm size reset; wm density reset; am broadcast -a com.android.systemui.demo -e command exit')


def started():
    adb('wait-for-device')
    until('the emulator did not start', lambda: sh('getprop sys.boot_completed').strip() == '1', 120)
    adb('root')
    time.sleep(2)
    adb('wait-for-device')
    sh('input keyevent 224; wm dismiss-keyguard; svc wifi enable')


CASES = {f.__name__: f for f in (tour, directions_grow, suggestions_in_view, reminders, restart, reminder_in_app, offline, lock, demo, store)}


def main():
    keep = '--keep' in sys.argv
    names = [word for word in sys.argv[1:] if word != '--keep'] or [name for name in CASES if name != 'store']
    unknown = [name for name in names if name not in CASES]
    if unknown:
        sys.exit(f'Not known: {", ".join(unknown)}. There are: {", ".join(CASES)}')
    # Left running by --keep, and marked then. The mark goes when the emulator does.
    there = PHONE in subprocess.run([SDK / 'platform-tools/adb', 'devices'], capture_output=True, text=True).stdout
    ours = there and sh(f'getprop {MARK}').strip() == '1'
    if not ours and (there or subprocess.run(['pgrep', '-f', 'qemu-system'], capture_output=True).stdout):
        sys.exit('An emulator is running already, maybe for someone else. Nothing was done.')
    OUT.mkdir(parents=True, exist_ok=True)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit('Stopped.'))
    failed = 0
    try:
        if not ours:
            subprocess.Popen([SDK / 'emulator/emulator', '-avd', AVD, '-port', PHONE[-4:], '-read-only', '-no-window', '-no-snapshot-save', '-no-audio', '-dns-server', '1.1.1.1'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
            started()
            sh(f'setprop {MARK} 1')
        if b'Success' not in adb('install', '-r', str(APK)):
            sys.exit(f'Could not install {APK}')
        for name in names:
            start = time.time()
            try:
                CASES[name]()
                print(f'✓ {name} ({time.time() - start:.0f} s)', flush=True)
            except (Failed, subprocess.TimeoutExpired) as error:
                failed += 1
                shot(f'failed-{name}')
                print(f'✗ {name} ({time.time() - start:.0f} s): {error}', flush=True)
    finally:
        if not keep:
            adb('emu', 'kill')
    print(f'Pictures: {OUT}')
    sys.exit(failed > 0)


if __name__ == '__main__':
    main()
