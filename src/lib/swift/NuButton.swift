import SwiftUI

public enum NuButtonVariant {
    case primary, accent, outline, ghost, danger
}

/// Also usable on a plain `Button` or `Link`: `.buttonStyle(NuButtonStyle(.outline))`.
public struct NuButtonStyle: ButtonStyle {
    private let variant: NuButtonVariant

    public init(_ variant: NuButtonVariant = .primary) {
        self.variant = variant
    }

    public func makeBody(configuration: Configuration) -> some View {
        NuButtonBody(configuration: configuration, variant: variant)
    }
}

private struct NuButtonBody: View {
    let configuration: ButtonStyle.Configuration
    let variant: NuButtonVariant
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var colors: (fill: Color, line: Color, text: Color) {
        switch variant {
        case .primary: return (Nu.primary, .clear, .white)
        case .accent: return (Nu.accent, .clear, .white)
        case .outline: return (Nu.canvas, Nu.lineStrong, Nu.ink)
        case .ghost: return (configuration.isPressed ? Nu.stone : .clear, .clear, Nu.inkSoft)
        case .danger: return (Nu.danger, .clear, .white)
        }
    }

    var body: some View {
        configuration.label
            .font(.system(size: 14, weight: .medium))
            .foregroundColor(colors.text)
            .padding(.horizontal, 20)
            .padding(.vertical, 11)
            .frame(minHeight: 44)
            .nuSurface(colors.fill, line: colors.line, radius: Nu.radiusControl)
            .contentShape(Rectangle())
            .opacity(isEnabled ? 1 : 0.6)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
    }
}

public struct NuButton: View {
    private let title: String
    private let variant: NuButtonVariant
    private let loading: Bool
    private let action: () -> Void

    public init(_ title: String, variant: NuButtonVariant = .primary, loading: Bool = false, action: @escaping () -> Void) {
        self.title = title
        self.variant = variant
        self.loading = loading
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if loading { ProgressView().controlSize(.small) }
                Text(title)
            }
        }
        .buttonStyle(NuButtonStyle(variant))
        .disabled(loading)
    }
}
