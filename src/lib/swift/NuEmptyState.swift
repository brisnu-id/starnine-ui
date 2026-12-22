import SwiftUI

public struct NuEmptyState<Actions: View>: View {
    private let title: String
    private let description: String?
    private let actions: Actions

    public init(title: String, description: String? = nil, @ViewBuilder actions: () -> Actions) {
        self.title = title
        self.description = description
        self.actions = actions()
    }

    public var body: some View {
        VStack(spacing: 4) {
            Text(title)
                .font(.system(size: 16, weight: .semibold))
                .foregroundColor(Nu.ink)
            if let description {
                Text(description)
                    .font(.system(size: 14))
                    .foregroundColor(Nu.muted)
            }
            if Actions.self != EmptyView.self {
                HStack(spacing: 8) { actions }.padding(.top, 12)
            }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
        .padding(.vertical, 56)
    }
}

extension NuEmptyState where Actions == EmptyView {
    public init(title: String, description: String? = nil) {
        self.init(title: title, description: description) { EmptyView() }
    }
}
