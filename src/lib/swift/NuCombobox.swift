import SwiftUI

public struct NuOption: Identifiable, Hashable {
    public let value: String
    public let label: String
    /// Options with the same group are listed together under its name.
    public let group: String?
    public var id: String { value }

    public init(value: String, label: String, group: String? = nil) {
        self.value = value
        self.label = label
        self.group = group
    }
}

/// A select with a search box, shown in a sheet.
public struct NuCombobox: View {
    private let options: [NuOption]
    @Binding private var value: String
    private let placeholder: String
    private let search: String
    private let empty: String
    @State private var open = false
    @State private var query = ""

    public init(options: [NuOption], value: Binding<String>, placeholder: String = "Pilih", search: String = "Cari…", empty: String = "Tidak ditemukan") {
        self.options = options
        self._value = value
        self.placeholder = placeholder
        self.search = search
        self.empty = empty
    }

    /// Matching options by group, in the order each group first appears; the search also matches group names.
    private var groups: [(name: String, options: [NuOption])] {
        let words = query.trimmingCharacters(in: .whitespaces).lowercased()
        var result: [(name: String, options: [NuOption])] = []
        for option in options where words.isEmpty || "\(option.label) \(option.group ?? "")".lowercased().contains(words) {
            let name = option.group ?? ""
            if let index = result.firstIndex(where: { $0.name == name }) {
                result[index].options.append(option)
            } else {
                result.append((name, [option]))
            }
        }
        return result
    }

    public var body: some View {
        let selected = options.first { $0.value == value }
        Button {
            query = ""
            open = true
        } label: {
            HStack {
                Text(selected?.label ?? placeholder)
                    .foregroundColor(selected == nil ? Nu.faint : Nu.ink)
                    .lineLimit(1)
                Spacer()
                Image(systemName: "chevron.down").foregroundColor(Nu.muted)
            }
            .font(.system(size: 16))
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .nuSurface(radius: Nu.radiusControl)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .sheet(isPresented: $open) { panel }
    }

    private var panel: some View {
        VStack(spacing: 0) {
            HStack {
                TextField(search, text: $query)
                    .textFieldStyle(.roundedBorder)
                    .accessibilityLabel(search)
                Button("Tutup") { open = false }.foregroundColor(Nu.brand600)
            }
            .padding(16)
            List {
                ForEach(groups, id: \.name) { group in
                    Section {
                        ForEach(group.options) { option in row(option) }
                    } header: {
                        if !group.name.isEmpty { Text(group.name) }
                    }
                }
                if groups.isEmpty { Text(empty).foregroundColor(Nu.muted) }
            }
        }
        .frame(minWidth: 280, minHeight: 360)
    }

    private func row(_ option: NuOption) -> some View {
        Button {
            value = option.value
            open = false
        } label: {
            HStack {
                Text(option.label)
                Spacer()
                if option.value == value { Image(systemName: "checkmark").foregroundColor(Nu.brand800) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(option.value == value ? .isSelected : [])
    }
}
