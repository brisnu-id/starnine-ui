import SwiftUI

struct Example: View {
    var body: some View {
        NuCard(title: "Aduan saya") {
            NuButton("Buat aduan", variant: .outline) {}
        } content: {
            Text("Tidak bisa masuk ke Persuratan. Sedang ditinjau tim support.")
        }
        .padding()
    }
}
