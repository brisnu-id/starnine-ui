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
        case .brand: return .black
        case .green: return Nu.brand500
        case .white: return .white
        case .ink: return Nu.ink
        }
    }

    // Same four sections and cubic curves as assets/brand/mark.svg.
    private static let mark = Path { path in
        func move(_ x: CGFloat, _ y: CGFloat) {
            path.move(to: CGPoint(x: x, y: y))
        }
        func line(_ x: CGFloat, _ y: CGFloat) {
            path.addLine(to: CGPoint(x: x, y: y))
        }
        func curve(_ x1: CGFloat, _ y1: CGFloat, _ x2: CGFloat, _ y2: CGFloat, _ x: CGFloat, _ y: CGFloat) {
            path.addCurve(
                to: CGPoint(x: x, y: y),
                control1: CGPoint(x: x1, y: y1),
                control2: CGPoint(x: x2, y: y2)
            )
        }

        move(41.5, 18.5)
        curve(46.5, 6.9, 57.4, 0, 67.8, 2.4)
        line(99.2, 9.9)
        curve(101.7, 10.5, 102.6, 13, 101.1, 15.2)
        line(81.2, 45.5)
        curve(79.6, 47.9, 76.8, 47.9, 75.1, 45.5)
        line(62.5, 29.1)
        curve(60, 25.8, 55.4, 27.7, 56, 31.9)
        line(59.1, 54.7)
        curve(59.5, 57.7, 57.7, 59.9, 55.1, 59.6)
        line(30, 56.6)
        curve(27.6, 56.4, 26.4, 54, 27.5, 51.5)
        path.closeSubpath()

        move(104.6, 16.4)
        curve(105.1, 13.5, 107.7, 11.8, 110.3, 12.5)
        line(150.6, 22.1)
        curve(165.1, 25.5, 172.4, 40.9, 166, 56.7)
        line(150.7, 93)
        curve(149.3, 96.4, 146.2, 97.7, 143.2, 96.1)
        line(109, 78.4)
        curve(106.2, 76.8, 106.1, 73, 108.8, 70.8)
        line(132.8, 51.2)
        curve(136.4, 48.4, 133.9, 42.8, 129.4, 44.3)
        line(101.5, 53.5)
        curve(98.3, 54.4, 95.9, 52.3, 96.6, 49)
        path.closeSubpath()

        move(101, 98)
        curve(98.3, 95, 100.4, 91.1, 104, 91.8)
        line(142.2, 99.4)
        curve(145.5, 100, 146.8, 103.2, 145.4, 106.6)
        line(123.3, 158.2)
        curve(117.3, 172.7, 100.7, 178.3, 87.7, 170.9)
        line(49, 146.3)
        curve(46.4, 144.6, 46.1, 141.4, 48.1, 138.8)
        line(66.4, 112.7)
        curve(68.6, 109.6, 72.1, 110.1, 73.1, 113.6)
        line(79.9, 139.9)
        curve(81.1, 144.5, 86.9, 143.5, 87.4, 138.7)
        line(90.2, 111.1)
        curve(90.5, 107.5, 93.7, 106.1, 96.7, 108.5)
        line(116.2, 124.4)
        curve(120.3, 127.5, 125.3, 122.5, 121.9, 118.7)
        path.closeSubpath()

        move(23.6, 61.8)
        curve(24.6, 59.5, 26.5, 58.7, 28.5, 60.3)
        line(47.4, 75.9)
        curve(49.6, 77.7, 49.6, 81, 47.5, 82.7)
        line(29.3, 96.8)
        curve(25.8, 99.6, 27.6, 104.3, 31.5, 103.6)
        line(52, 99.5)
        curve(55, 98.9, 57.2, 101.7, 55.9, 104.9)
        line(43.7, 136.9)
        curve(42.5, 139.8, 40.2, 140.5, 37.9, 139)
        line(16.4, 125.5)
        curve(7.5, 119.9, 4.3, 106.3, 9.6, 94.1)
        path.closeSubpath()
    }

    public var body: some View {
        HStack(spacing: 8) {
            Canvas { context, canvas in
                let unit = canvas.width / 176
                context.scaleBy(x: unit, y: unit)
                context.fill(Self.mark, with: .color(fill))
            }
            .frame(width: size, height: size)
            if wordmark {
                Text("Starnine UI")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(color == .white ? .white : Nu.ink)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Starnine UI")
        .accessibilityAddTraits(.isImage)
    }
}
