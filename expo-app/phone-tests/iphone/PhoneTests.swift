import XCTest
import notify

/// The app as a person uses it, on an iPhone or iPad simulator. `npm run test:iphone` starts each case with a fresh app.
/// Everyone in it is made up. A picture of each step goes to OUT.
final class PhoneTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "com.niccoreyes.rxbuilder")
  let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let settings = ProcessInfo.processInfo.environment
  var pad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

  override func setUp() { continueAfterFailure = false }

  // MARK: What is seen

  func shot(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(settings["OUT"]!)/\(pad ? "ipad" : "iphone")-\(name).png")) }
  func labelled(_ format: String, _ words: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: format, words)).firstMatch }
  func any(_ words: String) -> XCUIElement { labelled("label == %@", words) }
  func has(_ words: String) -> XCUIElement { labelled("label CONTAINS %@", words) }
  func starts(_ words: String) -> XCUIElement { labelled("label BEGINSWITH %@", words) }
  func value(_ words: String) -> XCUIElement { app.textFields.matching(NSPredicate(format: "value == %@", words)).firstMatch }
  func see(_ words: String, _ seconds: Double = 10) {
    let there = has(words).waitForExistence(timeout: seconds)
    if !there { shot("missing") }
    XCTAssertTrue(there, "not there: \(words)")
  }
  func gone(_ words: String) { XCTAssertFalse(has(words).exists, "still there: \(words)") }

  // MARK: What is done

  func reach(_ element: XCUIElement, _ what: String) {
    let there = element.waitForExistence(timeout: 10)
    if !there { shot("missing") }
    XCTAssertTrue(there, "not there: \(what)")
    for _ in 0..<8 where !element.isHittable { app.swipeUp(velocity: .slow) }
  }
  func press(_ words: String) { let button = app.buttons[words].firstMatch; reach(button, words); button.tap() }
  /// Buttons, switches and boxes whose name starts with this.
  func tap(_ words: String) { let one = starts(words); reach(one, words); one.tap(); usleep(500_000) }
  func board(_ words: String) { let button = board.buttons[words].firstMatch; XCTAssertTrue(button.waitForExistence(timeout: 6), "not asked: \(words)"); button.tap(); sleep(1) }
  func start(tour: Bool = false) {
    app.launch()
    XCTAssertTrue(any("About").waitForExistence(timeout: 20) || has("Step 1 of 5").exists)
    if !tour, has("Step 1 of 5").waitForExistence(timeout: 2) { press("Skip the tour"); sleep(1) }
  }
  func again() { app.terminate(); start() }
  func tab(_ words: String) { labelled("label == %@ OR label BEGINSWITH '\(words), '", words).tap(); sleep(1) }
  func form() { tab("Rx"); if !pad { starts("Prescription").tap(); sleep(1) } }
  func top() { for _ in 0..<3 { app.swipeDown() } }
  func keysAway() {
    guard app.keyboards.firstMatch.exists else { return }
    let x = pad ? 0.75 : 0.02
    app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.45)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.99)))
    sleep(1)
  }
  func write(_ label: String, _ words: String) {
    let kinds = "(elementType == 49 OR elementType == 50 OR elementType == 52 OR elementType == 45)"
    let field = app.descendants(matching: .any).matching(NSPredicate(format: "\(kinds) AND label BEGINSWITH %@", label)).firstMatch
    reach(field, label)
    // The middle of an empty field can be missed by a quick tap.
    for x in [0.5, 0.1, 0.3] where !(field.value(forKey: "hasKeyboardFocus") as? Bool ?? false) {
      field.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.5)).press(forDuration: 0.12)
      usleep(700_000)
    }
    app.typeText(words)
  }
  func patient(_ name: String) { write("Patient name", name); keysAway() }
  func zinc() { press("Custom medicine, not in the list"); write("Generic name", "Zinc oxide"); keysAway() }

  // MARK: The simulator's Face ID

  func faces(_ on: Bool) {
    var token: Int32 = 0
    let name = "com.apple.BiometricKit.enrollmentChanged"
    notify_register_check(name, &token)
    notify_set_state(token, on ? 1 : 0)
    notify_post(name)
    sleep(1)
  }
  func face(_ right: Bool) { sleep(2); notify_post("com.apple.BiometricKit_Sim.pearl.\(right ? "match" : "nomatch")"); sleep(2) }
  func protectWithFace() {
    press("Save"); see("Protect saved patients"); press("Use Face ID")
    let ask = board.buttons.matching(NSPredicate(format: "label IN {'Allow','OK'}")).firstMatch
    if ask.waitForExistence(timeout: 3) { ask.tap() }
    face(true); see("Add a backup passphrase?"); press("Not now"); see("Saved on this device")
  }

  // MARK: The app's own notes, in its folder on the Mac

  func note(_ name: String) -> String { (try? String(contentsOfFile: "\(settings["DOCS"]!)/\(name).txt", encoding: .utf8)) ?? "" }
  func put(_ name: String, _ text: String) { try! text.write(toFile: "\(settings["DOCS"]!)/\(name).txt", atomically: true, encoding: .utf8) }
  func noted(_ name: String, _ words: String, _ yes: Bool = true) {
    for _ in 0..<8 where note(name).contains(words) != yes { sleep(1) }
    XCTAssertEqual(note(name).contains(words), yes, "\(words) in \(name): \(note(name))")
  }
  var now: Int { Int(Date().timeIntervalSince1970 * 1000) }

  // MARK: Cases

  func testTour() {
    start(tour: true); see("Step 1 of 5", 20); shot("tour1")
    for step in 2...5 { press("Next"); see("Step \(step) of 5"); sleep(1); shot("tour\(step)") }
    press("Start"); sleep(1); gone("Step 5 of 5")
    app.terminate(); start(tour: true); sleep(2); gone("Step 1 of 5")
  }

  /// Directions that the app puts in are longer than what was typed. The field grows with them and shrinks again.
  func testDirectionsGrow() {
    start(); tab("Rx"); write("Search drugs", "amlodipine 5\n"); sleep(2); tap("Add to Rx"); form(); write("Sig 1", "1 tab od am x 30 days"); sleep(1)
    let sig = app.textViews.matching(NSPredicate(format: "label BEGINSWITH 'Sig 1'")).firstMatch
    let low = sig.frame.height
    tap("Use: 1 tablet"); sleep(1); shot("directions"); let high = sig.frame.height
    tap("Back to"); sleep(1); print("heights", low, high, sig.frame.height)
    if !pad { XCTAssertGreaterThan(high, low + 10, "one line for two lines of text") }
    XCTAssertEqual(sig.frame.height, low, accuracy: 1)
  }

  static let monthly = "Also remind me with a notification"
  func testReminderRefused() {
    start(); tab("About"); see("HELP KEEP RX BUILDER GOING"); see("raised"); shot("support")
    tap(Self.monthly); board("Don’t Allow"); noted("support", "\"refused\":true"); noted("support", "planned", false)
    tap(Self.monthly); see("Notifications for Rx Builder are off"); shot("support-off")
  }
  func testReminderPlanned() {
    start(); tab("About"); tap(Self.monthly); board("Allow"); noted("support", "\"planned\"")
    // The goal ended, and came back.
    let goal = note("goal")
    app.terminate(); put("goal", "{\"goal\":\"none\",\"read\":\(now)}"); put("goal-asked", "\(now)"); start(); noted("support", "\"planned\"", false)
    app.terminate(); put("goal", goal); start(); noted("support", "\"planned\"")
    // Switched off and on.
    tab("About"); tap("Remind me now and then"); noted("support", "\"off\":true"); noted("support", "planned", false); gone(Self.monthly)
    tap("Remind me now and then"); tap(Self.monthly); noted("support", "\"planned\"")
    // A tap on it leads to About. Whoever started the test sends it: the real one comes in a month.
    tab("Labs"); XCUIDevice.shared.press(.home); sleep(1); try! "".write(toFile: "\(settings["OUT"]!)/push", atomically: true, encoding: .utf8)
    let reminder = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'kept up by one developer'")).firstMatch
    XCTAssertTrue(reminder.waitForExistence(timeout: 15), "no reminder"); shot("reminder"); reminder.tap(); see("HELP KEEP RX BUILDER GOING")
  }
  func testReminderInApp() {
    faces(true); start(); app.terminate(); put("support", "{\"finished\":[\"a\",\"b\",\"c\",\"d\"],\"days\":[\"2026-01-01\",\"2026-01-02\"]}")
    start(); form(); patient("Rosa Villar"); zinc(); protectWithFace()
    see("Can you help?", 20); see("remind me"); see("Notify me monthly"); shot("reminder-in-app"); noted("support", "\"quietUntil\"")
  }

  func testLock() {
    faces(true); start(); form(); patient("Rosa Villar"); zinc(); protectWithFace()
    top(); press("Lock saved patients"); see("locked away"); XCTAssertFalse(value("Rosa Villar").exists); shot("locked")
    press("Unlock"); face(false); let cancel = board.buttons["Cancel"].firstMatch; if cancel.waitForExistence(timeout: 3) { cancel.tap(); sleep(1) }
    XCTAssertFalse(value("Rosa Villar").exists); press("Use Face ID"); face(true); XCTAssertTrue(value("Rosa Villar").waitForExistence(timeout: 5))
    again(); form(); see("locked away"); XCTAssertFalse(value("Rosa Villar").exists)
    press("Unlock"); face(true); XCTAssertTrue(value("Rosa Villar").waitForExistence(timeout: 5))
  }
  /// No face set up on the phone: the passphrase is the way in.
  func testLockWithWords() {
    faces(false); start(); form(); patient("Rosa Villar"); zinc(); press("Save"); see("Protect saved patients")
    write("Passphrase", "correct horse battery"); write("Passphrase again", "correct horse battery"); press("Set passphrase and save"); see("Saved on this device")
    top(); press("Lock saved patients"); see("locked away"); press("Unlock"); write("Passphrase", "wrong horse battery\n"); see("That is not the passphrase")
    write("Passphrase", String(repeating: XCUIKeyboardKey.delete.rawValue, count: 20) + "correct horse battery\n"); XCTAssertTrue(value("Rosa Villar").waitForExistence(timeout: 8))
  }

  /// Goes to the public test server, with the made-up patient of that server.
  func testDemo() {
    start(); form(); patient("Rosa Villar"); openDemo(); XCTAssertFalse(value("Rosa Villar").exists)
    zinc(); press("Send to the record"); see("Do not enter real patient details"); shot("demo-send")
    press("Send 1 order"); see("Sent to the record", 25); shot("demo-sent"); press("Done")
    again(); form(); gone("Demo, with the made-up patient"); XCTAssertTrue(value("Rosa Villar").waitForExistence(timeout: 5))
    openDemo(); press("Leave the demo"); sleep(1); gone("Demo, with the made-up patient"); XCTAssertTrue(value("Rosa Villar").waitForExistence(timeout: 5))
  }
  func openDemo() {
    tab("About"); press("Try with a demo record")
    for step in 1..<9 {
      if has("Demo, with the made-up patient").exists { break }
      if step == 1 { _ = app.webViews.links.element(boundBy: 0).waitForExistence(timeout: 20) }
      for name in ["Ms. Charita Adams", "Approve"] {
        let one = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch
        if one.exists { for _ in 0..<4 where !one.isHittable { app.swipeUp() }; one.tap(); break }
      }
      sleep(4)
    }
    form(); see("Demo, with the made-up patient")
  }

  /// The pictures of the App Store. Look at each before it is used.
  func testStore() {
    faces(true); start(); tab("Rx")
    write("Search drugs", "amlodipine 5\n"); sleep(2); if !pad { shot("store1") }
    tap("Add to Rx"); if !pad { starts("Prescription").tap(); sleep(1) }
    press("Add your details")
    for (label, words) in [("Prescriber name", "Ana Lopez, MD"), ("Specialty", "Family Medicine"), ("Clinic name", "Sample Family Clinic"), ("Clinic address", "123 Sample Street, Quezon City"), ("PRC number", "0000000")] { write(label, words); keysAway() }
    top(); press("Done with prescriber")
    write("Patient name", "Rosa Villar"); write("Age", "54"); keysAway(); any("Female").tap(); write("Patient address", "45 Example Road, Quezon City"); keysAway()
    write("Sig 1", "1 tab od am x 30 days"); sleep(1); shot("typing")
    tap("Quantity 30, "); tap("Use: 1 tablet"); keysAway(); top(); sleep(1); shot("store2")
    press("Sign"); sleep(2)
    let area = starts("Signature area")
    let points = [(0.15, 0.6), (0.24, 0.25), (0.32, 0.7), (0.40, 0.35), (0.48, 0.65), (0.58, 0.4), (0.68, 0.6), (0.85, 0.45)].map { area.coordinate(withNormalizedOffset: CGVector(dx: $0.0, dy: $0.1)) }
    for (from, to) in zip(points, points.dropFirst()) { from.press(forDuration: 0.01, thenDragTo: to, withVelocity: .fast, thenHoldForDuration: 0) }
    press("Use signature"); sleep(1); press("View page"); sleep(4); shot("store3")
    tab("Labs"); for test in ["CBC with platelet count", "Fasting Blood Sugar", "HbA1c", "Complete Lipid profile"] { tap(test) }
    shot("store4")
  }
}
