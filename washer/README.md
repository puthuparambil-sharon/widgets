# V-ZUG wash widgets

Two small widgets that show the program and time left on a V-ZUG AdoraWash
washing machine: one for the Mac desktop and one for iPhone.

They read the washer's status over your home network and never send it commands.
Made for an AdoraWash V2000; other V-ZUG models may work but are untested.
This is an unofficial project, not affiliated with V-ZUG.

## Before you start

Find your washer's IP address (your router's device list shows it), then set it in:

- Mac: `hosts` at the top of `washer/mac/WashWidget.swift`
- iPhone: `HOST` at the top of `washer/iphone/Washer.js`

To check the address, open `http://<address>/ai?command=getDeviceStatus` in a
browser. You should see a short block of JSON. Reserve the address in your router
so that it doesn't change.

## Mac

![Mac widget: idle, washing, no time available, and unreachable](images/mac.png)

Needs macOS 14 or later, an Apple silicon Mac, and Apple's Command Line Tools
(`xcode-select --install`). Xcode is not needed.

```bash
./washer/mac/build.sh
open "washer/mac/Wash Widget.app"
```

Allow local network access if macOS asks. Drag the widget to move it; right-click
to refresh or quit. It checks the washer every 30 seconds and logs status changes
to `~/Library/Logs/WashWidget.log`.

It is a desktop app that looks like a widget, so it isn't in the widget gallery.

## iPhone

![iPhone widget: washing in light and dark mode, and idle](images/iphone.png)

Runs in the free [Scriptable](https://scriptable.app) app.

1. In Scriptable, tap **+**, paste in `washer/iphone/Washer.js` and name it **Washer**.
2. Run it once on your home Wi-Fi. Allow local network access and notifications.
3. Add a small Scriptable widget to the Home Screen, or a rectangular one to the
   Lock Screen, and set its script to **Washer**.

- iOS decides when widgets refresh, so a new wash can take a while to appear.
  The countdown then runs by itself.
- A notification is scheduled for the predicted finish time, but only if the
  widget updates at least once during the wash. Running the script after you
  start a wash makes sure of it.
- Away from home it keeps counting down to the last finish time it saw.

## Limits

The washer's status has no door reading that I could find, so the widgets can't
tell whether the laundry has been taken out.

## License

MIT. See [LICENSE](../LICENSE).
