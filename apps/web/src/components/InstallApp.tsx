import { useState } from "react";
import { Share, Smartphone } from "lucide-react";
import { useInstall } from "@/lib/pwa";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/app/Notice";

/** Settings card: install the app on the home screen (Android/desktop prompt, iOS instructions). */
export function InstallApp() {
  const { mode, install } = useInstall();
  const [done, setDone] = useState(false);
  if (done)
    return <Notice tone="success" title="Installed — open Job Copilot from your home screen." />;
  if (mode === "prompt")
    return (
      <Notice
        tone="info"
        icon={<Smartphone size={20} />}
        title="Install Job Copilot"
        description="Add it to your home screen: opens full-screen, like an app."
        action={
          <Button size="sm" onClick={async () => setDone(await install())}>
            Install
          </Button>
        }
      />
    );
  if (mode === "ios")
    return (
      <Notice
        tone="info"
        icon={<Smartphone size={20} />}
        title="Install on iPhone"
        description={
          <span>
            Tap <Share size={14} className="inline align-text-bottom" aria-label="Share" /> Share in
            Safari, then <b>Add to Home Screen</b>.
          </span>
        }
      />
    );
  return null;
}
