import SwiftUI

struct Example: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            NuLogo()
            NuLogo(color: .green)
            NuLogo(color: .ink)
            NuLogo(color: .white)
                .padding(12)
                .background(RoundedRectangle(cornerRadius: Nu.radiusCard).fill(Nu.brand500))
            NuLogo(wordmark: false, size: 40)
        }
        .padding()
    }
}
