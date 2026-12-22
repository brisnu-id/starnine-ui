package id.nu.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error as errorSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Label, control, and a hint or error message. Pass the given modifier to the control
 * so TalkBack reads the label and message with it.
 */
@Composable
fun NuField(
    label: String,
    modifier: Modifier = Modifier,
    hint: String? = null,
    error: String? = null,
    control: @Composable (Modifier) -> Unit
) {
    val failed = !error.isNullOrEmpty()
    val message = if (failed) error else hint
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, Modifier.clearAndSetSemantics {}, color = Nu.InkSoft, fontSize = 14.sp, fontWeight = FontWeight.Medium)
        control(
            Modifier.semantics {
                contentDescription = listOfNotNull(label, if (failed) null else hint).joinToString(". ")
                if (failed) errorSemantics(error.orEmpty())
            }
        )
        if (!message.isNullOrEmpty()) {
            Text(message, color = if (failed) Nu.DangerText else Nu.Muted, fontSize = 13.sp)
        }
    }
}

/** The kit's input look. */
@Composable
fun NuTextField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    isError: Boolean = false,
    enabled: Boolean = true,
    singleLine: Boolean = true,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        placeholder = { Text(placeholder, color = Nu.Faint) },
        isError = isError,
        enabled = enabled,
        singleLine = singleLine,
        keyboardOptions = keyboardOptions,
        shape = RoundedCornerShape(Nu.RadiusControl),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = Nu.Ink,
            unfocusedTextColor = Nu.Ink,
            focusedContainerColor = Nu.Canvas,
            unfocusedContainerColor = Nu.Canvas,
            focusedBorderColor = Nu.Brand400,
            unfocusedBorderColor = Nu.LineStrong,
            errorBorderColor = Nu.Danger,
            cursorColor = Nu.Brand600
        )
    )
}
