#!/bin/bash
# npm run test:iphone -- [--build] [--ipad] [Tour DirectionsGrow SuggestionsInView Page ReminderRefused ReminderPlanned ReminderInApp Lock LockWithWords Demo Store]
# Without names: all but Store. --build makes the app again first, which needs `npx expo prebuild` and `pod install`.
set -euo pipefail
cd "$(dirname "$0")"
ID=com.niccoreyes.rxbuilder
WORK="${TMPDIR%/}/rx-phone-tests"; export TEST_RUNNER_OUT="$WORK/pictures"; mkdir -p "$TEST_RUNNER_OUT"
APP="${RX_APP:-$WORK/app/Build/Products/Release-iphonesimulator/RxBuilder.app}"
NAME="iPhone 18 Pro Max"; CASES=()
for word in "$@"; do case "$word" in --build) BUILD=1;; --ipad) NAME="iPad Pro 13-inch";; *) CASES+=("$word");; esac; done
[ ${#CASES[@]} -gt 0 ] || CASES=(Tour DirectionsGrow SuggestionsInView Page ReminderRefused ReminderPlanned ReminderInApp Lock LockWithWords Demo)

DEVICE=$(xcrun simctl list devices available | grep -F "$NAME" | grep -oE '[0-9A-F-]{36}' | head -1)
[ -n "$DEVICE" ] || { echo "There is no simulator called $NAME."; exit 1; }
if [ -n "${BUILD:-}" ] || [ ! -d "$APP" ]; then
  (cd ../../ios && xcodebuild -quiet -workspace RxBuilder.xcworkspace -scheme RxBuilder -configuration Release -derivedDataPath "$WORK/app" -destination 'generic/platform=iOS Simulator' ARCHS=arm64 build)
fi
if xcrun simctl list devices | grep "$DEVICE" | grep -q Shutdown; then xcrun simctl boot "$DEVICE"; trap 'xcrun simctl shutdown "$DEVICE"' EXIT; fi
xcrun simctl bootstatus "$DEVICE" > /dev/null
xcrun simctl status_bar "$DEVICE" override --time 9:41 --batteryState discharging --batteryLevel 100 --wifiBars 3 --cellularBars 4
test=(-project PhoneTests.xcodeproj -scheme PhoneTests -destination "id=$DEVICE" -derivedDataPath "$WORK/tests")
xcodebuild build-for-testing -quiet "${test[@]}"

failed=0
for name in "${CASES[@]}"; do
  # Fresh each time: also the answer to the question about notifications.
  xcrun simctl uninstall "$DEVICE" $ID; xcrun simctl install "$DEVICE" "$APP"
  export TEST_RUNNER_DOCS="$(xcrun simctl get_app_container "$DEVICE" $ID data)/Documents"; mkdir -p "$TEST_RUNNER_DOCS"
  rm -f "$TEST_RUNNER_OUT/push"
  (while sleep 0.5; do [ -f "$TEST_RUNNER_OUT/push" ] || continue; rm "$TEST_RUNNER_OUT/push"
    echo '{"aps":{"alert":{"title":"Rx Builder","body":"Rx Builder is free and kept up by one developer. Tap to see how you can help."}}}' | xcrun simctl push "$DEVICE" $ID - > /dev/null; done) & pusher=$!
  if xcodebuild test-without-building "${test[@]}" -only-testing:"PhoneTests/PhoneTests/test$name" > "$WORK/$name.log" 2>&1; then
    echo "✓ $name $(grep -oE 'passed \([0-9.]+ seconds\)' "$WORK/$name.log" | head -1)"
  else failed=1; echo "✗ $name"; grep -E "error:" "$WORK/$name.log" | head -5 || true; echo "  $WORK/$name.log"; fi
  kill $pusher; wait $pusher 2>/dev/null || true
done
echo "Pictures: $TEST_RUNNER_OUT"
exit $failed
