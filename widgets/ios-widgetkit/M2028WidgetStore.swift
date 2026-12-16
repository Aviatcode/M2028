import Foundation

// Shared App Group store for the M2028 host app (Capacitor plugin) and WidgetKit extension.
// Enable the same App Group on BOTH targets in Xcode (Signing & Capabilities -> App Groups).
enum M2028WidgetConstants {
    static let appGroup = "group.com.example.m2028"   // <- match ShareViewController.swift
    static let appBaseURL = "https://aviatcode.github.io/M2028/index.html"
    static let snapshotKey = "m2028_widget_snapshot_v1"
    static let queueKey = "m2028_widget_pending_actions_v1"
    static let authKey = "m2028_widget_auth_v1"
}

struct M2028HabitItem: Codable, Identifiable {
    let id: String
    let label: String
    var done: Bool
    var streak: Int?
}

struct M2028TaskItem: Codable, Identifiable {
    let id: String
    let text: String
    var done: Bool
    var date: String?
    var time: String?
}

struct M2028DailyCheck: Codable {
    var ex: Bool
    var workout: Bool
    var food: Bool
    var done: Int
    var total: Int
}

struct M2028PomoState: Codable {
    var run: Bool
    var mode: String
    var remainingSec: Int
    var phaseLengthSec: Int?
    var endTs: Double?
    var cur: Int?
    var total: Int?
    var subject: String?
}

struct M2028WidgetSnapshot: Codable {
    var version: Int
    var updatedAt: String
    var date: String
    var streak: Int
    var habitsDone: Int
    var habitsTotal: Int
    var habits: [M2028HabitItem]
    var dailyCheck: M2028DailyCheck
    var tasksPending: Int
    var tasks: [M2028TaskItem]
    var pomo: M2028PomoState

    static let empty = M2028WidgetSnapshot(
        version: 1,
        updatedAt: "",
        date: "",
        streak: 0,
        habitsDone: 0,
        habitsTotal: 0,
        habits: [],
        dailyCheck: M2028DailyCheck(ex: false, workout: false, food: false, done: 0, total: 3),
        tasksPending: 0,
        tasks: [],
        pomo: M2028PomoState(run: false, mode: "focus", remainingSec: 1500, phaseLengthSec: 1500, endTs: nil, cur: 0, total: 4, subject: nil)
    )
}

struct M2028PendingAction: Codable {
    let action: String
    let k: String?
    let id: String?
    let queuedAt: Double
}

struct M2028AuthConfig: Codable {
    let url: String
    let anonKey: String
    let accessToken: String
    let refreshToken: String
    let userId: String
}

enum M2028WidgetStore {
    private static var defaults: UserDefaults? {
        UserDefaults(suiteName: M2028WidgetConstants.appGroup)
    }

    static func loadSnapshot() -> M2028WidgetSnapshot {
        guard let data = defaults?.data(forKey: M2028WidgetConstants.snapshotKey),
              let snap = try? JSONDecoder().decode(M2028WidgetSnapshot.self, from: data) else {
            return .empty
        }
        return snap
    }

    static func saveSnapshot(_ snap: M2028WidgetSnapshot) {
        if let data = try? JSONEncoder().encode(snap) {
            defaults?.set(data, forKey: M2028WidgetConstants.snapshotKey)
        }
    }

    static func saveSnapshotRaw(_ rawJSON: String) {
        guard let data = rawJSON.data(using: .utf8) else { return }
        defaults?.set(data, forKey: M2028WidgetConstants.snapshotKey)
    }

    static func saveAuthConfig(_ cfg: M2028AuthConfig) {
        if let data = try? JSONEncoder().encode(cfg) {
            defaults?.set(data, forKey: M2028WidgetConstants.authKey)
        }
    }

    static func loadAuthConfig() -> M2028AuthConfig? {
        guard let data = defaults?.data(forKey: M2028WidgetConstants.authKey) else { return nil }
        return try? JSONDecoder().decode(M2028AuthConfig.self, from: data)
    }

    static func loadPendingActions() -> [M2028PendingAction] {
        guard let data = defaults?.data(forKey: M2028WidgetConstants.queueKey),
              let list = try? JSONDecoder().decode([M2028PendingAction].self, from: data) else {
            return []
        }
        return list
    }

    static func queueAction(action: String, k: String? = nil, id: String? = nil) {
        var list = loadPendingActions()
        list.append(M2028PendingAction(action: action, k: k, id: id, queuedAt: Date().timeIntervalSince1970 * 1000))
        if let data = try? JSONEncoder().encode(list) {
            defaults?.set(data, forKey: M2028WidgetConstants.queueKey)
        }
    }

    static func clearPendingActions() {
        defaults?.removeObject(forKey: M2028WidgetConstants.queueKey)
    }

    @discardableResult
    static func toggleDaily(_ key: String) -> M2028WidgetSnapshot {
        var snap = loadSnapshot()
        switch key {
        case "ex": snap.dailyCheck.ex.toggle()
        case "workout": snap.dailyCheck.workout.toggle()
        case "food": snap.dailyCheck.food.toggle()
        default: return snap
        }
        snap.dailyCheck.done = (snap.dailyCheck.ex ? 1 : 0) + (snap.dailyCheck.workout ? 1 : 0) + (snap.dailyCheck.food ? 1 : 0)
        snap.dailyCheck.total = 3
        saveSnapshot(snap)
        queueAction(action: "toggle-daily", k: key)
        return snap
    }

    @discardableResult
    static func toggleHabit(_ id: String) -> M2028WidgetSnapshot {
        var snap = loadSnapshot()
        if let idx = snap.habits.firstIndex(where: { $0.id == id }) {
            snap.habits[idx].done.toggle()
            snap.habitsDone = snap.habits.filter(\.done).count
            saveSnapshot(snap)
            queueAction(action: "toggle-habit", id: id)
        }
        return snap
    }

    @discardableResult
    static func toggleTask(_ id: String) -> M2028WidgetSnapshot {
        var snap = loadSnapshot()
        if let idx = snap.tasks.firstIndex(where: { $0.id == id }) {
            snap.tasks[idx].done.toggle()
            snap.tasksPending = max(0, snap.tasksPending + (snap.tasks[idx].done ? -1 : 1))
            saveSnapshot(snap)
            queueAction(action: "toggle-task", id: id)
        }
        return snap
    }

    @discardableResult
    static func togglePomodoro() -> M2028WidgetSnapshot {
        var snap = loadSnapshot()
        snap.pomo.run.toggle()
        if snap.pomo.run {
            snap.pomo.endTs = (Date().timeIntervalSince1970 + Double(max(60, snap.pomo.remainingSec))) * 1000
        } else {
            snap.pomo.endTs = nil
        }
        saveSnapshot(snap)
        queueAction(action: "pomo-toggle")
        return snap
    }

    static func syncDailyCheckToSupabase(key: String, value: Bool) async {
        guard let auth = loadAuthConfig(),
              !auth.url.isEmpty, !auth.anonKey.isEmpty,
              !auth.accessToken.isEmpty, !auth.userId.isEmpty else { return }
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd"
        let today = df.string(from: Date())
        let qStr = "\(auth.url)/rest/v1/user_data?select=data_value&user_id=eq.\(auth.userId)&data_key=eq.dailyCheck"
        guard let qURL = URL(string: qStr) else { return }

        var getReq = URLRequest(url: qURL)
        getReq.setValue(auth.anonKey, forHTTPHeaderField: "apikey")
        getReq.setValue("Bearer \(auth.accessToken)", forHTTPHeaderField: "Authorization")

        var map: [String: [String: Bool]] = [:]
        if let (data, _) = try? await URLSession.shared.data(for: getReq),
           let rows = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]],
           let dv = rows.first?["data_value"] {
            if let s = dv as? String, let sd = s.data(using: .utf8),
               let parsed = try? JSONSerialization.jsonObject(with: sd) as? [String: [String: Bool]] {
                map = parsed
            } else if let parsed = dv as? [String: [String: Bool]] {
                map = parsed
            }
        }

        var row = map[today] ?? [:]
        row[key] = value
        if row["ex"] != true && row["workout"] != true && row["food"] != true {
            map.removeValue(forKey: today)
        } else {
            map[today] = row
        }

        guard let encodedMap = try? JSONSerialization.data(withJSONObject: map),
              let encodedStr = String(data: encodedMap, encoding: .utf8),
              let postURL = URL(string: "\(auth.url)/rest/v1/user_data?on_conflict=user_id,data_key") else { return }

        let body: [[String: Any]] = [[
            "user_id": auth.userId,
            "data_key": "dailyCheck",
            "data_value": encodedStr,
            "updated_at": ISO8601DateFormatter().string(from: Date())
        ]]
        var postReq = URLRequest(url: postURL)
        postReq.httpMethod = "POST"
        postReq.setValue(auth.anonKey, forHTTPHeaderField: "apikey")
        postReq.setValue("Bearer \(auth.accessToken)", forHTTPHeaderField: "Authorization")
        postReq.setValue("application/json", forHTTPHeaderField: "Content-Type")
        postReq.setValue("resolution=merge-duplicates,return=minimal", forHTTPHeaderField: "Prefer")
        postReq.httpBody = try? JSONSerialization.data(withJSONObject: body)
        _ = try? await URLSession.shared.data(for: postReq)
    }
}
