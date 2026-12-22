import SwiftUI

private let tickets: [(title: String, unit: String, status: String, tone: NuTone)] = [
    ("Tidak bisa masuk ke Persuratan", "PCNU", "Diterima", .neutral),
    ("Tanda tangan surat gagal", "PWNU", "Ditinjau", .cyan),
    ("Unggah berkas berhenti", "PBNU", "Dikerjakan", .info)
]

struct Example: View {
    var body: some View {
        // Di layar ponsel, baris daftar menggantikan tabel.
        NuCard {
            VStack(spacing: 12) {
                ForEach(tickets, id: \.title) { ticket in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(ticket.title)
                            Text(ticket.unit).font(.caption).foregroundColor(Nu.muted)
                        }
                        Spacer()
                        NuBadge(ticket.status, tone: ticket.tone)
                    }
                }
            }
        }
        .padding()
    }
}
