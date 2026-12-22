import SwiftUI

/// Label, control, and a hint or error message. VoiceOver reads all three on the control.
public struct NuField<Control: View>: View {
    private let label: String
    private let hint: String?
    private let error: String?
    private let control: Control

    public init(_ label: String, hint: String? = nil, error: String? = nil, @ViewBuilder control: () -> Control) {
        self.label = label
        self.hint = hint
        self.error = error
        self.control = control()
    }

    public var body: some View {
        let failed = !(error ?? "").isEmpty
        let message = failed ? error : hint
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.system(size: 14, weight: .medium))
                .foregroundColor(Nu.inkSoft)
                .accessibilityHidden(true)
            control
                .accessibilityLabel(label)
                .accessibilityHint(message ?? "")
                .environment(\.nuInvalid, failed)
            if let message, !message.isEmpty {
                Text(message)
                    .font(.system(size: 13))
                    .foregroundColor(failed ? Nu.dangerText : Nu.muted)
            }
        }
    }
}

private struct NuInvalidKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// Set by NuField when it shows an error.
    var nuInvalid: Bool {
        get { self[NuInvalidKey.self] }
        set { self[NuInvalidKey.self] = newValue }
    }
}

private struct NuInput: ViewModifier {
    @Environment(\.nuInvalid) private var invalid
    @FocusState private var focused: Bool

    func body(content: Content) -> some View {
        content
            .focused($focused)
            .textFieldStyle(.plain)
            .font(.system(size: 16))
            .foregroundColor(Nu.ink)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(minHeight: 44)
            .nuSurface(line: invalid ? Nu.danger : focused ? Nu.brand400 : Nu.lineStrong, radius: Nu.radiusControl)
    }
}

extension View {
    /// The kit's input look, for `TextField` and `SecureField`.
    public func nuInput() -> some View {
        modifier(NuInput())
    }
}
