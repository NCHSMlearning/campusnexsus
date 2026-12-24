import Foundation
import LocalAuthentication
import Security
import CryptoKit
import Capacitor

@objc(CampusNexusAuthPlugin)
public class CampusNexusAuthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CampusNexusAuthPlugin"
    public let jsName = "CampusNexusAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "capability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enrollPin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "verifyPin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBiometricEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticateBiometric", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSavedSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    private let service = "co.ke.campusnexus.app.native-auth"
    private let pinKey = "device-pin"
    private let sessionKey = "supabase-refresh-token"
    private let grantKey = "unlock-grant-until"
    private let lockKey = "pin-locked-until"
    private let failuresKey = "pin-failures"
    private let enabledKey = "biometric-enabled"
    private let defaults = UserDefaults.standard

    private func keychainData(_ account: String) -> Data? {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service, kSecAttrAccount as String: account,
            kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess else { return nil }
        return result as? Data
    }
    private func store(_ data: Data, account: String) throws {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service, kSecAttrAccount as String: account]
        SecItemDelete(base as CFDictionary)
        var item = base
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    }
    private func remove(_ account: String) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service, kSecAttrAccount as String: account]
        SecItemDelete(q as CFDictionary)
    }
    private func pinDigest(_ pin: String, salt: Data) -> Data {
        var value = salt + Data(pin.utf8)
        for _ in 0..<120_000 { value = Data(SHA256.hash(data: value)) }
        return value
    }
    private func biometricContext() -> LAContext {
        let context = LAContext()
        context.localizedCancelTitle = "Use PIN"
        return context
    }

    @objc public func capability(_ call: CAPPluginCall) {
        let context = biometricContext()
        var error: NSError?
        let available = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        call.resolve([
            "available": available,
            "reason": error?.localizedDescription ?? "",
            "hasPin": keychainData(pinKey) != nil,
            "hasSession": keychainData(sessionKey) != nil,
            "biometricEnabled": defaults.bool(forKey: enabledKey)
        ])
    }
    @objc public func enrollPin(_ call: CAPPluginCall) {
        guard let pin = call.getString("pin"), pin.range(of: "^[0-9]{4}$", options: .regularExpression) != nil else {
            call.reject("PIN must contain exactly four digits."); return
        }
        var salt = Data(count: 16)
        let status = salt.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 16, $0.baseAddress!) }
        guard status == errSecSuccess else { call.reject("Could not create secure PIN salt."); return }
        do {
            let payload = salt + pinDigest(pin, salt: salt)
            try store(payload, account: pinKey)
            defaults.set(0, forKey: failuresKey); defaults.removeObject(forKey: lockKey)
            call.resolve(["saved": true])
        } catch { call.reject("Secure PIN enrollment failed.", nil, error) }
    }
    @objc public func verifyPin(_ call: CAPPluginCall) {
        guard let pin = call.getString("pin"), pin.range(of: "^[0-9]{4}$", options: .regularExpression) != nil else {
            call.reject("Enter your four-digit PIN."); return
        }
        if Date().timeIntervalSince1970 < defaults.double(forKey: lockKey) {
            call.reject("PIN is temporarily locked. Try again later."); return
        }
        guard let stored = keychainData(pinKey), stored.count == 48 else {
            call.reject("No PIN is enrolled on this device."); return
        }
        let salt = stored.prefix(16)
        let expected = stored.suffix(32)
        let actual = pinDigest(pin, salt: Data(salt))
        let ok = expected == actual
        if ok {
            defaults.set(0, forKey: failuresKey)
            defaults.set(Date().timeIntervalSince1970 + 60, forKey: grantKey)
        } else {
            let failures = defaults.integer(forKey: failuresKey) + 1
            defaults.set(failures, forKey: failuresKey)
            if failures >= 5 { defaults.set(Date().timeIntervalSince1970 + 900, forKey: lockKey) }
        }
        call.resolve(["verified": ok, "remainingAttempts": max(0, 5 - defaults.integer(forKey: failuresKey))])
    }
    @objc public func setBiometricEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        if enabled {
            let context = biometricContext()
            var error: NSError?
            guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) else {
                call.reject(error?.localizedDescription ?? "Face ID or Touch ID is unavailable."); return
            }
        }
        defaults.set(enabled, forKey: enabledKey)
        call.resolve(["enabled": enabled])
    }
    @objc public func authenticateBiometric(_ call: CAPPluginCall) {
        guard defaults.bool(forKey: enabledKey) else { call.reject("Biometric unlock has not been enabled."); return }
        let context = biometricContext()
        context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,
            localizedReason: "Verify your identity to unlock Campus Nexus") { success, error in
                DispatchQueue.main.async {
                    if success {
                        self.defaults.set(Date().timeIntervalSince1970 + 60, forKey: self.grantKey)
                        call.resolve(["authenticated": true])
                    } else {
                        call.reject(error?.localizedDescription ?? "Biometric authentication failed.")
                    }
                }
            }
    }
    @objc public func saveSession(_ call: CAPPluginCall) {
        let token = (call.getString("refreshToken") ?? call.getString("refresh_token") ?? call.getString("token") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty else { call.reject("A valid Supabase refresh token is required."); return }
        do { try store(Data(token.utf8), account: sessionKey); call.resolve(["saved": true]) }
        catch { call.reject("Could not securely store the session in Keychain.", nil, error) }
    }
    @objc public func getSavedSession(_ call: CAPPluginCall) {
        guard Date().timeIntervalSince1970 <= defaults.double(forKey: grantKey) else {
            call.reject("Verify your PIN or Face ID before restoring the saved session."); return
        }
        defaults.removeObject(forKey: grantKey)
        guard let data = keychainData(sessionKey), let token = String(data: data, encoding: .utf8), !token.isEmpty else {
            call.reject("No saved Campus Nexus session. Sign in with your password first."); return
        }
        call.resolve(["refreshToken": token])
    }
    @objc public func clearSession(_ call: CAPPluginCall) {
        remove(sessionKey); defaults.removeObject(forKey: grantKey); call.resolve(["cleared": true])
    }
    @objc public func clear(_ call: CAPPluginCall) {
        remove(sessionKey); remove(pinKey)
        defaults.removeObject(forKey: grantKey); defaults.removeObject(forKey: lockKey)
        defaults.removeObject(forKey: failuresKey); defaults.removeObject(forKey: enabledKey)
        call.resolve(["cleared": true])
    }
}
