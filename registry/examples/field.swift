import SwiftUI

struct Example: View {
    @State private var email = ""
    @State private var title = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            NuField("Email", hint: "Gunakan email yang terdaftar.") {
                TextField("nama@mail.nu.id", text: $email).nuInput()
            }
            NuField("Judul aduan", error: title.isEmpty ? "Judul wajib diisi." : nil) {
                TextField("", text: $title).nuInput()
            }
        }
        .padding()
    }
}
