import SwiftUI

/// Chooses what the next focus session counts toward.
struct ProjectPicker: View {
    /// Overrides the personal timer's selection, for shared sessions.
    var selection: String?? = nil
    var onPick: ((String?) -> Void)?
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var showsNew = false

    private var current: String? { selection ?? app.timer.selectedItemId }

    var body: some View {
        NavigationStack {
            List {
                row(nil)
                ForEach(app.projects.projects.filter { !$0.completed }) { project in
                    Section {
                        row(project)
                        ForEach(app.projects.tasks(in: project).filter { !$0.completed }) { row($0) }
                    }
                }
                if app.projects.isLoaded, app.projects.projects.isEmpty {
                    EmptyState(title: "No projects yet", message: "Create one to see where your time goes.").listRowBackground(Color.clear)
                }
            }
            .listSectionSpacing(12)
            .screenBackground()
            .navigationTitle("Focus on")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
                ToolbarItem(placement: .primaryAction) { Button("New project", systemImage: "plus") { showsNew = true } }
            }
            .sheet(isPresented: $showsNew) { ProjectEditor(project: nil) }
        }
        .presentationDetents([.medium, .large])
        .task { await app.projects.load() }
    }

    private func row(_ item: WorkItem?) -> some View {
        Button {
            if let onPick { onPick(item?.id) } else { app.timer.select(itemId: item?.id) }
            dismiss()
        } label: {
            HStack(spacing: 12) {
                if let item, item.parentId == nil {
                    Circle().fill(ProjectColor.color(item.color)).frame(width: 12, height: 12)
                } else if item != nil { Color.clear.frame(width: 12, height: 12) }
                Text(item?.title ?? String(localized: "No project")).foregroundStyle(Theme.ink).fontWeight(item?.parentId == nil ? .medium : .regular)
                Spacer()
                if current == item?.id { Image(systemName: "checkmark").foregroundStyle(Theme.tomato).fontWeight(.semibold) }
            }
            .contentShape(.rect)
        }
        .accessibilityAddTraits(current == item?.id ? .isSelected : [])
    }
}

struct ProjectsView: View {
    @Environment(AppModel.self) private var app
    @State private var showsNew = false

    var body: some View {
        let open = app.projects.projects.filter { !$0.completed }, done = app.projects.projects.filter(\.completed)
        List {
            Section { ForEach(open) { link($0) } }
            if !done.isEmpty { Section("Completed") { ForEach(done) { link($0) } } }
            if let error = app.projects.errorMessage {
                LoadFailure(message: error) { await app.projects.load() }.listRowBackground(Color.clear)
            } else if app.projects.isLoaded, app.projects.projects.isEmpty {
                EmptyState(title: "No projects yet", message: "Create one to see where your time goes.").listRowBackground(Color.clear)
            }
        }
        .screenBackground()
        .navigationTitle("Projects")
        .toolbar { Button("New project", systemImage: "plus") { showsNew = true } }
        .sheet(isPresented: $showsNew) { ProjectEditor(project: nil) }
        .refreshable { await app.projects.load() }
        .task { await app.projects.load() }
    }

    private func link(_ project: WorkItem) -> some View {
        let openTasks = app.projects.tasks(in: project).count { !$0.completed }
        return NavigationLink { ProjectDetailView(id: project.id) } label: {
            HStack(spacing: 14) {
                RoundedRectangle(cornerRadius: 3).fill(ProjectColor.color(project.color)).frame(width: 5, height: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(project.title).font(.body.weight(.medium)).foregroundStyle(project.completed ? Theme.muted : Theme.ink)
                    Text(openTasks == 0 ? String(localized: "No open tasks") : openTasks == 1 ? String(localized: "1 open task") : String(localized: "\(openTasks) open tasks"))
                        .font(.footnote).foregroundStyle(Theme.muted)
                }
                Spacer()
                Text((project.focusMinutes ?? 0).asDuration).font(.subheadline).monospacedDigit().foregroundStyle(Theme.muted)
            }
        }
    }
}

struct ProjectDetailView: View {
    let id: String
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var newTask = ""
    @State private var isAdding = false
    @State private var showsEditor = false
    @State private var confirmsDelete = false
    @State private var renaming: WorkItem?
    @State private var newTitle = ""
    @State private var error: String?
    @FocusState private var isTyping: Bool

    var body: some View {
        if let project = app.projects.item(id) { content(project) } else { Color.clear.screenBackground().onAppear { dismiss() } }
    }

    private func content(_ project: WorkItem) -> some View {
        let tasks = app.projects.tasks(in: project)
        return List {
            Section {
                VStack(alignment: .leading, spacing: 2) {
                    Text((project.focusMinutes ?? 0).asDuration).font(.system(size: 40, weight: .semibold, design: .rounded)).monospacedDigit()
                        .foregroundStyle(ProjectColor.color(project.color))
                    Text("Total focus time").font(.subheadline).foregroundStyle(Theme.muted)
                }
                .padding(.vertical, 4)
                .accessibilityElement(children: .combine)
            }
            Section("Tasks") {
                ForEach(tasks) { task in
                    HStack(spacing: 12) {
                        Button { attempt { try await app.projects.update(task, ["completed": !task.completed]) } } label: {
                            Image(systemName: task.completed ? "checkmark.circle.fill" : "circle").font(.title2)
                                .foregroundStyle(task.completed ? ProjectColor.color(project.color) : Theme.muted)
                                .contentTransition(.symbolEffect(.replace))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(task.completed ? "Mark as open" : "Mark as done")
                        Text(task.title).strikethrough(task.completed).foregroundStyle(task.completed ? Theme.muted : Theme.ink)
                        Spacer()
                        if let minutes = task.focusMinutes, minutes > 0 { Text(minutes.asDuration).font(.footnote).monospacedDigit().foregroundStyle(Theme.muted) }
                    }
                    .swipeActions {
                        Button("Delete", role: .destructive) { attempt { try await app.projects.delete(task) } }
                        Button("Rename") { newTitle = task.title; renaming = task }.tint(Theme.sky)
                    }
                    .sensoryFeedback(.success, trigger: task.completed) { $1 }
                }
                if !project.completed {
                    HStack(spacing: 12) {
                        Image(systemName: "plus").font(.title3).foregroundStyle(Theme.tomato).frame(width: 24)
                        TextField("Add a task", text: $newTask).focused($isTyping).submitLabel(.done).onSubmit(addTask).disabled(isAdding)
                    }
                }
            }
        }
        .screenBackground()
        .navigationTitle(project.title)
        .toolbar {
            Menu("Project options", systemImage: "ellipsis.circle") {
                Button("Edit", systemImage: "pencil") { showsEditor = true }
                Button(project.completed ? "Reopen" : "Mark as completed", systemImage: project.completed ? "arrow.uturn.backward" : "checkmark") {
                    attempt { try await app.projects.update(project, ["completed": !project.completed]) }
                }
                Button("Delete", systemImage: "trash", role: .destructive) { confirmsDelete = true }
            }
        }
        .sheet(isPresented: $showsEditor) { ProjectEditor(project: project) }
        .confirmationDialog("Delete “\(project.title)”?", isPresented: $confirmsDelete, titleVisibility: .visible) {
            Button("Delete project", role: .destructive) { attempt { try await app.projects.delete(project) } }
        } message: { Text("Its tasks are deleted too. Recorded focus time stays in your stats.") }
        .alert("Rename task", isPresented: Binding { renaming != nil } set: { if !$0 { renaming = nil } }) {
            TextField("Name", text: $newTitle)
            Button("Cancel", role: .cancel) {}
            Button("Save") {
                let title = newTitle.trimmingCharacters(in: .whitespaces)
                if let task = renaming, !title.isEmpty { attempt { try await app.projects.update(task, ["title": title]) } }
            }
        }
        .errorAlert($error)
    }

    private func addTask() {
        let title = newTask.trimmingCharacters(in: .whitespaces)
        guard !title.isEmpty, let project = app.projects.item(id) else { return }
        isAdding = true
        attempt {
            defer { isAdding = false }
            try await app.projects.createTask(title: title, in: project)
            newTask = ""
            isTyping = true
        }
    }

    private func attempt(_ action: @escaping () async throws -> Void) {
        Task { do { try await action() } catch { self.error = error.localizedDescription } }
    }
}

struct ProjectEditor: View {
    let project: WorkItem?
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var color: String?
    @State private var error: String?
    @FocusState private var isTyping: Bool

    private var trimmed: String { title.trimmingCharacters(in: .whitespaces) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 12) {
                        Circle().fill(ProjectColor.color(color)).frame(width: 14, height: 14)
                        TextField("Project name", text: $title).focused($isTyping)
                    }
                }
                Section("Color") {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 44), spacing: 6)], spacing: 6) {
                        swatch(nil)
                        ForEach(ProjectColor.allCases) { swatch($0) }
                    }
                    .padding(.vertical, 6)
                }
            }
            .screenBackground()
            .navigationTitle(project == nil ? "New project" : "Edit project")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { AsyncButton(action: save) { Text("Save").bold() }.disabled(trimmed.isEmpty) }
            }
            .errorAlert($error)
        }
        .presentationDetents([.medium, .large])
        .onAppear {
            title = project?.title ?? ""
            color = project?.color
            isTyping = project == nil
        }
    }

    private func swatch(_ option: ProjectColor?) -> some View {
        Button { color = option?.rawValue } label: {
            Circle().fill(option?.color ?? Theme.muted).frame(width: 30, height: 30)
                .overlay { if color == option?.rawValue { Image(systemName: "checkmark").font(.footnote.bold()).foregroundStyle(Theme.surface) } }
                .frame(width: 44, height: 44).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(option?.rawValue.capitalized ?? String(localized: "No color"))
        .accessibilityAddTraits(color == option?.rawValue ? .isSelected : [])
    }

    private func save() async {
        do {
            if let project {
                try await app.projects.update(project, ["title": trimmed, "color": color ?? NSNull()])
            } else {
                try await app.projects.create(title: trimmed, color: color)
            }
            dismiss()
        } catch { self.error = error.localizedDescription }
    }
}
