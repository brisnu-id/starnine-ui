import SwiftUI

public struct NuAvatar: View {
    public enum Status: String {
        case online = "Online", away = "Pergi", busy = "Sibuk", offline = "Offline"

        var color: Color {
            switch self {
            case .online: return Nu.brand600
            case .away: return .orange
            case .busy: return Nu.danger
            case .offline: return Nu.muted
            }
        }
    }

    private let name: String
    private let photo: Image?
    private let size: CGFloat
    private let status: Status?
    private let square: Bool

    public init(name: String = "", photo: Image? = nil, size: CGFloat = 40, status: Status? = nil, square: Bool = false) {
        self.name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        self.photo = photo
        self.size = size
        self.status = status
        self.square = square
    }

    private var initials: String {
        let words = name.split(whereSeparator: { $0.isWhitespace })
        return (words.prefix(1) + words.dropFirst().suffix(1)).compactMap { $0.first }.map(String.init).joined().uppercased()
    }

    public var body: some View {
        ZStack {
            Nu.brand100
            if let photo {
                photo.resizable().scaledToFill()
            } else if name.isEmpty {
                Image(systemName: "person").font(.system(size: size * 0.5))
            } else {
                Text(initials).font(.system(size: size * 0.36, weight: .semibold))
            }
        }
        .foregroundColor(Nu.brand800)
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: square ? Nu.radiusControl : size / 2))
        .overlay(alignment: .bottomTrailing) {
            if let status {
                Circle().fill(status.color).frame(width: size * 0.26, height: size * 0.26)
                    .overlay(Circle().stroke(Nu.canvas, lineWidth: 2))
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text((name.isEmpty ? "Pengguna" : name) + (status.map { ", " + $0.rawValue } ?? "")))
    }
}
