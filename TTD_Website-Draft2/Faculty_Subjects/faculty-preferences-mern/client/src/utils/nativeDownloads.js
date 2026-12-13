import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// Inside the Android app (APK) a WebView cannot save "blob:" downloads. Every download in this app clicks an
// <a download href="blob:..."> link, so here that click is turned into: save the file, then open the share sheet
// (Save to Drive / WhatsApp / open with PDF or Excel app). In a normal browser nothing changes.
export function enableNativeDownloads() {
  if (!Capacitor.isNativePlatform()) return;
  const original = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patchedClick(...args) {
    if (!(this.download && String(this.href).startsWith('blob:'))) return original.apply(this, args);
    const name = String(this.download).replace(/[\\/:*?"<>|]+/g, '-');
    (async () => {
      try {
        const blob = await (await fetch(this.href)).blob();
        const data = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(',')[1]);
          r.onerror = reject;
          r.readAsDataURL(blob);
        });
        const saved = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
        await Share.share({ title: name, url: saved.uri, dialogTitle: name });
      } catch (e) {
        if (!/cancel/i.test(String(e?.message))) alert('Could not open the downloaded file');
      }
    })();
    return undefined;
  };
}
