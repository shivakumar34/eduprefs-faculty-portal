import { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

// "Install app" button (Android / desktop Chrome) or the Add-to-Home-Screen tip (iPhone). Hidden once installed.
export function InstallApp() {
  const [evt, setEvt] = useState(null);
  const [tip, setTip] = useState(false);
  const [done, setDone] = useState(standalone());

  useEffect(() => {
    const before = (e) => { e.preventDefault(); setEvt(e); };
    const installed = () => setDone(true);
    window.addEventListener('beforeinstallprompt', before);
    window.addEventListener('appinstalled', installed);
    return () => { window.removeEventListener('beforeinstallprompt', before); window.removeEventListener('appinstalled', installed); };
  }, []);

  if (done) return null;
  const click = async () => {
    if (evt) { evt.prompt(); await evt.userChoice; setEvt(null); } else setTip(!tip);
  };
  return (
    <div className="px-5 pt-4">
      <button onClick={click} className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-white/10 text-white text-sm font-semibold hover:bg-white/20">
        <Download className="w-4 h-4" /> Install app
      </button>
      {tip && (
        <p className="mt-2 text-xs text-primary-foreground/80 leading-snug">
          {isIos() ? (
            <>On iPhone: open this page in <b>Safari</b>, tap <Share className="inline w-3 h-3" /> Share, then <b>Add to Home Screen</b>.</>
          ) : (
            <>Open Chrome’s menu (⋮) and tap <b>Install app</b> or <b>Add to Home screen</b>. If you only see “Add shortcut”, close this tab, open the website again once, then retry.</>
          )}
        </p>
      )}
    </div>
  );
}
