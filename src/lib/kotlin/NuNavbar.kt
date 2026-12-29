package id.nu.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
fun NuNavbar(
    brand: String,
    items: List<String>,
    current: String,
    modifier: Modifier = Modifier,
    onSelect: (String) -> Unit
) {
    Row(
        modifier.fillMaxWidth().padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(brand, color = Nu.Ink, fontWeight = FontWeight.SemiBold)
        Row(Modifier.horizontalScroll(rememberScrollState()).selectableGroup()) {
            items.forEach { item ->
                val active = item == current
                Text(
                    item,
                    modifier = Modifier.clip(RoundedCornerShape(Nu.RadiusControl))
                        .background(if (active) Nu.Brand50 else Nu.Canvas)
                        .selectable(active, role = Role.Tab) { onSelect(item) }
                        .padding(horizontal = 12.dp, vertical = 14.dp),
                    color = if (active) Nu.Brand800 else Nu.InkSoft
                )
            }
        }
    }
}
