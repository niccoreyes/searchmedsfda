import ExpoModulesCore
import LocalAuthentication
import Security

/** Secrets the Keychain gives out only after a face or fingerprint was recognised. */
enum Biometrics {
  static func kind() -> String {
    let context = LAContext()
    var error: NSError?
    // Too many wrong tries block it for a while. It is still what unlocks.
    guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) || error?.code == LAError.biometryLockout.rawValue else { return "none" }
    return context.biometryType == .faceID ? "face" : "touch"
  }

  private static func item(_ name: String) -> [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "rx-builder-unlock", kSecAttrAccount as String: name]
  }

  static func put(_ name: String, _ secret: Data, strict: Bool) throws {
    var error: Unmanaged<CFError>?
    guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, strict ? .biometryCurrentSet : .biometryAny, &error) else {
      throw trouble("ERR_UNAVAILABLE", "No access control.")
    }
    remove(name)
    var new = item(name)
    new[kSecAttrAccessControl as String] = access
    new[kSecValueData as String] = secret
    let status = SecItemAdd(new as CFDictionary, nil)
    guard status == errSecSuccess else { throw trouble("ERR_UNAVAILABLE", "The Keychain answered \(status).") }
  }

  static func take(_ name: String, reason: String) async throws -> Data {
    let context = LAContext()
    // No "Enter Password": the passphrase of the app is the other way in, never the passcode of the phone.
    context.localizedFallbackTitle = ""
    do {
      try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason)
    } catch let error as LAError {
      switch error.code {
      case .userCancel, .appCancel, .systemCancel, .userFallback: throw trouble("ERR_CANCELLED", "Cancelled.")
      case .biometryLockout: throw trouble("ERR_LOCKED_OUT", "Too many tries.")
      case .biometryNotAvailable, .biometryNotEnrolled, .passcodeNotSet: throw trouble("ERR_UNAVAILABLE", "Not set up.")
      default: throw trouble("ERR_NOT_RECOGNISED", "Not recognised.")
      }
    }
    // The Keychain checks this for itself. The answer above only spares a second question.
    var query = item(name)
    query[kSecUseAuthenticationContext as String] = context
    query[kSecReturnData as String] = true
    var found: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &found)
    if status == errSecUserCanceled { throw trouble("ERR_CANCELLED", "Cancelled.") }
    if status == errSecInteractionNotAllowed { throw trouble("ERR_CANCELLED", "The phone is locked.") }
    guard status == errSecSuccess, let secret = found as? Data else { throw trouble("ERR_GONE", "The Keychain answered \(status).") }
    return secret
  }

  static func remove(_ name: String) {
    SecItemDelete(item(name) as CFDictionary)
  }
}
