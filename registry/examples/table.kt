import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.nu.ui.Nu
import id.nu.ui.NuBadge
import id.nu.ui.NuCard
import id.nu.ui.NuTone

private data class Ticket(val title: String, val unit: String, val status: String, val tone: NuTone)

private val tickets = listOf(
    Ticket("Tidak bisa masuk ke Persuratan", "PCNU", "Diterima", NuTone.Neutral),
    Ticket("Tanda tangan surat gagal", "PWNU", "Ditinjau", NuTone.Cyan),
    Ticket("Unggah berkas berhenti", "PBNU", "Dikerjakan", NuTone.Info)
)

@Composable
fun Example() {
    // Di layar ponsel, baris daftar menggantikan tabel.
    NuCard(Modifier.padding(16.dp)) {
        tickets.forEach { ticket ->
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(ticket.title, color = Nu.Ink)
                    Text(ticket.unit, color = Nu.Muted, fontSize = 12.sp)
                }
                NuBadge(ticket.status, tone = ticket.tone)
            }
        }
    }
}
