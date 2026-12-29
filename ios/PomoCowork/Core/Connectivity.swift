import Network

/// Reports when the phone gets a connection back.
final class Connectivity {
    private let monitor = NWPathMonitor()
    private var isOnline: Bool?

    func start(onReconnect: @escaping @MainActor @Sendable () -> Void) {
        monitor.pathUpdateHandler = { [weak self] path in
            let isOnline = path.status == .satisfied
            Task { @MainActor in
                guard let self else { return }
                let wasOffline = self.isOnline == false
                self.isOnline = isOnline
                if isOnline, wasOffline { onReconnect() }
            }
        }
        monitor.start(queue: .main)
    }
}
