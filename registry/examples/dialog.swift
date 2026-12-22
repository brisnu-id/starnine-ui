import SwiftUI

struct Example: View {
    @State private var open = false

    var body: some View {
        NuButton("Tutup aduan", variant: .outline) { open = true }
            .nuDialog(isPresented: $open, title: "Tutup aduan?") {
                Text("Aduan yang ditutup tidak dikerjakan lagi.")
            } actions: {
                NuButton("Batal", variant: .outline) { open = false }
                NuButton("Tutup aduan", variant: .danger) { open = false }
            }
    }
}
