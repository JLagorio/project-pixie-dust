import { useState } from "react";
import { PreviewTarget, RecordPreviewDrawer } from "@/components/primitives/RecordPreviewDrawer";
import { MappedElementsStack } from "@/components/primitives/RelatedRecordsCard";
import { Card, CardContent } from "@/components/ui/card";
import { useApp } from "@/context/AppContext";
import { toSelectOptions } from "@/lib/vocabulary";
import type { RecordDetailBundle } from "@/types";

export const toOptions = toSelectOptions;

export function MappedElementsSection({
  bundle,
  title = "Mapped elements",
}: {
  bundle: RecordDetailBundle<unknown>;
  title?: string;
}) {
  const { navigate } = useApp();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
        <span className="text-xs text-muted-foreground">
          Click any item to preview in place · Use ↗ to open full page
        </span>
      </div>
      <MappedElementsStack
        bundle={bundle}
        onOpenRecord={(item) => setPreview({ kind: item.kind, id: item.id })}
        onPreviewRecord={(item) => setPreview({ kind: item.kind, id: item.id })}
        onOpenFullRecord={(item) => navigate(item.route)}
      />
      <RecordPreviewDrawer target={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

export function SectionCard({
  title,
  hint,
  children,
}: {
  title?: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="py-5 gap-0">
      <CardContent className="px-5 space-y-3">
        {title && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
            {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
          </div>
        )}
        {children}
      </CardContent>
    </Card>
  );
}
