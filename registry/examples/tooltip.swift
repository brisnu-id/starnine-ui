import SwiftUI

struct Example: View {
    var body: some View {
        NuTooltip("Hanya anggota tim yang dapat melihat dokumen ini.") {
            Label("Akses", systemImage: "lock")
        }
    }
}
