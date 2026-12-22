import SwiftUI

public struct NuAlert: View {
    private let tone: NuTone
    private let title: String?
    private let message: String

    public init(_ message: String, tone: NuTone = .info, title: String? = nil) {
        self.message = message
        self.tone = tone
        self.title = title
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let title { Text(title).fontWeight(.semibold) }
            Text(message)
        }
        .font(.system(size: 14))
        .foregroundColor(tone.colors.text)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .nuSurface(tone.colors.background, line: tone.colors.line)
        .accessibilityElement(children: .combine)
    }
}
