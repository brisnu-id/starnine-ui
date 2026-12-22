import SwiftUI

struct Example: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NuButton("Simpan") {}
            NuButton("Daftar", variant: .accent) {}
            NuButton("Batal", variant: .outline) {}
            NuButton("Lewati", variant: .ghost) {}
            NuButton("Hapus", variant: .danger) {}
            NuButton("Mengirim", loading: true) {}
            NuButton("Nonaktif") {}.disabled(true)
        }
        .padding()
    }
}
