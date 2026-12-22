import SwiftUI

struct Example: View {
    var body: some View {
        NuPageHeader(title: "Aduan saya", eyebrow: "Helpdesk", description: "Semua aduan yang pernah kamu kirim.") {
            NuButton("Buat aduan") {}
        }
        .padding()
    }
}
