import { Alert, Platform } from "react-native";

/**
 * Drop-in replacement for Alert.alert that also works on the website.
 * React Native Web's Alert.alert does nothing, so on web we fall back to the
 * browser's alert/confirm dialogs.
 *
 *   showAlert("Saved!", "Address saved!")
 *   showAlert("Delete", "Are you sure?", [{ text: "Cancel" }, { text: "Delete", onPress: doDelete }])
 */
export function showAlert(title, message, buttons) {
  if (Platform.OS !== "web") {
    Alert.alert(title, message, buttons);
    return;
  }

  const text = [title, message].filter(Boolean).join("\n\n");

  if (!buttons || buttons.length === 0) {
    window.alert(text);
    return;
  }

  if (buttons.length === 1) {
    window.alert(text);
    buttons[0].onPress?.();
    return;
  }

  // Two or more buttons: confirm() gives OK / Cancel.
  // OK runs the last non-cancel button; Cancel runs the cancel button if there is one.
  const cancel = buttons.find((b) => b.style === "cancel") || buttons[0];
  const action = [...buttons].reverse().find((b) => b !== cancel);
  if (window.confirm(text)) action?.onPress?.();
  else cancel?.onPress?.();
}
