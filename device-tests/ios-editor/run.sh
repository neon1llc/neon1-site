#!/bin/sh
# device-tests/ios-editor/run.sh - Run a pinch test in Safari or the web view app.
# Usage: DEVICE=<simulator udid> ./run.sh [testSafariPinch|testAppPinch] [url] [shots-folder]

cd "$(dirname "$0")" || exit 1
export TEST_RUNNER_PAGE="${2:-https://example.com}" TEST_RUNNER_OUT="${3:-$PWD/shots}"
exec xcodebuild test -project EditorTests.xcodeproj -scheme UITests \
  -destination "platform=iOS Simulator,id=${DEVICE:?simulator udid}" \
  -derivedDataPath build -parallel-testing-enabled NO -only-testing:"UITests/Tests/${1:-testSafariPinch}"
