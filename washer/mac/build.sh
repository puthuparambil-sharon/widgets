#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
A="Wash Widget.app"
mkdir -p "$A/Contents/MacOS"
cat > "$A/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.washwidget</string>
<key>CFBundleName</key><string>Wash Widget</string>
<key>CFBundleExecutable</key><string>WashWidget</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSUIElement</key><true/>
<key>NSLocalNetworkUsageDescription</key><string>Reads the program and time left from your washing machine.</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
P
xcrun swiftc -O -parse-as-library -enable-bare-slash-regex -module-name WashWidget -target arm64-apple-macos14.0 WashWidget.swift -o "$A/Contents/MacOS/WashWidget"
codesign --force --sign - "$A"
