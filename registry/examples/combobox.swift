import SwiftUI

private let regions = [
    NuOption(value: "aceh", label: "PWNU Aceh", group: "Sumatera"),
    NuOption(value: "lampung", label: "PWNU Lampung", group: "Sumatera"),
    NuOption(value: "jawa-barat", label: "PWNU Jawa Barat", group: "Jawa"),
    NuOption(value: "jawa-timur", label: "PWNU Jawa Timur", group: "Jawa"),
    NuOption(value: "bali", label: "PWNU Bali", group: "Bali dan Nusa Tenggara")
]

struct Example: View {
    @State private var region = "jawa-timur"

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            NuField("Wilayah", hint: "Buka, lalu ketik untuk mencari.") {
                NuCombobox(options: regions, value: $region)
            }
        }
        .padding()
    }
}
