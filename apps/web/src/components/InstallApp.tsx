import { Share, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useInstall } from "@/lib/pwa";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Install on the home screen (Android/desktop prompt, iPhone instructions). Hidden once installed. */
export function InstallApp() {
  const { mode, install } = useInstall();
  if (mode === "prompt")
    return (
      <Alert>
        <Smartphone />
        <AlertTitle>Install Job Copilot</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          Opens full-screen from your home screen, like an app.
          <Button
            size="sm"
            onClick={async () => {
              if (await install()) toast.success("Installed. Open it from your home screen.");
            }}
          >
            Install
          </Button>
        </AlertDescription>
      </Alert>
    );
  if (mode === "ios")
    return (
      <Alert>
        <Smartphone />
        <AlertTitle>Install on iPhone</AlertTitle>
        <AlertDescription>
          <span>
            Tap <Share className="inline size-3.5 align-text-bottom" aria-label="Share" /> in
            Safari, then <b>Add to Home Screen</b>.
          </span>
        </AlertDescription>
      </Alert>
    );
  return null;
}
