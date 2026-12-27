import ExpoModulesCore
import UserNotifications

/// One reminder that the phone itself shows, about once a month, for whoever asked for it. No push service is used.
enum SupportReminder {
  private static let id = "support"
  private static var center: UNUserNotificationCenter { .current() }
  /// Set by a tap, until the app has gone to the card. The two are on different threads.
  private static var tapped = false
  private static let lock = NSLock()
  static func tap() { lock.withLock { tapped = true } }
  static func takeTap() -> Bool {
    lock.withLock {
      defer { tapped = false }
      return tapped
    }
  }

  static func state() async -> String {
    switch await center.notificationSettings().authorizationStatus {
    case .notDetermined: return "ask"
    case .denied: return "off"
    default: return "on"
    }
  }

  static func ask() async -> Bool { (try? await center.requestAuthorization(options: [.alert])) ?? false }

  /// By the clock of wherever the phone is then. `day` is such as 2026-12-31.
  static func plan(day: String, hour: Int, title: String, text: String) async throws {
    let parts = day.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { throw trouble("ERR_DAY", "Not a day.") }
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = text
    content.interruptionLevel = .passive
    let time = DateComponents(calendar: Calendar(identifier: .gregorian), year: parts[0], month: parts[1], day: parts[2], hour: hour)
    try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: time, repeats: false)))
  }

  static func planned() async -> String? {
    guard let trigger = await center.pendingNotificationRequests().first(where: { $0.identifier == id })?.trigger as? UNCalendarNotificationTrigger else { return nil }
    let day = trigger.dateComponents
    return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
  }

  static func cancel() {
    center.removePendingNotificationRequests(withIdentifiers: [id])
    center.removeDeliveredNotifications(withIdentifiers: [id])
  }
}

/// A tap that opens the app is only told to whoever listens from the start.
public class ReminderTaps: ExpoAppDelegateSubscriber, UNUserNotificationCenterDelegate {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    return true
  }
  public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
    if response.actionIdentifier == UNNotificationDefaultActionIdentifier { SupportReminder.tap() }
    done()
  }
  /// While the app is in use it only goes to the list, and covers nothing.
  public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
    done([.list])
  }
}
