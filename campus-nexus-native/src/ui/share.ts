import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Turns a page into a PDF and opens the phone's share sheet, to save, send or print it. */
export async function sharePdf(html: string, name: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  const target = `${FileSystem.cacheDirectory}${name.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
  await FileSystem.deleteAsync(target, { idempotent: true });
  await FileSystem.moveAsync({ from: uri, to: target });
  await Sharing.shareAsync(target, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
}

/** Writes a small text file and opens the share sheet, to save it or send it on. */
export async function shareText(name: string, text: string, mimeType: string): Promise<void> {
  const target = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(target, text);
  await Sharing.shareAsync(target, { mimeType, dialogTitle: name });
}
