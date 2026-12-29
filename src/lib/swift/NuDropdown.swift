import SwiftUI

public struct NuDropdown<Content: View>: View {
    private let label: String
    private let content: Content

    public init(_ label: String, @ViewBuilder content: () -> Content) {
        self.label = label
        self.content = content()
    }

    public var body: some View {
        Menu {
            content
        } label: {
            HStack(spacing: 8) {
                Text(label)
                Image(systemName: "chevron.down").font(.caption).accessibilityHidden(true)
            }
            .foregroundColor(Nu.inkSoft)
            .padding(.horizontal, 12)
            .frame(minHeight: 44)
            .overlay(RoundedRectangle(cornerRadius: Nu.radiusControl).stroke(Nu.inkSoft.opacity(0.16)))
        }
    }
}
