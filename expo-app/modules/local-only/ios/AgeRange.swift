import DeclaredAgeRange
import UIKit

/** The age range from the App Store account, where a law wants apps to ask for it. */
@MainActor
enum AgeRange {
  /** Apple goes by the place and the account. */
  static func needed() async -> Bool {
    if #available(iOS 26.4, *) {
      return ((try? await AgeRangeService.shared.requiredRegulatoryFeatures) ?? []).contains(.declaredAgeRangeRequired)
    }
    if #available(iOS 26.2, *) { return (try? await AgeRangeService.shared.isEligibleForAgeFeatures) ?? false }
    return false
  }

  /** The only question is whether someone is 18 or older. */
  static func ask(over screen: UIViewController) async throws -> [String: Any?] {
    guard #available(iOS 26.0, *) else { throw trouble("AGE", "This iOS has no age ranges.") }
    switch try await AgeRangeService.shared.requestAgeRange(ageGates: 18, in: screen) {
    case .sharing(let range): return ["answer": "shared", "lowest": range.lowerBound, "highest": range.upperBound]
    case .declinedSharing: return ["answer": "declined", "lowest": nil, "highest": nil]
    @unknown default: throw trouble("AGE", "An answer that this version does not know.")
    }
  }
}
