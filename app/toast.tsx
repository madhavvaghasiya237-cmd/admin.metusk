import { Check, CircleAlert, X } from "lucide-react";

export default function Toast({ message, tone, onDismiss }: {
  message: string;
  tone: "success" | "error";
  onDismiss: () => void;
}) {
  return <div className={`toast ${tone}`} role={tone === "error" ? "alert" : "status"} aria-atomic="true">
    <span>{tone === "error" ? <CircleAlert size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}</span>
    {message}
    <button type="button" className="subtle-button" aria-label="Dismiss notification" onClick={onDismiss}><X size={15} aria-hidden="true" /></button>
  </div>;
}
