import SwiftUI

public struct NuTooltip<Label: View>: View {
    private let text: String
    private let label: Label
    @State private var presented = false

    public init(_ text: String, @ViewBuilder label: () -> Label) {
        self.text = text
        self.label = label()
    }

    public var body: some View {
        Button { presented.toggle() } label: { label }
            .accessibilityHint(Text(text))
            .popover(isPresented: $presented) {
                Text(text)
                    .font(.callout)
                    .foregroundColor(Nu.ink)
                    .padding()
                    .frame(maxWidth: 280)
            }
    }
}
