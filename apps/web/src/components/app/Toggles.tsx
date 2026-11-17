import { useId, type ReactNode } from "react";
import { cn } from "cn";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type Props = {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  children?: ReactNode;
  "aria-label"?: string;
  disabled?: boolean;
  className?: string;
};

/** shadcn Switch with its label (children) wired up; label-less switches need aria-label. */
export function LabeledSwitch({ checked, onCheckedChange, children, className, ...rest }: Props) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} {...rest} />
      {children && (
        <Label htmlFor={id} className="font-normal">
          {children}
        </Label>
      )}
    </div>
  );
}

export function LabeledCheckbox({ checked, onCheckedChange, children, className, ...rest }: Props) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        {...rest}
      />
      {children && (
        <Label htmlFor={id} className="font-normal">
          {children}
        </Label>
      )}
    </div>
  );
}
