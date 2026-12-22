import SwiftUI

public struct NuPageHeader<Actions: View>: View {
    private let title: String
    private let eyebrow: String?
    private let description: String?
    private let actions: Actions

    public init(title: String, eyebrow: String? = nil, description: String? = nil, @ViewBuilder actions: () -> Actions) {
        self.title = title
        self.eyebrow = eyebrow
        self.description = description
        self.actions = actions()
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let eyebrow {
                Text(eyebrow)
                    .textCase(.uppercase)
                    .font(.system(size: 11, design: .monospaced))
                    .tracking(1.5)
                    .foregroundColor(Nu.muted)
            }
            Text(title)
                .font(.system(size: 28, weight: .semibold))
                .foregroundColor(Nu.ink)
                .accessibilityAddTraits(.isHeader)
            if let description {
                Text(description)
                    .font(.system(size: 14))
                    .foregroundColor(Nu.muted)
            }
            if Actions.self != EmptyView.self {
                HStack(spacing: 8) { actions }.padding(.top, 8)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension NuPageHeader where Actions == EmptyView {
    public init(title: String, eyebrow: String? = nil, description: String? = nil) {
        self.init(title: title, eyebrow: eyebrow, description: description) { EmptyView() }
    }
}
