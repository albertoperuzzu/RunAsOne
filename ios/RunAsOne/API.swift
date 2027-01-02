import Foundation
import Security

enum APIError: LocalizedError {
    case signedOut
    case wrongCredentials
    case rejected(Int)
    case server(Int)

    var errorDescription: String? {
        switch self {
        case .signedOut: "Sessione scaduta. Accedi di nuovo."
        case .wrongCredentials: "Email o password sbagliate."
        case .rejected(let code): "Il server ha rifiutato una corsa (errore \(code))."
        case .server(let code): "RunAsOne non risponde (errore \(code)). Riprovo da solo più tardi."
        }
    }
}

/// Stesse chiamate del sito: token di accesso breve e cookie di refresh da 30 giorni, che si
/// rinnova a ogni uso. Il cookie sta nel Portachiavi, non nell'archivio cookie di iOS.
@MainActor
final class API {
    static let site = URL(string: "https://run-as-one-puce.vercel.app")!

    private let base: URL = {
        #if DEBUG
        if let url = ProcessInfo.processInfo.environment["RUNASONE_API"].flatMap(URL.init) { return url }
        #endif
        return API.site.appending(path: "api")
    }()

    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.timeoutIntervalForRequest = 60
        return URLSession(configuration: config)
    }()

    private var access: (token: String, since: Date)?

    func login(email: String, password: String) async throws {
        var request = URLRequest(url: base.appending(path: "login"))
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("username=\(Self.formEncode(email))&password=\(Self.formEncode(password))".utf8)
        let (data, response) = try await send(request)
        if [400, 401, 422].contains(response.statusCode) { throw APIError.wrongCredentials }
        guard response.statusCode == 200 else { throw APIError.server(response.statusCode) }
        struct Reply: Decodable { let access_token: String }
        let token = try JSONDecoder().decode(Reply.self, from: data).access_token
        guard try storeCookie(response) else { throw APIError.server(response.statusCode) }
        access = (token, Date())
    }

    func logout() {
        access = nil
        Keychain.delete()
    }

    /// Rinnova token e cookie. Lancia `signedOut` solo se la sessione non vale davvero più.
    func renew() async throws {
        if let access, Date().timeIntervalSince(access.since) < 600 { return }
        guard let cookie = try Keychain.read() else { throw APIError.signedOut }
        var request = URLRequest(url: base.appending(path: "me"))
        request.setValue("refresh_token=\(cookie)", forHTTPHeaderField: "Cookie")
        let (data, response) = try await send(request)
        if [401, 404].contains(response.statusCode) { throw APIError.signedOut }
        guard response.statusCode == 200 else { throw APIError.server(response.statusCode) }
        struct Reply: Decodable { let new_access_token: String }
        let token = try JSONDecoder().decode(Reply.self, from: data).new_access_token
        // Uscita premuta mentre la risposta era in viaggio: non riaprire la sessione.
        guard try Keychain.read() != nil else { throw APIError.signedOut }
        _ = try storeCookie(response)
        access = (token, Date())
    }

    func upload(_ workout: WorkoutPayload) async throws {
        try await renew()
        guard let access else { throw APIError.signedOut }
        var request = URLRequest(url: base.appending(path: "apple_health/workouts"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(access.token)", forHTTPHeaderField: "Authorization")
        request.httpBody = try await workout.encoded()
        let (_, response) = try await send(request)
        switch response.statusCode {
        case 200: return
        case 401:
            self.access = nil
            throw APIError.server(401)
        case 400, 413, 422: throw APIError.rejected(response.statusCode)
        default: throw APIError.server(response.statusCode)
        }
    }

    private func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http)
    }

    private func storeCookie(_ response: HTTPURLResponse) throws -> Bool {
        guard let header = response.value(forHTTPHeaderField: "Set-Cookie"), let url = response.url,
              let cookie = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": header], for: url)
                .first(where: { $0.name == "refresh_token" }), !cookie.value.isEmpty
        else { return false }
        try Keychain.write(cookie.value)
        return true
    }

    private static func formEncode(_ text: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return text.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
    }
}

/// Leggibile anche a schermo bloccato (dopo il primo sblocco), mai copiato su altri dispositivi.
enum Keychain {
    struct Failure: LocalizedError {
        let status: OSStatus
        var errorDescription: String? { "Portachiavi non disponibile (\(status))." }
    }

    private static let item: [CFString: Any] = [
        kSecClass: kSecClassGenericPassword,
        kSecAttrService: "app.runasone.ios",
        kSecAttrAccount: "refresh_token",
    ]

    static func read() throws -> String? {
        var query = item
        query[kSecReturnData] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw Failure(status: status) }
        return String(decoding: data, as: UTF8.self)
    }

    static func write(_ value: String) throws {
        let values: [CFString: Any] = [
            kSecValueData: Data(value.utf8),
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        var status = SecItemUpdate(item as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(item.merging(values) { $1 } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw Failure(status: status) }
    }

    static func delete() {
        SecItemDelete(item as CFDictionary)
    }
}
