import CommonCrypto
import CryptoKit
import ExpoModulesCore

/** Apple's own implementations: PBKDF2, HKDF, AES-256-GCM and ECDH on P-256. */
enum Sealing {
  static func stretch(_ passphrase: String, salt: Data, iterations: Int) throws -> Data {
    var key = [UInt8](repeating: 0, count: 32)
    let words = Array(passphrase.utf8)
    let status = words.withUnsafeBufferPointer { text in
      text.withMemoryRebound(to: CChar.self) { chars in
        CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), chars.baseAddress, words.count, [UInt8](salt), salt.count, CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations), &key, key.count)
      }
    }
    guard status == kCCSuccess else { throw trouble("ERR_SEALING", "PBKDF2 answered \(status).") }
    return Data(key)
  }

  private static func key(from secret: Data, _ purpose: String) -> SymmetricKey {
    HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: secret), info: Data(purpose.utf8), outputByteCount: 32)
  }
  static func derive(_ secret: Data, purpose: String) -> Data {
    key(from: secret, purpose).withUnsafeBytes { Data($0) }
  }

  /** A new random nonce, the ciphertext and the tag, in one. */
  static func seal(_ key: Data, _ data: Data, context: String) throws -> Data {
    try AES.GCM.seal(data, using: SymmetricKey(data: key), authenticating: Data(context.utf8)).combined!
  }
  static func unseal(_ key: Data, _ sealed: Data, context: String) throws -> Data {
    do {
      return try AES.GCM.open(AES.GCM.SealedBox(combined: sealed), using: SymmetricKey(data: key), authenticating: Data(context.utf8))
    } catch {
      throw trouble("ERR_WRONG_KEY", "It does not open.")
    }
  }

  /** RFC 3394. */
  static func wrap(_ key: Data, _ inner: Data) throws -> Data {
    try AES.KeyWrap.wrap(SymmetricKey(data: inner), using: SymmetricKey(data: key))
  }
  static func unwrap(_ key: Data, _ wrapped: Data) throws -> Data {
    do {
      return try AES.KeyWrap.unwrap(wrapped, using: SymmetricKey(data: key)).withUnsafeBytes { Data($0) }
    } catch {
      throw trouble("ERR_WRONG_KEY", "It does not open.")
    }
  }

  /** The public key, 65 bytes, and then the private one. */
  static func newPair() -> [Data] {
    let pair = P256.KeyAgreement.PrivateKey()
    return [pair.publicKey.x963Representation, pair.rawRepresentation]
  }

  private static func shared(_ mine: P256.KeyAgreement.PrivateKey, _ theirs: Data, sender: Data) throws -> Data {
    let secret = try mine.sharedSecretFromKeyAgreement(with: P256.KeyAgreement.PublicKey(x963Representation: theirs))
    return secret.hkdfDerivedSymmetricKey(using: SHA256.self, salt: sender, sharedInfo: Data("form".utf8), outputByteCount: 32).withUnsafeBytes { Data($0) }
  }
  /** Anyone can close it. Only the private key opens it. */
  static func sealFor(_ publicKey: Data, _ data: Data, context: String) throws -> Data {
    let once = P256.KeyAgreement.PrivateKey()
    let sender = once.publicKey.x963Representation
    return try sender + seal(shared(once, publicKey, sender: sender), data, context: context)
  }
  static func unsealWith(_ privateKey: Data, _ sealed: Data, context: String) throws -> Data {
    guard sealed.count > 65 else { throw trouble("ERR_WRONG_KEY", "It does not open.") }
    let sender = Data(sealed.prefix(65))
    let key = try shared(P256.KeyAgreement.PrivateKey(rawRepresentation: privateKey), sender, sender: sender)
    return try unseal(key, Data(sealed.dropFirst(65)), context: context)
  }
}
