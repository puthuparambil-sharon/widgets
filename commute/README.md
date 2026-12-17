# Commute widget

An iPhone widget for weekday mornings: when to leave home, when the tram leaves
(with delays), and when you arrive. Runs in the free
[Scriptable](https://scriptable.app) app.

![Medium, small and Lock Screen versions](preview.png)

## Install

1. In Scriptable, tap **+**, paste in `Commute.js` and name it **Commute**.
2. Run it once to see live times.
3. Add a Scriptable widget (medium, small, or rectangular on the Lock Screen).
   Set its script to **Commute** and **When Interacting** to **Run Script**.

## Settings

At the top of `Commute.js`:

- `FROM`, `TO`: stop ids and names. Look ids up at
  `https://transport.opendata.ch/v1/locations?query=<name>&type=station`
- `WALK_MIN`: minutes from your door to the stop
- `DAYS`, `START_HOUR`, `END_HOUR`: when the widget is live

## Good to know

- iOS decides when widgets refresh. Check the "as of" time, and tap for live times.
- A late tram moves the leave time. A tram can also make up its delay.
- A red "?" by the arrival time means a delay may make you miss the change.
- Cancellations and public holidays are not detected.

Timetable data: [transport.opendata.ch](https://transport.opendata.ch).
Unofficial; not affiliated with SBB or VBZ.

## License

MIT. See [LICENSE](../LICENSE).
