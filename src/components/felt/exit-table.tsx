"use client";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TactileButton } from "./kit";
import { RANKED_QUIT_PENALTY } from "@/lib/poker/live-table";

export function ExitTableButton({ ranked = false, onExit, disabled, open: controlledOpen, onOpenChange }: {
  ranked?: boolean; disabled?: boolean;
  onExit: () => void | boolean | Promise<void | boolean>;
  open?: boolean; onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = controlledOpen ?? internalOpen;
  const setOpen = (value: boolean) => { if (!busy) { setError(""); setInternalOpen(value); onOpenChange?.(value); } };
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>
      <TactileButton variant="paper" size="sm" className="h-11 px-2 sm:px-3" disabled={disabled}>
        <LogOut size={14} aria-hidden /> {ranked ? "Exit match" : "Exit"}
      </TactileButton>
    </DialogTrigger>
    <DialogContent className="border-hairline-dark bg-paper p-6 sm:rounded-2xl" onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onInteractOutside={event => { if (busy) event.preventDefault(); }}>
      <DialogTitle className="font-display text-3xl">{ranked ? "Leave this match?" : "Leave the practice table?"}</DialogTitle>
      <DialogDescription className="text-sm leading-relaxed text-ink-soft">
        {ranked ? `Leaving ends the match as a forfeit and deducts ${RANKED_QUIT_PENALTY} rating points. Your opponent’s rating stays unchanged.`
          : "You can leave immediately. This practice session will end and your rating will stay unchanged."}
      </DialogDescription>
      {error && <p role="alert" className="text-sm text-carmine-deep">{error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <TactileButton variant="paper" disabled={busy} onClick={() => setOpen(false)}>Keep playing</TactileButton>
        <TactileButton variant="accent" disabled={busy} onClick={async () => {
          setBusy(true); setError("");
          try {
            const result = await onExit();
            if (result === false) setError("The exit was not confirmed. Check your connection and try again.");
            else { setInternalOpen(false); onOpenChange?.(false); }
          } catch { setError("Could not leave the table. Please try again."); }
          finally { setBusy(false); }
        }}>{busy ? "Leaving…" : ranked ? `Forfeit (−${RANKED_QUIT_PENALTY})` : "Exit practice"}</TactileButton>
      </div>
    </DialogContent>
  </Dialog>;
}
