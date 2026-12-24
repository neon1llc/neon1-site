#!/bin/sh
# device-tests/ios-editor/record.sh - Run editor tests with a video of the simulator.
# Usage: DEVICE=<simulator udid> ./record.sh <url> [safari|app] [Editor|Editor/testRest]

cd "$(dirname "$0")" || exit 1
: "${1:?url}" "${DEVICE:?simulator udid}"
mkdir -p shots
xcrun simctl io "$DEVICE" recordVideo --force shots/run.mov & rec=$!
TEST_RUNNER_PAGE="$1" TEST_RUNNER_TARGET="${2:-safari}" TEST_RUNNER_OUT="$PWD/shots" \
  xcodebuild test -project EditorTests.xcodeproj -scheme UITests \
  -destination "platform=iOS Simulator,id=$DEVICE" -derivedDataPath build -parallel-testing-enabled NO \
  -only-testing:"UITests/${3:-Editor}"
status=$?
kill -INT $rec; wait $rec
exit $status
