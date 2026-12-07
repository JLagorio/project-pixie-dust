import { useId, useRef, useState } from "react";
import { UploadCloud, FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

interface FileDropzoneProps {
  file: File | null;
  onFile: (f: File | null) => void;
  accept?: string;
  label?: string;
}

export function FileDropzone({
  file,
  onFile,
  accept,
  label = "Choose a file or drag and drop here",
}: FileDropzoneProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      className={cn(
        "relative rounded-xl border-2 border-dashed p-4 text-center transition-colors",
        dragging
          ? "border-primary bg-primary-soft"
          : file
            ? "border-success-border bg-success-soft"
            : "border-border bg-background hover:bg-[#fafafb]",
      )}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        onChange={(e) => onFile(e.target.files?.[0] || null)}
        className="sr-only"
      />
      {file ? (
        <div className="flex items-center justify-between gap-3 text-left">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-5 w-5 shrink-0 text-success" />
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-foreground">{file.name}</div>
              <div className="text-xs text-muted-foreground">
                {Math.max(1, Math.round(file.size / 1024))} KB · Ready to attach
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => onFile(null)}
            aria-label="Remove selected file"
            className="rounded-lg text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-lg py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UploadCloud className="h-6 w-6 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">{label}</span>
          <span className="text-xs text-muted-foreground">
            PDF, DOCX, JSON, XML, CSV, TXT, CKL, or CKLB up to 25 MB
          </span>
        </button>
      )}
    </div>
  );
}
