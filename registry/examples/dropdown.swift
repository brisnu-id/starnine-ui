import SwiftUI

struct Example: View {
    @State private var current = "Panduan"

    var body: some View {
        NuDropdown("Sumber daya") {
            ForEach(["Panduan", "Komponen", "Spasi", "Pedoman brand"], id: \.self) { item in
                Button(item) { current = item }
            }
        }
        Text(current)
    }
}
