// Copying an address shown in a box. The clipboard is there only over HTTPS or on this computer; elsewhere the box's
// text is selected and copied.
export async function copyText(text: string, box: HTMLInputElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    box?.select();
    try {
      // oxlint-disable-next-line typescript/no-deprecated -- deprecated, but the only way to copy on a plain http address
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}
