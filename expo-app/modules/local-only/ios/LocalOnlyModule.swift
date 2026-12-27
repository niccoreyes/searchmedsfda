import ExpoModulesCore
import LocalAuthentication

public class LocalOnlyModule: Module {
  private let cover = Cover()
  private let saver = FileSaver()

  /// Answers of servers, which can be about patients, are never written to the phone.
  private static func keepNoAnswers() {
    URLCache.shared.diskCapacity = 0
    guard let id = Bundle.main.bundleIdentifier, let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return }
    let folder = caches.appendingPathComponent(id, isDirectory: true)
    for name in ["Cache.db", "Cache.db-shm", "Cache.db-wal", "fsCachedData"] { try? FileManager.default.removeItem(at: folder.appendingPathComponent(name)) }
  }

  public func definition() -> ModuleDefinition {
    Name("LocalOnly")

    OnCreate {
      TypedLetters.keep
      self.cover.watch()
      Self.keepNoAnswers()
      FileSaver.clear()
    }

    // Everything in the folder stays out of iCloud and of backups made on a computer.
    Function("keepOutOfBackups") { (path: String) throws in
      var folder = URL(fileURLWithPath: path, isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try folder.setResourceValues(values)
    }

    // From the settings of the phone, not from where it is.
    Function("country") { ["region": Locale.current.region?.identifier ?? "", "zone": TimeZone.current.identifier] }

    // What this phone can check now: "face", "touch" or "none".
    Function("biometrics") { Biometrics.kind() }

    // `strict` ends with the faces and fingerprints of today: one added later cannot open it.
    AsyncFunction("putSecret") { (name: String, secret: Data, strict: Bool) in
      try Biometrics.put(name, secret, strict: strict)
    }
    AsyncFunction("takeSecret") { (name: String, reason: String) async throws -> Data in
      self.cover.asking = true
      defer { self.cover.asking = false }
      return try await Biometrics.take(name, reason: reason)
    }
    AsyncFunction("removeSecret") { (name: String) in Biometrics.remove(name) }

    AsyncFunction("stretch") { (passphrase: String, salt: Data, iterations: Int) throws in
      try Sealing.stretch(passphrase, salt: salt, iterations: iterations)
    }
    Function("derive") { (key: Data, purpose: String) in Sealing.derive(key, purpose: purpose) }
    AsyncFunction("wrap") { (key: Data, inner: Data) throws in try Sealing.wrap(key, inner) }
    AsyncFunction("unwrap") { (key: Data, wrapped: Data) throws in try Sealing.unwrap(key, wrapped) }
    AsyncFunction("seal") { (key: Data, data: Data, context: String) throws in
      try Sealing.seal(key, data, context: context)
    }
    AsyncFunction("unseal") { (key: Data, sealed: Data, context: String) throws in
      try Sealing.unseal(key, sealed, context: context)
    }
    AsyncFunction("newPair") { Sealing.newPair() }
    AsyncFunction("sealFor") { (publicKey: Data, data: Data, context: String) throws in
      try Sealing.sealFor(publicKey, data, context: context)
    }
    AsyncFunction("unsealWith") { (privateKey: Data, sealed: Data, context: String) throws in
      try Sealing.unsealWith(privateKey, sealed, context: context)
    }

    // The reminder to support the app. "ask": the phone has not been asked, "off": notifications were refused or turned off.
    AsyncFunction("reminderState") { () async in await SupportReminder.state() }
    AsyncFunction("askForReminder") { () async in await SupportReminder.ask() }
    AsyncFunction("planReminder") { (day: String, hour: Int, title: String, text: String) async throws in
      try await SupportReminder.plan(day: day, hour: hour, title: title, text: text)
    }
    AsyncFunction("plannedReminder") { () async in await SupportReminder.planned() }
    Function("cancelReminder") { SupportReminder.cancel() }
    Function("reminderTapped") { SupportReminder.takeTap() }

    // See `src/age/age.ts`.
    AsyncFunction("ageNeeded") { () async in await AgeRange.needed() }
    AsyncFunction("ageRange") { () async throws -> [String: Any?] in
      guard let screen = await MainActor.run(body: { self.appContext?.utilities?.currentViewController() }) else { throw trouble("AGE", "No screen to ask on.") }
      self.cover.asking = true
      defer { self.cover.asking = false }
      return try await AgeRange.ask(over: screen)
    }

    // Whether the clinician chose a place for it.
    AsyncFunction("saveFile") { (name: String, content: Data, _: String) async throws -> Bool in
      let (screen, then) = await MainActor.run { (self.appContext?.utilities?.currentViewController(), self.saver.locks) }
      return try await self.saver.save(name, content, over: screen, since: then)
    }

    // Once the app has decided whether to lock, what is on screen may be seen again.
    AsyncFunction("uncover") { self.cover.lift() }.runOnQueue(.main)
    // A question that is still open can name a patient, or hold one.
    AsyncFunction("closeQuestions") { () async in
      await self.saver.drop()
      await SystemSheets.close()
    }
  }
}

/** Its code tells the app what to say. */
func trouble(_ code: String, _ what: String) -> Exception {
  Exception(name: code, description: what, code: code)
}
