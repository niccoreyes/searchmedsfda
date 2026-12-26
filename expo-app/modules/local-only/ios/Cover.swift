import UIKit

/** Hides the patient in the app switcher, and until the app has decided whether it is time to lock. */
final class Cover {
  private var window: UIWindow?
  /** Face ID's own question also takes the app out of focus, and needs no cover. */
  var asking = false

  func watch() {
    let center = NotificationCenter.default
    center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { _ in
      if !self.asking { self.show() }
    }
    center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in self.show() }
    center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
      // In case the app cannot answer.
      DispatchQueue.main.asyncAfter(deadline: .now() + 2) { if UIApplication.shared.applicationState == .active { self.lift() } }
    }
  }

  private func show() {
    guard window == nil, let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
    // The suggestions over the keyboard can hold part of a name.
    UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    let cover = UIWindow(windowScene: scene)
    cover.windowLevel = .alert + 1
    let screen = UIViewController()
    screen.view.backgroundColor = UIColor(red: 0x0f / 255, green: 0x76 / 255, blue: 0x6e / 255, alpha: 1)
    cover.rootViewController = screen
    cover.isHidden = false
    window = cover
  }

  func lift() {
    window?.isHidden = true
    window = nil
  }
}
