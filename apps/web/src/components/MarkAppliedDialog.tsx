import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  DatePicker,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  Textarea,
} from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { markApplied } from "@/lib/api";
import { plusDaysIso, todayIso } from "@/lib/format";

/**
 * HeroUI popovers use their own aria-hide helper, so the Modal's (react-aria) helper would mark a
 * Select/DatePicker popover opened inside it as aria-hidden. Marking the popover as a react-aria
 * "top layer" keeps it visible to assistive tech.
 */
const IN_MODAL_POPOVER = { "data-react-aria-top-layer": "true" } as object;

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
    <Modal
      isOpen={open}
      onOpenChange={(o) => !o && onClose()}
      placement="auto"
      backdrop="blur"
      scrollBehavior="inside"
    >
      <ModalContent>
        <ModalHeader className="flex flex-col gap-0.5">
          Mark as applied
          <span className="text-small font-normal text-default-500">
            It moves to the Tracker and leaves your Inbox for good.
          </span>
        </ModalHeader>
        <ModalBody className="gap-4">
          <DatePicker
            label="Applied on"
            labelPlacement="outside"
            variant="bordered"
            showMonthAndYearPickers
            popoverProps={IN_MODAL_POPOVER}
            value={parseDate(appliedAt)}
            maxValue={parseDate(todayIso())}
            onChange={(d) => {
              if (!d) return;
              setAppliedAt(d.toString());
              setFollowUpOn(plusDaysIso(d.toString(), 7));
            }}
          />
          <Select
            label="Channel"
            labelPlacement="outside"
            variant="bordered"
            disallowEmptySelection
            popoverProps={IN_MODAL_POPOVER}
            selectedKeys={[channel]}
            onSelectionChange={(keys) => {
              const k = Array.from(keys)[0];
              if (k) setChannel(String(k));
            }}
          >
            {CHANNELS.map((c) => (
              <SelectItem key={c}>{c}</SelectItem>
            ))}
          </Select>
          <DatePicker
            label="Follow up on"
            labelPlacement="outside"
            variant="bordered"
            description="Defaults to 7 days after applying"
            popoverProps={IN_MODAL_POPOVER}
            value={parseDate(followUpOn)}
            onChange={(d) => d && setFollowUpOn(d.toString())}
          />
          <Textarea
            label="Notes"
            labelPlacement="outside"
            variant="bordered"
            minRows={3}
            value={notes}
            onValueChange={setNotes}
            placeholder="Referral name, recruiter, anything to remember"
          />
          {m.error && <Alert color="danger" description={(m.error as Error).message} />}
        </ModalBody>
        <ModalFooter>
          <Button variant="flat" onPress={onClose}>
            Cancel
          </Button>
          <Button color="primary" isLoading={m.isPending} onPress={() => m.mutate()}>
            {m.isPending ? "Saving…" : "Save"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
