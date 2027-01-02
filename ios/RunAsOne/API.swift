import Foundation
import Security

enum APIError: LocalizedError {
    case signedOut
    case wrongCredentials
    case rejected(Int)
    case server(Int)
    /// Spiegazione scritta dal server per chi usa l'app.
    case explained(String)

    var errorDescription: String? {
        switch self {
        case .signedOut: "Sessione scaduta. Accedi di nuovo."
        case .wrongCredentials: "Email o password sbagliate."
        case .rejected(let code): "Il server ha rifiutato una corsa (errore \(code))."
        case .server(let code): "RunAsOne non risponde (errore \(code)). Riprova tra poco."
        case .explained(let text): text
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
    private var renewing: Task<Profile?, Error>?

    struct Profile: Codable, Equatable { let userId: Int; let nickname: String?; var garmin: Bool? }

    /// Accede e restituisce chi è entrato.
    func login(email: String, password: String) async throws -> Profile {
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
        guard let profile = try await renew(force: true) else { throw APIError.server(200) }
        return profile
    }

    func logout() {
        access = nil
        Keychain.delete()
    }

    /// Rinnova token e cookie. Lancia `signedOut` solo se la sessione non vale davvero più.
    /// Restituisce il profilo quando ha davvero chiamato il server.
    @discardableResult
    func renew(force: Bool = false) async throws -> Profile? {
        // Più chiamate insieme: il token si rinnova una volta sola
        if let renewing { return try await renewing.value }
        if !force, let access, Date().timeIntervalSince(access.since) < 600 { return nil }
        let task = Task { try await askProfile() }
        renewing = task
        defer { renewing = nil }
        return try await task.value
    }

    private func askProfile() async throws -> Profile? {
        guard let cookie = try Keychain.read() else { throw APIError.signedOut }
        var request = URLRequest(url: base.appending(path: "me"))
        request.setValue("refresh_token=\(cookie)", forHTTPHeaderField: "Cookie")
        let (data, response) = try await send(request)
        if [401, 404].contains(response.statusCode) { throw APIError.signedOut }
        guard response.statusCode == 200 else { throw APIError.server(response.statusCode) }
        struct Reply: Decodable { let new_access_token: String; let user_id: Int; let nickname: String?; let garmin_connected: Bool? }
        let reply = try JSONDecoder().decode(Reply.self, from: data)
        // Uscita premuta mentre la risposta era in viaggio: non riaprire la sessione.
        guard try Keychain.read() != nil else { throw APIError.signedOut }
        _ = try storeCookie(response)
        access = (reply.new_access_token, Date())
        return Profile(userId: reply.user_id, nickname: reply.nickname, garmin: reply.garmin_connected)
    }

    /// Cosa ne ha fatto il server: salvata, aggiornata, oppure scartata perché c'era già da un'altra fonte.
    enum Outcome: String, Codable { case imported, updated, skipped }

    func upload(_ workout: WorkoutPayload) async throws -> Outcome {
        var request = URLRequest(url: base.appending(path: "apple_health/workouts"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try await workout.encoded()
        let (data, status) = try await authorized(request)
        switch status {
        case 200:
            struct Reply: Decodable { let result: Outcome }
            return try JSONDecoder().decode(Reply.self, from: data).result
        case 400, 413, 422: throw APIError.rejected(status)
        default: throw APIError.server(status)
        }
    }

    enum Body {
        case none
        case json([String: Any?])
        case fields([(String, String)])
        case form(Form)
    }

    /// Ogni altra chiamata del sito: squadre, calendario, percorsi, notifiche, profilo.
    /// Il percorso si attacca così com'è, perché per il server la barra finale conta.
    func call(_ method: String = "GET", _ path: String, _ body: Body = .none) async throws -> Data {
        var request = URLRequest(url: URL(string: base.absoluteString + "/" + path)!)
        request.httpMethod = method
        switch body {
        case .none: break
        case .json(let values):
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: values.mapValues { $0 ?? NSNull() })
        case .fields(let values):
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data(values.map { "\(Self.formEncode($0))=\(Self.formEncode($1))" }.joined(separator: "&").utf8)
        case .form(let form):
            request.setValue("multipart/form-data; boundary=\(form.boundary)", forHTTPHeaderField: "Content-Type")
            request.httpBody = form.data
        }
        let (data, status) = try await authorized(request)
        guard (200..<300).contains(status) else { throw Self.failure(data, status) }
        return data
    }

    func register(name: String, email: String, password: String) async throws {
        var request = URLRequest(url: base.appending(path: "register"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["name": name, "email": email, "password": password])
        let (data, response) = try await send(request)
        guard response.statusCode == 200 else { throw Self.failure(data, response.statusCode) }
    }

    private static func failure(_ data: Data, _ status: Int) -> APIError {
        struct Reply: Decodable { let detail: String }
        if status < 500, let text = (try? JSONDecoder().decode(Reply.self, from: data))?.detail { return .explained(text) }
        return .server(status)
    }

    /// File caricato: Cloudinary, /uploads o file statico del sito. Nil per la foto di partenza.
    func file(_ path: String?) -> URL? {
        guard let path, !path.isEmpty, !path.contains("default_user_img") else { return nil }
        if path.hasPrefix("http") { return URL(string: path) }
        if path.hasPrefix("/uploads/") { return URL(string: base.absoluteString + path) }
        return path.hasPrefix("/") ? URL(string: path, relativeTo: Self.site)?.absoluteURL : URL(string: base.absoluteString + "/uploads/" + path)
    }

    /// Per aprire una pagina del sito già con l'accesso fatto.
    func webCookie() -> HTTPCookie? {
        guard let value = try? Keychain.read() else { return nil }
        return HTTPCookie(properties: [
            .name: "refresh_token", .value: value, .domain: Self.site.host()!, .path: "/", .secure: "TRUE",
            .expires: Date(timeIntervalSinceNow: 30 * 86400), .init("HttpOnly"): "TRUE",
        ])
    }

    /// Aggiunge il token. Se il server lo rifiuta ne prende uno nuovo e riprova una volta.
    private func authorized(_ request: URLRequest) async throws -> (Data, Int) {
        var request = request
        for attempt in 0..<2 {
            try await renew(force: attempt > 0)
            guard let access else { throw APIError.signedOut }
            request.setValue("Bearer \(access.token)", forHTTPHeaderField: "Authorization")
            let (data, response) = try await send(request)
            if response.statusCode != 401 { return (data, response.statusCode) }
        }
        throw APIError.signedOut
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

/// Modulo con file, come lo manda un browser.
struct Form {
    let boundary = "runasone-" + UUID().uuidString
    private var body = Data()

    /// I campi vuoti non partono: per il server vuol dire "non indicato".
    mutating func add(_ name: String, _ value: String?) {
        guard let value = value?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else { return }
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
    }
    mutating func add(_ name: String, file: Data?, as filename: String, type: String) {
        guard let file else { return }
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"; filename=\"\(filename)\"\r\nContent-Type: \(type)\r\n\r\n".utf8))
        body.append(file)
        body.append(Data("\r\n".utf8))
    }
    var data: Data { body + Data("--\(boundary)--\r\n".utf8) }
}
