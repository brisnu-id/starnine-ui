package id.nu.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog

/** Options with the same group are listed together under its name. */
data class NuOption(val value: String, val label: String, val group: String? = null)

/** A select with a search box, shown in a dialog. */
@Composable
fun NuCombobox(
    options: List<NuOption>,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "Pilih",
    search: String = "Cari…",
    empty: String = "Tidak ditemukan"
) {
    var open by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    val selected = options.firstOrNull { it.value == value }
    val control = RoundedCornerShape(Nu.RadiusControl)

    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(control)
            .background(Nu.Canvas)
            .border(1.dp, Nu.LineStrong, control)
            .clickable(role = Role.DropdownList) {
                query = ""
                open = true
            }
            .padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(selected?.label ?: placeholder, color = if (selected == null) Nu.Faint else Nu.Ink, fontSize = 16.sp)
        Text("▾", color = Nu.Muted)
    }

    if (!open) return

    // grouped in the order each group first appears; the search also matches group names
    val words = query.trim()
    val groups = options
        .filter { "${it.label} ${it.group.orEmpty()}".contains(words, ignoreCase = true) }
        .groupBy { it.group }

    Dialog(onDismissRequest = { open = false }) {
        val panel = RoundedCornerShape(Nu.RadiusCard)
        Column(Modifier.clip(panel).background(Nu.Canvas).padding(8.dp)) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text(search) },
                singleLine = true
            )
            LazyColumn(Modifier.heightIn(max = 320.dp)) {
                groups.forEach { (group, entries) ->
                    if (group != null) item {
                        Text(group, Modifier.padding(start = 12.dp, top = 12.dp, bottom = 4.dp), color = Nu.Muted, fontSize = 12.sp)
                    }
                    items(entries, key = { it.value }) { option ->
                        val chosen = option.value == value
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .selectable(selected = chosen) {
                                    onValueChange(option.value)
                                    open = false
                                }
                                .padding(horizontal = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(option.label, color = if (chosen) Nu.Brand800 else Nu.Ink, fontSize = 14.sp)
                            if (chosen) Text("✓", color = Nu.Brand800)
                        }
                    }
                }
                if (groups.isEmpty()) item { Text(empty, Modifier.padding(20.dp), color = Nu.Muted) }
            }
        }
    }
}
