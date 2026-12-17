import AppKit
import SwiftUI

// Read-only desktop widget for a V-ZUG AdoraWash.
let hosts: [String] = ProcessInfo.processInfo.environment["WASH_HOST"].map { [$0] }
    ?? ["192.168.1.5", "vzug-aw2t"]

struct DeviceStatus: Decodable {
    struct End: Decodable { let End: String; let EndType: String }
    let Inactive: String
    let Program: String
    let Status: String
    let ProgramEnd: End
}

enum WashState: Equatable {
    case loading, offline, idle
    case running(program: String, minutes: Int?, detail: String)
}

/// Minutes left from "1h36", "0h47", "36'", "45 min", or a finish time like "14:30".
func minutesLeft(_ text: String, now: Date = Date()) -> Int? {
    let t = text.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
    if let m = t.wholeMatch(of: /(\d{1,2})\s*h\s*(\d{1,2})?\s*(?:min|m|')?/) {
        return Int(m.1)! * 60 + (m.2.flatMap { Int($0) } ?? 0)
    }
    if let m = t.wholeMatch(of: /(\d{1,3})\s*(?:min|m|')/) { return Int(m.1)! }
    if let m = t.wholeMatch(of: /(\d{1,2}):(\d{2})/), let h = Int(m.1), let min = Int(m.2), h < 24, min < 60 {
        let c = Calendar.current.dateComponents([.hour, .minute], from: now)
        return (h * 60 + min - c.hour! * 60 - c.minute! + 1440) % 1440
    }
    return nil
}

func state(from s: DeviceStatus) -> WashState {
    // It wakes up briefly as "active" with no program.
    if s.Inactive.lowercased() == "true" || s.Program.isEmpty { return .idle }
    let detail = s.Status.replacingOccurrences(of: "\n", with: " · ")
    return .running(program: s.Program.isEmpty ? "Washing" : s.Program,
                    minutes: minutesLeft(s.ProgramEnd.End), detail: detail)
}

@MainActor final class Washer: ObservableObject {
    @Published var state: WashState = .loading
    private var lastLog = ""
    private var failures = 0
    private let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 8
        return URLSession(configuration: c)
    }()

    func run() async {
        while !Task.isCancelled {
            await refresh()
            try? await Task.sleep(for: .seconds(30))
        }
    }

    func refresh() async {
        var problem = ""
        for host in hosts {
            do {
                let url = URL(string: "http://\(host)/ai?command=getDeviceStatus")!
                let (data, _) = try await session.data(from: url)
                let s = try JSONDecoder().decode(DeviceStatus.self, from: data)
                state = WashWidget.state(from: s)
                failures = 0
                log("inactive=\(s.Inactive) program=\(s.Program) status=\(s.Status) end=\(s.ProgramEnd.End) type=\(s.ProgramEnd.EndType)")
                return
            } catch { problem = error.localizedDescription }
        }
        // The washer sometimes sends an incomplete reply; keep the last reading until 3 misses in a row.
        failures += 1
        if state == .loading || failures >= 3 { state = .offline }
        log("offline: \(problem)")
    }

    /// Logs changes only, so the first real wash can be checked.
    private func log(_ line: String) {
        guard line != lastLog else { return }
        lastLog = line
        let url = FileManager.default.homeDirectoryForCurrentUser.appending(path: "Library/Logs/WashWidget.log")
        let d = Data("\(Date().ISO8601Format()) \(line.replacingOccurrences(of: "\n", with: "\\n"))\n".utf8)
        if let f = try? FileHandle(forWritingTo: url) {
            _ = try? f.seekToEnd(); try? f.write(contentsOf: d); try? f.close()
        } else { try? d.write(to: url) }
    }
}

struct WashView: View {
    let state: WashState

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Image(systemName: "washer").foregroundStyle(running ? Color.blue : .secondary)
                Text("Washer").foregroundStyle(.secondary)
            }
            .font(.system(size: 13, weight: .medium))
            Spacer(minLength: 0)
            content
        }
        .padding(16)
        .frame(width: 170, height: 170, alignment: .leading)
        .background(Color(nsColor: .windowBackgroundColor), in: RoundedRectangle(cornerRadius: 22))
        .accessibilityElement(children: .combine)
    }

    private var running: Bool { if case .running = state { return true }; return false }

    @ViewBuilder private var content: some View {
        switch state {
        case .loading: title("Checking…")
        case .offline:
            title("Can't reach it")
            note("Retrying every 30 s")
        case .idle:
            title("Not running")
        case let .running(program, minutes, detail):
            Text(program).font(.system(size: 14, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.8)
            if let minutes {
                Text(minutes >= 60 ? "\(minutes / 60)h \(minutes % 60)m" : "\(minutes) min")
                    .font(.system(size: 32, weight: .semibold, design: .rounded)).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.6)
                note("Done around \(Date().addingTimeInterval(Double(minutes) * 60).formatted(date: .omitted, time: .shortened))")
            } else {
                note(detail.isEmpty ? "Time left not available" : detail)
            }
        }
    }
    private func title(_ s: String) -> some View { Text(s).font(.system(size: 20, weight: .semibold)) }
    private func note(_ s: String) -> some View {
        Text(s).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(3)
    }
}

struct Root: View {
    @StateObject private var washer = Washer()
    var body: some View {
        WashView(state: washer.state)
            .contextMenu {
                Button("Refresh now") { Task { await washer.refresh() } }
                Button("Quit Wash Widget") { NSApp.terminate(nil) }
            }
            .task { await washer.run() }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    var window: NSWindow!
    func applicationDidFinishLaunching(_ n: Notification) {
        window = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 170, height: 170),
                         styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        window.contentView = NSHostingView(rootView: Root())
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.hidesOnDeactivate = false
        window.isMovableByWindowBackground = true
        // On the desktop: above the icons, below normal windows.
        window.level = NSWindow.Level(Int(CGWindowLevelForKey(.desktopIconWindow)) + 1)
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        if !window.setFrameUsingName("WashWidget"), let v = NSScreen.main?.visibleFrame {
            window.setFrameOrigin(NSPoint(x: v.maxX - 194, y: v.maxY - 194))
        }
        window.setFrameAutosaveName("WashWidget")
        window.orderFrontRegardless()
    }
}

@main struct Main {
    @MainActor static func main() {
        let args = CommandLine.arguments
        if args.contains("--selftest") { return selftest() }
        if let i = args.firstIndex(of: "--render") { return render(to: args[i + 1]) }
        let app = NSApplication.shared
        let d = AppDelegate()
        app.delegate = d
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(d) { app.run() }
    }

    static func selftest() {
        let noon = Calendar.current.date(bySettingHour: 12, minute: 0, second: 0, of: Date())!
        let cases: [(String, Int?)] = [("1h36", 96), ("0h47", 47), ("2h", 120), ("36'", 36), ("45 min", 45),
                                       ("14:30", 150), ("00:15", 735), ("", nil), ("??", nil)]
        for (s, want) in cases { precondition(minutesLeft(s, now: noon) == want, s) }
        print("selftest ok: \(cases.count) cases")
    }

    @MainActor static func render(to path: String) {
        let states: [WashState] = [.idle, .running(program: "Easy-care 40°C", minutes: 96, detail: ""),
                                   .running(program: "Sprint 20°C", minutes: nil, detail: "Program running"), .offline]
        let v = HStack(spacing: 16) { ForEach(0..<states.count, id: \.self) { WashView(state: states[$0]) } }
            .padding(20).background(Color.teal)
        let r = ImageRenderer(content: v); r.scale = 2
        let rep = NSBitmapImageRep(cgImage: r.cgImage!)
        try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
    }
}
