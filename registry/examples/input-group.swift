import SwiftUI

struct Example: View {
    @State private var phone = ""
    @State private var query = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            NuField("Nomor WhatsApp") {
                HStack(spacing: 8) {
                    Text("+62").foregroundColor(Nu.muted)
                    TextField("8125 1234 3242", text: $phone).nuInput()
                }
            }
            NuField("Cari anggota") {
                HStack(spacing: 8) {
                    TextField("Nama atau NIK", text: $query).nuInput()
                    NuButton("Cari") {}
                }
            }
        }
        .padding()
    }
}
