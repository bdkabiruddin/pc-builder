import type { CompatibilityStatus, Verdict } from "@/domain/compatibility/types";
import { Badge, type Tone } from "@/components/ui/badge";
import {
  AlertIcon,
  CheckIcon,
  InfoIcon,
  MinusCircleIcon,
  QuestionIcon,
  XIcon,
} from "@/components/ui/icons";

export const STATUS_META: Record<
  CompatibilityStatus,
  { label: string; tone: Tone; Icon: typeof CheckIcon; description: string }
> = {
  compatible: {
    label: "Compatible",
    tone: "ok",
    Icon: CheckIcon,
    description: "Works as intended, based on known data.",
  },
  limited: {
    label: "Compatible with limitations",
    tone: "limited",
    Icon: InfoIcon,
    description: "Works, with a documented limitation such as a reduced speed.",
  },
  attention: {
    label: "Requires attention",
    tone: "attention",
    Icon: AlertIcon,
    description:
      "Likely works, but you must act or verify something (adapter, BIOS update, tight fit).",
  },
  unknown: {
    label: "Unknown",
    tone: "unknown",
    Icon: QuestionIcon,
    description: "Required specifications are missing, so the check could not be completed.",
  },
  incompatible: {
    label: "Incompatible",
    tone: "bad",
    Icon: XIcon,
    description: "Will not work as selected.",
  },
};

export const VERDICT_META: Record<
  Verdict,
  { label: string; tone: Tone; Icon: typeof CheckIcon; summary: string }
> = {
  empty: {
    label: "No parts yet",
    tone: "neutral",
    Icon: MinusCircleIcon,
    summary: "Add components to start checking compatibility.",
  },
  compatible: {
    label: "Compatible",
    tone: "ok",
    Icon: CheckIcon,
    summary: "Every applicable check passed on known data.",
  },
  limited: {
    label: "Compatible with limitations",
    tone: "limited",
    Icon: InfoIcon,
    summary: "Works, with limitations worth knowing.",
  },
  attention: {
    label: "Requires attention",
    tone: "attention",
    Icon: AlertIcon,
    summary: "Some issues need your action before buying.",
  },
  unverified: {
    label: "Not fully verified",
    tone: "unknown",
    Icon: QuestionIcon,
    summary: "Important checks could not be completed because specifications are missing.",
  },
  incompatible: {
    label: "Incompatible",
    tone: "bad",
    Icon: XIcon,
    summary: "At least one part will not work with the rest.",
  },
};

export function StatusBadge({
  status,
  short = false,
}: {
  status: CompatibilityStatus;
  short?: boolean;
}) {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone}>
      <meta.Icon className="size-3.5" />
      {short && status === "limited" ? "Limited" : meta.label}
    </Badge>
  );
}

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const meta = VERDICT_META[verdict];
  return (
    <Badge tone={meta.tone} className="px-2 py-1 text-sm">
      <meta.Icon className="size-4" />
      {meta.label}
    </Badge>
  );
}
