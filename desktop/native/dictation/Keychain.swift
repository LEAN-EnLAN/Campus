import Foundation
import Security

/// The Groq key, in the student's login Keychain. macOS lets the program that
/// saved an item read it back without asking, and asks about any other one.
struct Keychain {
  var service = "ar.campus.desktop.groq"

  private var item: [CFString: Any] {
    [
      kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: "api-key",
    ]
  }

  /// Attributes only: asking whether it exists never shows a dialog.
  var hasKey: Bool {
    var query = item
    query[kSecReturnAttributes] = true
    return SecItemCopyMatching(query as CFDictionary, nil) == errSecSuccess
  }

  func read() -> String? {
    var query = item
    query[kSecReturnData] = true
    var found: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess,
      let data = found as? Data
    else { return nil }
    return String(data: data, encoding: .utf8)
  }

  /// Replaced rather than updated, so the item always belongs to this build.
  func save(_ key: String) throws {
    try delete()
    var new = item
    new[kSecAttrLabel] = "Campus: clave de Groq"
    new[kSecValueData] = Data(key.utf8)
    guard SecItemAdd(new as CFDictionary, nil) == errSecSuccess else { throw Failure.keychain }
  }

  func delete() throws {
    let status = SecItemDelete(item as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure.keychain }
  }
}
