import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { markApplied } from "@/lib/api";
import { plusDaysIso, todayIso } from "@/lib/format";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { Select } from "./Select";
import { TextArea } from "./TextArea";
import { TextField } from "./TextField";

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
    <Dialog
      open={open}
      onClose={onClose}
      title="Mark as applied"
      actions={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1" disabled={m.isPending} onClick={() => m.mutate()}>
            {m.isPending ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField
          label="Applied on"
          type="date"
          value={appliedAt}
          max={todayIso()}
          onChange={(e) => {
            setAppliedAt(e.target.value);
            setFollowUpOn(plusDaysIso(e.target.value, 7));
          }}
        />
        <Select label="Channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
          {CHANNELS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <TextField
          label="Follow up on"
          type="date"
          value={followUpOn}
          onChange={(e) => setFollowUpOn(e.target.value)}
          supportText="Defaults to 7 days after applying"
        />
        <TextArea
          label="Notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Referral name, recruiter, anything to remember"
        />
        {m.error && <p className="text-xs text-error-dark">{(m.error as Error).message}</p>}
      </div>
    </Dialog>
  );
}
