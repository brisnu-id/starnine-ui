import SwiftUI

struct Example: View {
    @State private var current = "Profil"

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            ForEach(["Profil", "Kotak surat", "Keamanan"], id: \.self) { item in
                Button { current = item } label: {
                    Text(item)
                        .foregroundColor(item == current ? Nu.brand800 : Nu.inkSoft)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .padding(.horizontal, 12)
                        .background(RoundedRectangle(cornerRadius: Nu.radiusControl).fill(item == current ? Nu.brand50 : .clear))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(item == current ? .isSelected : [])
            }
        }
        .padding()
    }
}
