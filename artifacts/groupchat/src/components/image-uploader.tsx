import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadFile, objectPathToUrl } from "@/lib/upload";
import { Image as ImageIcon, Loader2, X } from "lucide-react";
import { toast } from "sonner";

export function ImageUploader({
  value,
  onChange,
  label = "Upload image",
  shape = "square",
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  label?: string;
  shape?: "square" | "circle";
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = objectPathToUrl(value);

  const onPick = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please pick an image file");
      return;
    }
    setBusy(true);
    try {
      const u = await uploadFile(file);
      onChange(u);
      toast.success("Uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void onPick(f);
        }}
      />
      <div
        className={`w-16 h-16 bg-secondary border border-border/50 flex items-center justify-center overflow-hidden shrink-0 ${
          shape === "circle" ? "rounded-full" : "rounded-md"
        }`}
      >
        {url ? (
          <img src={url} alt="" className="w-full h-full object-cover" />
        ) : (
          <ImageIcon className="h-5 w-5 text-muted-foreground" />
        )}
      </div>
      <div className="flex flex-col gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => ref.current?.click()}
          disabled={busy}
          className="font-mono text-xs"
        >
          {busy ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
          {url ? "Replace" : label}
        </Button>
        {url && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(null)}
            className="font-mono text-xs text-muted-foreground hover:text-destructive h-7"
          >
            <X className="h-3 w-3 mr-1" /> Remove
          </Button>
        )}
      </div>
    </div>
  );
}
