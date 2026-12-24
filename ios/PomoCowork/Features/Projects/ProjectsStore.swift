import SwiftUI

@Observable
final class ProjectsStore {
    private(set) var items: [WorkItem] = []
    private(set) var isLoaded = false
    var errorMessage: String?
    @ObservationIgnored private unowned let app: AppModel
    @ObservationIgnored private var revision = 0

    init(app: AppModel) { self.app = app }

    var projects: [WorkItem] { sorted(items.filter { $0.parentId == nil }) }
    func tasks(in project: WorkItem) -> [WorkItem] { sorted(items.filter { $0.parentId == project.id }) }
    func item(_ id: String?) -> WorkItem? { id.flatMap { id in items.first { $0.id == id } } }
    func project(of item: WorkItem) -> WorkItem { self.item(item.parentId) ?? item }

    /// Open work first, most recently worked on at the top.
    private func sorted(_ list: [WorkItem]) -> [WorkItem] {
        list.sorted {
            if $0.completed != $1.completed { return !$0.completed }
            return ($0.lastWorkedAt ?? $0.createdAt ?? .distantPast) > ($1.lastWorkedAt ?? $1.createdAt ?? .distantPast)
        }
    }

    func load() async {
        let started = revision
        do {
            let loaded: [WorkItem] = try await app.api.get("/api/tasks")
            guard started == revision else { return }
            items = loaded
            isLoaded = true
            errorMessage = nil
            app.timer.validateSelection(in: items)
        } catch {
            if !error.isCancellation, !isLoaded { errorMessage = error.localizedDescription }
        }
    }

    func create(title: String, color: String?) async throws {
        let created: WorkItem = try await app.api.post("/api/tasks", ["title": title, "color": color ?? NSNull()])
        insert(created)
    }

    func createTask(title: String, in project: WorkItem) async throws {
        let created: WorkItem = try await app.api.post("/api/tasks", ["title": title, "parentId": project.id])
        insert(created)
    }

    func update(_ item: WorkItem, _ changes: [String: Any]) async throws {
        var saved: WorkItem = try await app.api.put("/api/tasks/\(item.id)", changes)
        revision += 1
        // The write returns the bare record, without time totals.
        saved.focusMinutes = item.focusMinutes
        saved.lastWorkedAt = item.lastWorkedAt
        if let index = items.firstIndex(where: { $0.id == item.id }) { items[index] = saved }
        app.timer.validateSelection(in: items)
    }

    func delete(_ item: WorkItem) async throws {
        try await app.api.delete("/api/tasks/\(item.id)")
        revision += 1
        items.removeAll { $0.id == item.id || $0.parentId == item.id }
        app.timer.validateSelection(in: items)
    }

    private func insert(_ item: WorkItem) {
        revision += 1
        items.append(item)
    }

    func reset() {
        revision += 1
        items = []
        isLoaded = false
        errorMessage = nil
    }
}
