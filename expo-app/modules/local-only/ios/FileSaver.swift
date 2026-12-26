import ExpoModulesCore
import PhotosUI
import UIKit

/// The system's own question where a file should go. The clinician picks the place, and the app keeps no copy.
final class FileSaver: NSObject, UIDocumentPickerDelegate {
  private var answer: CheckedContinuation<Bool, Never>?

  /// How often the app was locked. What was about to be saved then is dropped.
  @MainActor private(set) var locks = 0

  private static var folder: URL { FileManager.default.temporaryDirectory.appendingPathComponent("rx-saving", isDirectory: true) }
  /// Also at the start, for when the app was closed while the question was open.
  static func clear() { try? FileManager.default.removeItem(at: folder) }

  @MainActor
  func save(_ name: String, _ content: Data, over screen: UIViewController?, since then: Int) async throws -> Bool {
    guard then == locks else { return false }
    guard let screen, answer == nil else { throw trouble("ERR_BUSY", "No window to ask in") }
    Self.clear()
    defer { Self.clear() }
    try FileManager.default.createDirectory(at: Self.folder, withIntermediateDirectories: true)
    let file = Self.folder.appendingPathComponent(name)
    try content.write(to: file, options: .completeFileProtection)
    let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
    picker.delegate = self
    return await withCheckedContinuation { continuation in
      answer = continuation
      screen.present(picker, animated: true)
    }
  }

  /// When the app locks. Without the question there is nobody left to answer, so it counts as Cancel.
  @MainActor
  func drop() {
    locks += 1
    finish(false)
    Self.clear()
  }

  private func finish(_ saved: Bool) {
    answer?.resume(returning: saved)
    answer = nil
  }
  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish(!urls.isEmpty) }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(false) }
}

/// What the system itself shows over the app: where to save, which file or photo, share and print.
@MainActor
enum SystemSheets {
  /// Must be done before React Native takes its own sheet away: one with something on top would stay, unseen, and take every touch.
  static func close() async {
    UIPrintInteractionController.shared.dismiss(animated: false)
    for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
      for window in scene.windows {
        guard var top = window.rootViewController else { continue }
        while let next = top.presentedViewController {
          if NSStringFromClass(type(of: next)).contains("ModalHost") {
            top = next
            continue
          }
          await withCheckedContinuation { done in top.dismiss(animated: false) { done.resume() } }
          cancel(next)
          break
        }
      }
    }
  }

  /// Closed by the app they tell nobody, and whoever asked would wait forever.
  private static func cancel(_ sheet: UIViewController) {
    switch sheet {
    case let picker as UIDocumentPickerViewController: picker.delegate?.documentPickerWasCancelled?(picker)
    case let picker as PHPickerViewController: picker.delegate?.picker(picker, didFinishPicking: [])
    case let picker as UIImagePickerController: picker.delegate?.imagePickerControllerDidCancel?(picker)
    case let share as UIActivityViewController: share.completionWithItemsHandler?(nil, false, nil, nil)
    default: break
    }
  }
}
