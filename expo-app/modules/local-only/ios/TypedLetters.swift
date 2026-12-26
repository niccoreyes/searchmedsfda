import ObjectiveC
import UIKit

/// Keeps every typed letter on a busy iPhone.
///
/// After a letter, React Native compares the text of a field with its own copy. When the words are the same but the
/// formatting that nobody sees is not, it sets the whole text again. While it does, iOS hands over the letters that are
/// waiting, and they are written over: "Sample" became "Sple". Here a field that is being typed in counts as the same
/// when its words are the same. Colours and size reach the field by another way.
enum TypedLetters {
  private static let field = "_backedTextInputView"

  /// Once, before the first screen. Does nothing if React Native has changed inside.
  static let keep: Void = {
    guard let view = NSClassFromString("RCTTextInputComponentView"), class_getInstanceVariable(view, field) != nil,
      let compare = class_getInstanceMethod(view, NSSelectorFromString("_textOf:equals:"))
    else {
      NSLog("Rx Builder: the text field of React Native looks different. Check fast typing.")
      return
    }
    typealias Compare = @convention(c) (UIView, Selector, NSAttributedString?, NSAttributedString?) -> Bool
    let name = method_getName(compare)
    let was = unsafeBitCast(method_getImplementation(compare), to: Compare.self)
    let now: @convention(block) (UIView, NSAttributedString?, NSAttributedString?) -> Bool = { view, new, old in
      if let new, let old, new.length > 0, new.string == old.string, (view.value(forKey: field) as? UIView)?.isFirstResponder == true { return true }
      return was(view, name, new, old)
    }
    method_setImplementation(compare, imp_implementationWithBlock(now))
  }()
}
