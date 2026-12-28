import SwiftUI

struct Example: View {
    let photo: Image
    @State private var expanded = false

    var body: some View {
        NuHeroSection(
            title: "Pagi di kaki gunung",
            eyebrow: "Wisata desa",
            description: "Susuri pematang sawah saat matahari terbit, lalu nikmati sarapan bersama warga desa.",
            layout: .split
        ) {
            photo.resizable().scaledToFit()
                .accessibilityLabel("Saung di tengah sawah dengan latar gunung")
        } actions: {
            NuButton(expanded ? "Tutup rute" : "Lihat rute") { expanded.toggle() }
            if expanded { Text("06.00 Balai desa · 06.30 Terasering · 08.00 Saung sarapan") }
        }
    }
}
