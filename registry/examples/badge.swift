import SwiftUI

struct Example: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NuBadge("Diterima")
            NuBadge("Ditinjau", tone: .cyan)
            NuBadge("Diteruskan", tone: .warning)
            NuBadge("Dikerjakan", tone: .info)
            NuBadge("Selesai", tone: .success)
            NuBadge("Ditutup", tone: .danger)
            NuBadge("Baru", tone: .accent)
        }
        .padding()
    }
}
