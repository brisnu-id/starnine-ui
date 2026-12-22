import SwiftUI

struct Example: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NuAlert("Perubahan profil sudah disimpan.", tone: .success, title: "Tersimpan")
            NuAlert("Tim support membalas di hari kerja.")
            NuAlert("Lampirkan tangkapan layar bila ada.", tone: .warning, title: "Belum lengkap")
            NuAlert("Periksa koneksi lalu coba lagi.", tone: .danger, title: "Gagal mengirim")
        }
        .padding()
    }
}
