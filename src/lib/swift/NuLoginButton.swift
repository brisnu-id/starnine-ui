import SwiftUI

public struct NuLoginButton: View {
    private let label: String
    private let variant: NuButtonVariant
    private let loading: Bool
    private let action: () -> Void

    public init(_ label: String = "Continue with NU.ID", variant: NuButtonVariant = .outline, loading: Bool = false, action: @escaping () -> Void) {
        self.label = label
        self.variant = variant
        self.loading = loading
        self.action = action
    }

    private var fill: Color {
        switch variant {
        case .outline: return Nu.canvas
        case .primary: return Nu.brand800
        case .accent: return Nu.accent
        case .ghost: return .clear
        case .danger: return Nu.danger
        }
    }

    public var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                NuIdentityMark(loading: loading)
                    .frame(width: 18, height: 18)
                    .padding(7)
                    .background(Color.white)
                    .cornerRadius(3)
                    .accessibilityHidden(true)
                Text(label)
            }
            .padding(.leading, 6)
            .padding(.trailing, 16)
            .frame(minHeight: 44)
            .background(fill)
            .cornerRadius(4)
            .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(variant == .outline ? Nu.lineStrong : .clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundColor(variant == .outline || variant == .ghost ? Nu.ink : .white)
        .font(.system(size: 15, weight: .medium))
        .disabled(loading)
    }
}

private struct NuIdentityMark: View {
    let loading: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var started = Date()
    @State private var stopped = Date()

    var body: some View {
        TimelineView(.animation(paused: !loading || reduceMotion)) { frame in
            let elapsed = max(0, (loading ? frame.date : stopped).timeIntervalSince(started))
            let turn = (elapsed / 0.9).truncatingRemainder(dividingBy: 1)
            let wave = cos(max(0, elapsed - 0.5) * .pi / 0.62)
            NuIdentityGlyph(progress: loading ? 1 : 0, wave: reduceMotion ? 0 : wave)
                .animation(reduceMotion ? nil : .timingCurve(0.36, 0.22, 0.42, 1, duration: 0.5), value: loading)
                .rotationEffect(.degrees(loading && !reduceMotion ? 360 * turn : 360))
                .animation(loading || reduceMotion ? nil : .easeOut(duration: 0.48), value: loading)
        }
        .task(id: loading) {
            if loading { started = .now } else { stopped = .now }
        }
    }
}

private struct NuIdentityGlyph: View, Animatable {
    var progress: CGFloat
    let wave: CGFloat

    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    var body: some View {
        Canvas { context, size in
            context.scaleBy(x: size.width / 52, y: size.height / 52)
            let radius = 21 + 0.5 * progress
            let corner = 8 + 13.5 * progress
            let edge = 26 - radius
            let tip = 21 + 5 * progress
            let stroke = StrokeStyle(lineWidth: 10 - progress)
            // Extend the purple ends underneath the green sweep to keep the ring closed.
            let extensionAngle = 45 * progress
            let center = CGPoint(x: 26, y: tip)
            var top = Path()
            if progress > 0 {
                top.addArc(center: center, radius: radius, startAngle: .degrees(180 - extensionAngle),
                           endAngle: .degrees(180), clockwise: false)
            } else {
                top.move(to: CGPoint(x: edge, y: tip))
            }
            top.addArc(center: CGPoint(x: edge + corner, y: edge + corner), radius: corner,
                       startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false)
            top.addArc(center: CGPoint(x: 52 - edge - corner, y: edge + corner), radius: corner,
                       startAngle: .degrees(270), endAngle: .degrees(360), clockwise: false)
            top.addLine(to: CGPoint(x: 52 - edge, y: tip))
            top.addArc(center: center, radius: radius, startAngle: .zero,
                       endAngle: .degrees(extensionAngle), clockwise: false)
            context.stroke(top, with: .color(Color(nuHex: 0xB211DE)), style: stroke)

            let offset = 36 * wave * progress
            var bottom = Path()
            bottom.addArc(center: CGPoint(x: 26, y: 26), radius: radius,
                          startAngle: .degrees(offset), endAngle: .degrees(180 - offset), clockwise: false)
            context.stroke(bottom, with: .color(Nu.brand500), style: stroke)
        }
    }
}
