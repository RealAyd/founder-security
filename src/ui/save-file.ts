/** Saves something as a file on this computer. Nothing is sent anywhere. */
export function saveFile(content: Uint8Array | string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  // Long enough for a slow phone to start saving it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
