import SwiftUI

struct Example: View {
    @State private var copy = true
    @State private var session = "pagi"

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Toggle("Kirim salinan ke email saya", isOn: $copy)
            Picker("Pilih sesi", selection: $session) {
                Text("Pagi").tag("pagi")
                Text("Siang").tag("siang")
            }
            .pickerStyle(.segmented)
        }
        .padding()
        .tint(Nu.primary)
    }
}
