import SwiftUI

struct Example: View {
    @State private var current = "Beranda"

    var body: some View {
        NuNavbar(brand: "Starnine UI", items: ["Beranda", "Komponen", "Spasi"], current: $current)
    }
}
