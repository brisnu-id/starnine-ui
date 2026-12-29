import SwiftUI

struct Example: View {
    var body: some View {
        HStack(spacing: 12) {
            NuAvatar(name: "Raka Putra", size: 48, status: .online)
            NuAvatar(name: "Ayu Lestari", status: .away, square: true)
            NuAvatar()
        }
    }
}
