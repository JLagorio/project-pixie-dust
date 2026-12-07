import { useId, useRef, useState } from "react";
import { UploadCloud, FileText, X } from "lucide-react";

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
      className={`relative rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
        dragging
          ? "border-blue-500 bg-blue-50/70"
          : file
            ? "border-emerald-300 bg-emerald-50/50"
            : "border-slate-300 bg-slate-50 hover:border-blue-400"
      }`}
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
            <FileText className="h-5 w-5 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-slate-900">{file.name}</div>
              <div className="text-xs text-slate-500">
                {Math.max(1, Math.round(file.size / 1024))} KB · Ready to attach
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onFile(null)}
            aria-label="Remove selected file"
            className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-lg py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0b5cff]"
        >
          <UploadCloud className="h-6 w-6 text-slate-400" />
          <span className="text-sm font-medium text-slate-700">{label}</span>
          <span className="text-xs text-slate-400">PDF, DOCX, JSON, XML, CSV, TXT, CKL, or CKLB up to 25 MB</span>
        </button>
      )}
    </div>
  );
}
