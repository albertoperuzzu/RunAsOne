import CoreLocation
import HealthKit

/// Quello che riceve il server (app/apple_health.py). Tempi in secondi dall'inizio, pause comprese.
struct WorkoutPayload: Encodable, Sendable {
    struct Samples: Encodable { var t: [Double] = [], v: [Double] = [] }
    struct Amounts: Encodable { var start: [Double] = [], end: [Double] = [], v: [Double] = [] }
    struct Route: Encodable { var t: [Double] = [], lat: [Double] = [], lng: [Double] = [], alt: [Double] = [] }

    let uuid: String
    let type: String
    let start: String
    let end: String
    let origin: String
    let duration: Double
    let distance: Double
    let elevation: Double?
    let avg_hr: Double?
    let max_hr: Double?
    let pauses: [[Double]]
    let route: Route
    let heart_rate: Samples
    let speed: Samples
    let power: Samples
    let meters: Amounts
    let steps: Amounts

    /// Cresce quando l'orologio consegna altri dati della stessa corsa.
    var size: Int {
        route.t.count + heart_rate.t.count + speed.t.count + power.t.count + meters.v.count + steps.v.count
    }

    nonisolated func encoded() async throws -> Data { try JSONEncoder().encode(self) }
}

/// Lettura da Salute. Sola lettura: l'app non scrive nulla.
struct Health: Sendable {
    let store = HKHealthStore()

    static let route = HKSeriesType.workoutRoute()
    static let readTypes: Set<HKObjectType> = [
        HKObjectType.workoutType(), route,
        HKQuantityType(.heartRate), HKQuantityType(.runningSpeed), HKQuantityType(.runningPower),
        HKQuantityType(.distanceWalkingRunning), HKQuantityType(.stepCount),
    ]
    /// Il percorso può arrivare dopo la corsa: si osservano entrambi.
    static let observedTypes: [HKSampleType] = [HKObjectType.workoutType(), route]

    private static let maxRoutePoints = 15_000  // oltre, il server scarterebbe la richiesta per peso
    private static let bpm = HKUnit.count().unitDivided(by: .minute())
    private static let metersPerSecond = HKUnit.meter().unitDivided(by: .second())

    func requestAccess() async throws {
        #if DEBUG
        if DebugSeed.enabled { return try await DebugSeed.run(store) }
        #endif
        try await store.requestAuthorization(toShare: [], read: Self.readTypes)
    }

    /// Corse ed escursioni, dalla più recente.
    func workouts() async throws -> [HKWorkout] {
        let kinds = NSCompoundPredicate(orPredicateWithSubpredicates: [
            HKQuery.predicateForWorkouts(with: .running), HKQuery.predicateForWorkouts(with: .hiking),
        ])
        return try await HKSampleQueryDescriptor(
            predicates: [.workout(kinds)], sortDescriptors: [SortDescriptor(\.startDate, order: .reverse)]
        ).result(for: store).filter { $0.duration >= 60 }
    }

    func payload(for workout: HKWorkout) async throws -> WorkoutPayload {
        let heartRate = try await samples(.heartRate, Self.bpm, in: workout)
        let meters = try await amounts(.distanceWalkingRunning, .meter(), in: workout)
        let heart = workout.statistics(for: HKQuantityType(.heartRate))
        let total = workout.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter())
        var average = heart?.averageQuantity()?.doubleValue(for: Self.bpm)
        if average == nil, !heartRate.v.isEmpty { average = heartRate.v.reduce(0, +) / Double(heartRate.v.count) }

        let iso = ISO8601DateFormatter()
        iso.timeZone = (workout.metadata?[HKMetadataKeyTimeZone] as? String).flatMap { TimeZone(identifier: $0) } ?? .current

        return WorkoutPayload(
            uuid: workout.uuid.uuidString,
            type: workout.workoutActivityType == .hiking ? "hiking" : "running",
            start: iso.string(from: workout.startDate),
            end: iso.string(from: workout.endDate),
            origin: workout.sourceRevision.source.bundleIdentifier,
            duration: workout.duration,
            distance: total ?? meters.v.reduce(0, +),
            elevation: (workout.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity)?.doubleValue(for: .meter()),
            avg_hr: average?.rounded(to: 1),
            max_hr: heart?.maximumQuantity()?.doubleValue(for: Self.bpm) ?? heartRate.v.max(),
            pauses: pauses(of: workout),
            route: try await route(of: workout),
            heart_rate: heartRate,
            speed: try await samples(.runningSpeed, Self.metersPerSecond, in: workout),
            power: try await samples(.runningPower, .watt(), in: workout),
            meters: meters,
            steps: try await amounts(.stepCount, .count(), in: workout)
        )
    }

    private typealias Reading = (start: Double, end: Double, value: Double)

    /// Campioni collegati alla corsa. Se chi l'ha registrata non li ha collegati, si prendono quelli
    /// dello stesso orario da una sola fonte: sommare iPhone e Apple Watch raddoppierebbe metri e passi.
    private func readings(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, in workout: HKWorkout) async throws -> [Reading] {
        let type = HKQuantityType(id)
        let linked = try await readings(type, unit, HKQuery.predicateForObjects(from: workout), from: workout.startDate)
        if !linked.isEmpty { return linked }

        let sameTime = HKQuery.predicateForSamples(withStart: workout.startDate, end: workout.endDate, options: .strictStartDate)
        let sources = try await HKSourceQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: sameTime)
        ).result(for: store)
        var best: [Reading] = []
        for source in sources {
            let both = NSCompoundPredicate(andPredicateWithSubpredicates: [
                sameTime, HKQuery.predicateForObjects(from: [source]),
            ])
            let found = try await readings(type, unit, both, from: workout.startDate)
            if source == workout.sourceRevision.source, !found.isEmpty { return found }
            if found.count > best.count { best = found }
        }
        return best
    }

    /// Apre anche i campioni che Salute compatta in un unico blocco.
    private func readings(_ type: HKQuantityType, _ unit: HKUnit, _ predicate: NSPredicate, from start: Date) async throws -> [Reading] {
        var found: [Reading] = []
        let query = HKQuantitySeriesSampleQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: predicate), options: .orderByQuantitySampleStartDate
        )
        for try await item in query.results(for: store) {
            found.append((
                max(0, item.dateInterval.start.timeIntervalSince(start)).rounded(to: 1),
                max(0, item.dateInterval.end.timeIntervalSince(start)).rounded(to: 1),
                item.quantity.doubleValue(for: unit).rounded(to: 2)
            ))
        }
        return found
    }

    private func samples(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, in workout: HKWorkout) async throws -> WorkoutPayload.Samples {
        let found = try await readings(id, unit, in: workout)
        return .init(t: found.map { (($0.start + $0.end) / 2).rounded(to: 1) }, v: found.map(\.value))
    }

    private func amounts(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, in workout: HKWorkout) async throws -> WorkoutPayload.Amounts {
        let found = try await readings(id, unit, in: workout)
        return .init(start: found.map(\.start), end: found.map(\.end), v: found.map(\.value))
    }

    private func route(of workout: HKWorkout) async throws -> WorkoutPayload.Route {
        let routes = try await HKSampleQueryDescriptor(
            predicates: [.sample(type: Self.route, predicate: HKQuery.predicateForObjects(from: workout))], sortDescriptors: []
        ).result(for: store).compactMap { $0 as? HKWorkoutRoute }
        var points: [CLLocation] = []
        for route in routes {
            for try await point in HKWorkoutRouteQueryDescriptor(route).results(for: store)
            where point.horizontalAccuracy >= 0 && point.horizontalAccuracy <= 50 {
                points.append(point)
            }
        }
        points.sort { $0.timestamp < $1.timestamp }
        let every = max(1, (points.count + Self.maxRoutePoints - 1) / Self.maxRoutePoints)
        var out = WorkoutPayload.Route()
        for index in stride(from: 0, to: points.count, by: every) {
            let point = points[index]
            out.t.append(max(0, point.timestamp.timeIntervalSince(workout.startDate)).rounded(to: 1))
            out.lat.append(point.coordinate.latitude.rounded(to: 6))
            out.lng.append(point.coordinate.longitude.rounded(to: 6))
            out.alt.append(point.altitude.rounded(to: 1))
        }
        return out
    }

    private func pauses(of workout: HKWorkout) -> [[Double]] {
        var found: [[Double]] = [], since: Double?
        for event in (workout.workoutEvents ?? []).sorted(by: { $0.dateInterval.start < $1.dateInterval.start }) {
            let time = max(0, event.dateInterval.start.timeIntervalSince(workout.startDate)).rounded(to: 1)
            switch event.type {
            case .pause, .motionPaused: since = since ?? time
            case .resume, .motionResumed:
                if let start = since { found.append([start, time]) }
                since = nil
            default: break
            }
        }
        if let since { found.append([since, workout.endDate.timeIntervalSince(workout.startDate)]) }
        return found
    }
}

extension Double {
    func rounded(to digits: Int) -> Double {
        let factor = pow(10, Double(digits))
        return (self * factor).rounded() / factor
    }
}
