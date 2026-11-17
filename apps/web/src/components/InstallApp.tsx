import { useState } from "react";
import { Alert, Button } from "@heroui/react";
import { Share, Smartphone } from "lucide-react";
import { useInstall } from "@/lib/pwa";

/** Settings card: install the app on the home screen (Android/desktop prompt, iOS instructions). */
export function InstallApp() {
  const { mode, install } = useInstall();
  const [done, setDone] = useState(false);
  if (done)
    return <Alert color="success" title="Installed — open Job Copilot from your home screen." />;
  if (mode === "prompt")
    return (
      <Alert
        color="primary"
        variant="faded"
        icon={<Smartphone size={20} />}
        title="Install Job Copilot"
        description="Add it to your home screen: opens full-screen, like an app."
        endContent={
          <Button size="sm" color="primary" onPress={async () => setDone(await install())}>
            Install
          </Button>
        }
      />
    );
  if (mode === "ios")
    return (
      <Alert
        color="primary"
        variant="faded"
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
