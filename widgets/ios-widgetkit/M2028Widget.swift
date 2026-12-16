import SwiftUI
import WidgetKit
import AppIntents

struct M2028Entry: TimelineEntry {
    let date: Date
    let snapshot: M2028WidgetSnapshot
}

struct M2028Provider: TimelineProvider {
    func placeholder(in context: Context) -> M2028Entry {
        M2028Entry(date: Date(), snapshot: .empty)
    }

    func getSnapshot(in context: Context, completion: @escaping (M2028Entry) -> Void) {
        completion(M2028Entry(date: Date(), snapshot: M2028WidgetStore.loadSnapshot()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<M2028Entry>) -> Void) {
        let entry = M2028Entry(date: Date(), snapshot: M2028WidgetStore.loadSnapshot())
        let next = Calendar.current.date(byAdding: .minute, value: 15, to: Date()) ?? Date().addingTimeInterval(900)
        completion(Timeline(entries: [entry], policy: .after(next)))
    }
}

private let accent = Color(red: 0.31, green: 0.85, blue: 0.63)
private let muted = Color(red: 0.60, green: 0.64, blue: 0.71)
private let ink = Color(red: 0.95, green: 0.96, blue: 0.98)

struct M2028WidgetEntryView: View {
    var entry: M2028Provider.Entry
    @Environment(\.widgetFamily) var family

    private var snap: M2028WidgetSnapshot { entry.snapshot }

    var body: some View {
        let content = Group {
            if family == .systemSmall {
                smallView
            } else {
                standardView(maxHabits: family == .systemLarge ? 5 : 2, maxTasks: family == .systemLarge ? 3 : 1)
            }
        }
        .padding(12)
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) {
                LinearGradient(
                    colors: [Color(red: 0.08, green: 0.10, blue: 0.15), Color(red: 0.05, green: 0.06, blue: 0.09)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            }
        } else {
            content.background(
                LinearGradient(
                    colors: [Color(red: 0.08, green: 0.10, blue: 0.15), Color(red: 0.05, green: 0.06, blue: 0.09)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            )
        }
    }

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("M2028").font(.system(size: 11, weight: .bold)).foregroundStyle(muted)
                Spacer()
                Text("🔥 \(snap.streak)d")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(accent)
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .background(accent.opacity(0.2), in: Capsule())
            }
            Text("\(snap.dailyCheck.done)/3 daily")
                .font(.system(size: 20, weight: .bold))
                .foregroundStyle(ink)
            Text("\(snap.tasksPending) tasks pending")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(muted)
            Spacer()
            if let addURL = URL(string: "\(M2028WidgetConstants.appBaseURL)?action=add-task") {
                Link(destination: addURL) {
                    Text("+ Task")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(.black)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                        .background(accent, in: RoundedRectangle(cornerRadius: 10))
                }
            }
        }
    }

    private func standardView(maxHabits: Int, maxTasks: Int) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Text("M2028 · \(snap.habitsDone)/\(snap.habitsTotal) habits")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(muted)
                Spacer()
                Text("🔥 \(snap.streak)d")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(accent)
                    .padding(.horizontal, 7).padding(.vertical, 2)
                    .background(accent.opacity(0.2), in: Capsule())
            }

            HStack(spacing: 6) {
                pill(key: "ex", label: "Ex", on: snap.dailyCheck.ex)
                pill(key: "workout", label: "Gym", on: snap.dailyCheck.workout)
                pill(key: "food", label: "Food", on: snap.dailyCheck.food)
            }

            VStack(alignment: .leading, spacing: 4) {
                ForEach(Array(snap.habits.prefix(maxHabits))) { h in
                    if #available(iOS 17.0, *) {
                        Button(intent: ToggleHabitIntent(habitId: h.id)) {
                            rowContent(done: h.done, text: h.label, bullet: h.done ? "●" : "○")
                        }.buttonStyle(.plain)
                    } else {
                        rowContent(done: h.done, text: h.label, bullet: h.done ? "●" : "○")
                    }
                }
                ForEach(Array(snap.tasks.prefix(maxTasks))) { t in
                    if #available(iOS 17.0, *) {
                        Button(intent: ToggleTaskIntent(taskId: t.id)) {
                            rowContent(done: t.done, text: t.text, bullet: t.done ? "✓" : "☐")
                        }.buttonStyle(.plain)
                    } else {
                        rowContent(done: t.done, text: t.text, bullet: t.done ? "✓" : "☐")
                    }
                }
            }

            Spacer(minLength: 0)

            HStack(spacing: 8) {
                if let addURL = URL(string: "\(M2028WidgetConstants.appBaseURL)?action=add-task") {
                    Link(destination: addURL) {
                        Text("+ Task")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(.black)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 6)
                            .background(accent, in: RoundedRectangle(cornerRadius: 10))
                    }
                }
                if #available(iOS 17.0, *) {
                    Button(intent: TogglePomodoroIntent()) {
                        pomoButtonLabel
                    }.buttonStyle(.plain)
                } else {
                    pomoButtonLabel
                }
            }
        }
    }

    private func pill(key: String, label: String, on: Bool) -> some View {
        Group {
            if #available(iOS 17.0, *) {
                Button(intent: ToggleDailyCheckIntent(key: key)) {
                    pillBody(label: label, on: on)
                }.buttonStyle(.plain)
            } else {
                pillBody(label: label, on: on)
            }
        }
    }

    private func pillBody(label: String, on: Bool) -> some View {
        Text((on ? "✓ " : "") + label)
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(on ? accent : ink)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 5)
            .background(on ? accent.opacity(0.24) : Color.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(on ? accent : Color.white.opacity(0.14), lineWidth: 1))
    }

    private func rowContent(done: Bool, text: String, bullet: String) -> some View {
        HStack(spacing: 6) {
            Text(bullet)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(done ? accent : muted)
            Text(text)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(done ? muted : ink)
                .lineLimit(1)
            Spacer()
        }
    }

    private var pomoButtonLabel: some View {
        let mins = max(1, Int(round(Double(snap.pomo.remainingSec) / 60.0)))
        return Text(snap.pomo.run ? "⏸ Pause" : "▶ Focus \(mins)m")
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(ink)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .background(Color.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.white.opacity(0.14), lineWidth: 1))
    }
}

@main
struct M2028WidgetBundle: WidgetBundle {
    var body: some Widget {
        M2028HomeWidget()
    }
}

struct M2028HomeWidget: Widget {
    let kind: String = "M2028HomeWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: M2028Provider()) { entry in
            M2028WidgetEntryView(entry: entry)
        }
        .configurationDisplayName("M2028 Tracker")
        .description("Check off Daily Check, habits, tasks, and Focus timer right from your Home Screen.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
