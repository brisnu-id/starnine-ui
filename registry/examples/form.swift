import SwiftUI

struct Example: View {
    @State private var name = ""
    @State private var phone = ""
    @State private var agreed = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                NuField("Nama lengkap") {
                    TextField("Sesuai KTP", text: $name).nuInput()
                }
                NuField("Nomor WhatsApp") {
                    TextField("8125 1234 3242", text: $phone).nuInput()
                }
                Toggle("Data yang saya isi benar", isOn: $agreed).tint(Nu.primary)
                HStack(spacing: 8) {
                    NuButton("Daftar") {}.disabled(name.isEmpty || !agreed)
                    NuButton("Kosongkan", variant: .ghost) {
                        name = ""
                        phone = ""
                        agreed = false
                    }
                }
            }
            .padding()
        }
    }
}
