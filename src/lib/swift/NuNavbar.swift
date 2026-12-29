import SwiftUI

public struct NuNavbar: View {
    private let brand: String
    private let items: [String]
    @Binding private var current: String

    public init(brand: String, items: [String], current: Binding<String>) {
        self.brand = brand
        self.items = items
        self._current = current
    }

    public var body: some View {
        HStack(spacing: 16) {
            Text(brand).font(.headline).foregroundColor(Nu.ink)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 2) {
                    ForEach(items, id: \.self) { item in
                        Button { current = item } label: {
                            Text(item)
                                .foregroundColor(item == current ? Nu.brand800 : Nu.inkSoft)
                                .frame(minHeight: 44)
                                .padding(.horizontal, 12)
                                .background(RoundedRectangle(cornerRadius: Nu.radiusControl).fill(item == current ? Nu.brand50 : .clear))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(item == current ? .isSelected : [])
                    }
                }
            }
        }
        .padding(.horizontal, 16)
    }
}
