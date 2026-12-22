import SwiftUI
import UniformTypeIdentifiers

struct Example: View {
    @State private var picking = false
    @State private var file: String?

    var body: some View {
        NuField("Surat pengantar", hint: file ?? "PDF, paling besar 2 MB.") {
            NuButton("Pilih berkas", variant: .outline) { picking = true }
        }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.pdf]) { result in
            file = try? result.get().lastPathComponent
        }
        .padding()
    }
}
