import SwiftUI

public struct NuCard<Content: View, Actions: View>: View {
    private let title: String?
    private let actions: Actions
    private let content: Content

    public init(title: String? = nil, @ViewBuilder actions: () -> Actions, @ViewBuilder content: () -> Content) {
        self.title = title
        self.actions = actions()
        self.content = content()
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if title != nil || Actions.self != EmptyView.self {
                HStack(spacing: 16) {
                    if let title {
                        Text(title)
                            .textCase(.uppercase)
                            .font(.system(size: 11, design: .monospaced))
                            .tracking(1.5)
                            .foregroundColor(Nu.inkSoft)
                            .accessibilityAddTraits(.isHeader)
                    }
                    Spacer()
                    actions
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 16)
                Nu.line.frame(height: 1)
            }
            content
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 24)
                .padding(.vertical, 20)
        }
        .foregroundColor(Nu.ink)
        .nuSurface()
    }
}

extension NuCard where Actions == EmptyView {
    public init(title: String? = nil, @ViewBuilder content: () -> Content) {
        self.init(title: title, actions: { EmptyView() }, content: content)
    }
}
