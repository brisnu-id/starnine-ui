import SwiftUI

public struct NuBadge: View {
    private let text: String
    private let tone: NuTone

    public init(_ text: String, tone: NuTone = .neutral) {
        self.text = text
        self.tone = tone
    }

    public var body: some View {
        Text(text)
            .textCase(.uppercase)
            .font(.system(size: 11, design: .monospaced))
            .tracking(1.3)
            .foregroundColor(tone.colors.text)
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .background(Capsule().fill(tone.colors.background))
            .overlay(Capsule().strokeBorder(tone.colors.line, lineWidth: 1))
            .fixedSize()
    }
}
