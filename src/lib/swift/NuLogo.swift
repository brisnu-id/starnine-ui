import SwiftUI

public enum NuLogoColor {
    case brand, white, green, ink
}

public struct NuLogo: View {
    private let color: NuLogoColor
    private let wordmark: Bool
    private let size: CGFloat

    public init(color: NuLogoColor = .brand, wordmark: Bool = true, size: CGFloat = 20) {
        self.color = color
        self.wordmark = wordmark
        self.size = size
    }

    private var fill: Color {
        switch color {
        case .brand, .green: return Nu.brand500
        case .white: return .white
        case .ink: return Nu.ink
        }
    }

    public var body: some View {
        HStack(spacing: 8) {
            // the boxes of assets/brand/mark.svg, on its 74 x 74 grid
            Canvas { context, canvas in
                let unit = canvas.width / 74
                let boxes: [(rect: CGRect, color: Color)] = [
                    (CGRect(x: 0, y: 0, width: 19, height: 74), fill),
                    (CGRect(x: 25, y: 0, width: 49, height: 14), color == .brand ? Nu.accent : fill),
                    (CGRect(x: 25, y: 20, width: 49, height: 54), fill)
                ]
                for box in boxes {
                    let rect = box.rect.applying(CGAffineTransform(scaleX: unit, y: unit))
                    context.fill(Path(roundedRect: rect, cornerRadius: 3 * unit), with: .color(box.color))
                }
            }
            .frame(width: size, height: size)
            if wordmark {
                Text("Design System 9")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(color == .white ? .white : Nu.ink)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Design System 9")
        .accessibilityAddTraits(.isImage)
    }
}
