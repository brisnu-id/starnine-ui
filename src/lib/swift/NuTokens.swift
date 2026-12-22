import SwiftUI

/// Same values as styles/tokens.css. The kit is light only.
/// shortcut: system fonts; bundle Sora and Geist in the app target and swap `.system` here when the brand fonts are needed.
public enum Nu {
    public static let brand50 = Color(nuHex: 0xE9FBF3)
    public static let brand100 = Color(nuHex: 0xD0F6E4)
    public static let brand200 = Color(nuHex: 0xA3ECCB)
    public static let brand400 = Color(nuHex: 0x3DCA8F)
    public static let brand500 = Color(nuHex: 0x19B378)
    public static let brand600 = Color(nuHex: 0x149E69)
    public static let brand800 = Color(nuHex: 0x0C6E49)
    public static let accent50 = Color(nuHex: 0xF3EEFF)
    public static let accent100 = Color(nuHex: 0xE7DCFF)
    public static let accent500 = Color(nuHex: 0x7C4DFC)
    public static let accent800 = Color(nuHex: 0x4A22A6)

    public static let primary = brand500
    public static let accent = accent500
    public static let ink = Color(nuHex: 0x0A0A0A)
    public static let inkSoft = Color(nuHex: 0x404040)
    public static let muted = Color(nuHex: 0x737373)
    public static let faint = Color(nuHex: 0xA3A3A3)
    public static let canvas = Color(nuHex: 0xFFFFFF)
    public static let stone = Color(nuHex: 0xF4F4F4)
    public static let line = ink.opacity(0.08)
    public static let lineStrong = ink.opacity(0.16)

    public static let infoBg = Color(nuHex: 0xF0F9FF)
    public static let infoLine = Color(nuHex: 0xBAE6FD)
    public static let infoText = Color(nuHex: 0x075985)
    public static let cyanBg = Color(nuHex: 0xECFEFF)
    public static let cyanLine = Color(nuHex: 0xA5F3FC)
    public static let cyanText = Color(nuHex: 0x155E75)
    public static let warningBg = Color(nuHex: 0xFFFBEB)
    public static let warningLine = Color(nuHex: 0xFDE68A)
    public static let warningText = Color(nuHex: 0x92400E)
    public static let dangerBg = Color(nuHex: 0xFEF2F2)
    public static let dangerLine = Color(nuHex: 0xFECACA)
    public static let dangerText = Color(nuHex: 0xB91C1C)
    public static let danger = Color(nuHex: 0xDC2626)

    public static let radiusCard: CGFloat = 12
    public static let radiusControl: CGFloat = 8
}

public enum NuTone: CaseIterable {
    case neutral, success, info, cyan, warning, danger, accent

    var colors: (background: Color, line: Color, text: Color) {
        switch self {
        case .neutral: return (.clear, Nu.lineStrong, Nu.inkSoft)
        case .success: return (Nu.brand50, Nu.brand200, Nu.brand800)
        case .info: return (Nu.infoBg, Nu.infoLine, Nu.infoText)
        case .cyan: return (Nu.cyanBg, Nu.cyanLine, Nu.cyanText)
        case .warning: return (Nu.warningBg, Nu.warningLine, Nu.warningText)
        case .danger: return (Nu.dangerBg, Nu.dangerLine, Nu.dangerText)
        case .accent: return (Nu.accent50, Nu.accent100, Nu.accent800)
        }
    }
}

extension Color {
    init(nuHex hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

extension View {
    /// Fill, 1pt border and rounded corners, as the CSS surfaces have.
    func nuSurface(_ fill: Color = Nu.canvas, line: Color = Nu.lineStrong, radius: CGFloat = Nu.radiusCard) -> some View {
        background(RoundedRectangle(cornerRadius: radius).fill(fill))
            .overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(line, lineWidth: 1))
    }
}
