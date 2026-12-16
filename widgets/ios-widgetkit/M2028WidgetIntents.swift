import AppIntents
import WidgetKit

// Interactive iOS 17+ WidgetKit button intents.
// Tapping these on the Home Screen updates the widget in place without opening the app.

@available(iOS 17.0, *)
struct ToggleDailyCheckIntent: AppIntent {
    static var title: LocalizedStringResource = "Toggle Daily Check"
    static var description = IntentDescription("Checks off Exercise, Workout, or Food clean in M2028.")

    @Parameter(title: "Item key (ex, workout, food)")
    var key: String

    init() { self.key = "ex" }
    init(key: String) { self.key = key }

    func perform() async throws -> some IntentResult {
        let snap = M2028WidgetStore.toggleDaily(key)
        let on: Bool = (key == "ex" ? snap.dailyCheck.ex : (key == "workout" ? snap.dailyCheck.workout : snap.dailyCheck.food))
        await M2028WidgetStore.syncDailyCheckToSupabase(key: key, value: on)
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

@available(iOS 17.0, *)
struct ToggleHabitIntent: AppIntent {
    static var title: LocalizedStringResource = "Toggle Habit"
    static var description = IntentDescription("Marks a scheduled M2028 habit complete or incomplete.")

    @Parameter(title: "Habit ID")
    var habitId: String

    init() { self.habitId = "" }
    init(habitId: String) { self.habitId = habitId }

    func perform() async throws -> some IntentResult {
        M2028WidgetStore.toggleHabit(habitId)
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

@available(iOS 17.0, *)
struct ToggleTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Toggle Task"
    static var description = IntentDescription("Marks an M2028 task done.")

    @Parameter(title: "Task ID")
    var taskId: String

    init() { self.taskId = "" }
    init(taskId: String) { self.taskId = taskId }

    func perform() async throws -> some IntentResult {
        M2028WidgetStore.toggleTask(taskId)
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

@available(iOS 17.0, *)
struct TogglePomodoroIntent: AppIntent {
    static var title: LocalizedStringResource = "Start or Pause Focus"
    static var description = IntentDescription("Toggles the M2028 Pomodoro focus timer.")

    init() {}

    func perform() async throws -> some IntentResult {
        M2028WidgetStore.togglePomodoro()
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

@available(iOS 17.0, *)
struct RefreshM2028WidgetIntent: AppIntent {
    static var title: LocalizedStringResource = "Refresh M2028 Widget"

    init() {}

    func perform() async throws -> some IntentResult {
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
