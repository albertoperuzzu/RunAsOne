#if DEBUG
import CoreLocation
import HealthKit

/// Solo per le prove sul simulatore: scrive in Salute una corsa finta di 20 minuti con una pausa.
/// Non entra nella versione che si distribuisce.
enum DebugSeed {
    static let enabled = ProcessInfo.processInfo.environment["RUNASONE_SEED"] != nil

    static func run(_ store: HKHealthStore) async throws {
        let quantities: [HKQuantityTypeIdentifier: (HKUnit, Double)] = [
            .heartRate: (.count().unitDivided(by: .minute()), 150),
            .runningSpeed: (.meter().unitDivided(by: .second()), 3),
            .runningPower: (.watt(), 240),
            .distanceWalkingRunning: (.meter(), 15),
            .stepCount: (.count(), 14),
        ]
        let share: Set<HKSampleType> = Set(quantities.keys.map { HKQuantityType($0) })
            .union([HKObjectType.workoutType(), Health.route])
        try await store.requestAuthorization(toShare: share, read: Health.readTypes)

        let start = Date(timeIntervalSinceNow: -7200), config = HKWorkoutConfiguration()
        config.activityType = .running
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
        try await builder.beginCollection(at: start)
        let moving = stride(from: 0.0, to: 1200, by: 5).filter { !(300..<600).contains($0) }
        try await builder.addSamples(quantities.flatMap { id, value in
            moving.map {
                HKQuantitySample(type: HKQuantityType(id), quantity: HKQuantity(unit: value.0, doubleValue: value.1),
                                 start: start + $0, end: start + $0 + 5)
            }
        })
        try await builder.addWorkoutEvents([
            HKWorkoutEvent(type: .pause, dateInterval: DateInterval(start: start + 300, duration: 0), metadata: nil),
            HKWorkoutEvent(type: .resume, dateInterval: DateInterval(start: start + 600, duration: 0), metadata: nil),
        ])
        try await builder.addMetadata([HKMetadataKeyElevationAscended: HKQuantity(unit: .meter(), doubleValue: 42)])
        try await builder.endCollection(at: start + 1200)
        guard let workout = try await builder.finishWorkout() else { return }
        let route = HKWorkoutRouteBuilder(healthStore: store, device: .local())
        try await route.insertRouteData(moving.map {
            CLLocation(coordinate: .init(latitude: 45.07 + $0 / 50_000, longitude: 7.68 + sin($0 / 200) / 500),
                       altitude: 240 + $0 / 100, horizontalAccuracy: 5, verticalAccuracy: 5, timestamp: start + $0)
        })
        _ = try await route.finishRoute(with: workout, metadata: nil)
    }
}
#endif
