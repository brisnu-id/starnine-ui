import SwiftUI

struct Example: View {
    @State private var priority = 3.0

    var body: some View {
        NuField("Prioritas aduan", hint: "1 rendah, 5 mendesak.") {
            Slider(value: $priority, in: 1...5, step: 1).tint(Nu.primary)
        }
        .padding()
    }
}
