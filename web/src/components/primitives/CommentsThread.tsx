import React, { useCallback, useEffect, useState } from "react";
import { Globe, Lock, Send } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { COMMENT_VISIBILITIES } from "../../lib/vocabulary";
import type { Comment } from "../../types";

type CommentVisibility = (typeof COMMENT_VISIBILITIES)[number];

export function CommentsThread({ entityType, entityId }: { entityType: string; entityId: string }) {
  const { activeProgramId, actor, users, toast, bump, revision } = useApp();
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<CommentVisibility>("Internal");
  const [submitting, setSubmitting] = useState(false);

  const actorUser = users.find((u) => u.name === actor);
  const authorRole = actorUser?.title || actorUser?.workspace_role || "Team Member";

  const load = useCallback(async () => {
    const rows = await api.listComments(entityType, entityId);
    setComments(rows);
  }, [entityType, entityId]);

  useEffect(() => {
    void load();
  }, [load, revision]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await api.createComment({
        entity_type: entityType,
        entity_id: entityId,
        program_id: activeProgramId || undefined,
        author_role: authorRole,
        visibility,
        body: body.trim(),
      });
      setComments((prev) => [...prev, created]);
      setBody("");
      toast("Comment posted");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Discussion ({comments.length})
      </h4>
      {comments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          No comments yet. Start a thread below.
        </p>
      ) : (
        <div className="space-y-2.5">
          {comments.map((c) => {
            const initials = c.author
              .split(/\s+/)
              .map((p) => p[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();
            return (
              <div key={c.id} className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar size="sm" className="h-6 w-6">
                      <AvatarFallback className="bg-primary text-[10px] font-semibold text-primary-foreground">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate text-xs font-semibold text-foreground">{c.author}</span>
                    {c.author_role && (
                      <Badge
                        variant="secondary"
                        className="shrink-0 whitespace-nowrap bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground"
                      >
                        {c.author_role}
                      </Badge>
                    )}
                    {c.visibility === "Assessor" && (
                      <Badge
                        variant="secondary"
                        className="inline-flex shrink-0 items-center gap-1 bg-info-soft px-2 py-0.5 text-[10.5px] font-medium text-info"
                      >
                        <Lock className="h-2.5 w-2.5" />
                        Assessor visible
                      </Badge>
                    )}
                    {c.visibility === "External" && (
                      <Badge
                        variant="secondary"
                        className="inline-flex shrink-0 items-center gap-1 bg-warning-soft px-2 py-0.5 text-[10.5px] font-medium text-warning"
                      >
                        <Globe className="h-2.5 w-2.5" />
                        External
                      </Badge>
                    )}
                  </div>
                  <span className="num shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">
                    {c.created_at.slice(0, 16).replace("T", " ")}
                  </span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm text-foreground">{c.body}</p>
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-2">
        <Textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={`Comment as ${actor}…`}
          className="rounded-xl border-input bg-background px-3 py-2 text-sm text-foreground"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-muted p-0.5 text-[11.5px]">
            {COMMENT_VISIBILITIES.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVisibility(v)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
                  visibility === v
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v}
              </button>
            ))}
          </div>
          <Button
            type="submit"
            size="sm"
            disabled={!body.trim() || submitting}
            className="rounded-lg text-xs font-semibold"
          >
            <Send className="h-3.5 w-3.5" />
            Post comment
          </Button>
        </div>
      </form>
    </div>
  );
}
