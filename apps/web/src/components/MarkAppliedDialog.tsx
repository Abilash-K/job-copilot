import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SelectField, TextAreaField, TextField } from "@/components/app/Field";
import { Notice } from "@/components/app/Notice";
import { markApplied } from "@/lib/api";
import { plusDaysIso, todayIso } from "@/lib/format";

export const CHANNELS = [
  "Company site",
  "LinkedIn",
  "Naukri",
  "Indeed",
  "Wellfound",
  "Referral",
  "Email",
  "Other",
];

/** Mark as applied (spec 9): native date + select inputs so phones show their own pickers. */
export function MarkAppliedDialog({
  jobId,
  open,
  onClose,
}: {
  jobId: string;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [appliedAt, setAppliedAt] = useState(todayIso());
  const [followUpOn, setFollowUpOn] = useState(plusDaysIso(todayIso(), 7));
  const [channel, setChannel] = useState("Company site");
  const [notes, setNotes] = useState("");
  const m = useMutation({
    mutationFn: () => markApplied(jobId, { appliedAt, channel, notes, followUpOn }),
    onSuccess: () => {
      qc.invalidateQueries();
      onClose();
    },
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark as applied</DialogTitle>
          <DialogDescription>
            It moves to the Tracker and leaves your Inbox for good.
          </DialogDescription>
        </DialogHeader>
        <form
          id="mark-applied"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate();
          }}
        >
          <TextField
            type="date"
            label="Applied on"
            value={appliedAt}
            max={todayIso()}
            required
            onValueChange={(d) => {
              if (!d) return;
              setAppliedAt(d);
              setFollowUpOn(plusDaysIso(d, 7));
            }}
          />
          <SelectField
            label="Channel"
            value={channel}
            onValueChange={setChannel}
            options={CHANNELS}
          />
          <TextField
            type="date"
            label="Follow up on"
            description="Defaults to 7 days after applying"
            value={followUpOn}
            onValueChange={setFollowUpOn}
          />
          <TextAreaField
            label="Notes"
            rows={3}
            value={notes}
            onValueChange={setNotes}
            placeholder="Referral name, recruiter, anything to remember"
          />
          {m.error && <Notice tone="danger" description={(m.error as Error).message} />}
        </form>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="mark-applied" loading={m.isPending}>
            {m.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
