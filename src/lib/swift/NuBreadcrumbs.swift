import SwiftUI

public struct NuBreadcrumbs: View {
    private let items: [String]
    private let onSelect: (Int) -> Void

    public init(items: [String], onSelect: @escaping (Int) -> Void) {
        self.items = items
        self.onSelect = onSelect
    }

    public var body: some View {
        if !items.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(items.indices, id: \.self) { index in
                        if index > 0 {
                            Image(systemName: "chevron.forward")
                                .font(.caption)
                                .foregroundColor(Nu.muted)
                                .accessibilityHidden(true)
                        }
                        if index == items.count - 1 {
                            Text(items[index])
                                .fontWeight(.semibold)
                                .foregroundColor(Nu.ink)
                                .accessibilityAddTraits(.isSelected)
                        } else {
                            Button { onSelect(index) } label: {
                                Text(items[index])
                                    .foregroundColor(Nu.brand800)
                                    .frame(minWidth: 44, minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .font(.subheadline)
            }
        }
    }
}
