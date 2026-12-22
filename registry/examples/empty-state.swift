import SwiftUI

struct Example: View {
    var body: some View {
        NuEmptyState(title: "Belum ada aduan", description: "Aduan yang kamu kirim muncul di sini.") {
            NuButton("Buat aduan") {}
        }
    }
}
