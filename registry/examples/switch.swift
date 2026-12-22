import SwiftUI

struct Example: View {
    @State private var email = true
    @State private var profile = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Toggle("Notifikasi email", isOn: $email)
            Toggle("Tampilkan profil ke publik", isOn: $profile)
            Toggle("Mode arsip (khusus admin)", isOn: .constant(false)).disabled(true)
        }
        .padding()
        .toggleStyle(.switch)
        .tint(Nu.primary)
    }
}
