import React, { useCallback, useEffect, useState } from "react";
import { Lock, Send } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type { Comment } from "../../types";

export function CommentsThread({ entityType, entityId }: { entityType: string; entityId: string }) {
  const { activeProgramId, actor, users, toast, bump, revision } = useApp();
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<"Internal" | "Assessor">("Internal");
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
      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Discussion ({comments.length})
      </h4>
      {comments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
          No comments yet. Start a thread below.
        </p>
      ) : (
        <div className="space-y-2.5">
          {comments.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-semibold text-white">
                    {c.author
                      .split(/\s+/)
                      .map((p) => p[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <span className="truncate text-xs font-semibold text-slate-900">{c.author}</span>
                  {c.author_role && (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-200/70 px-2 py-0.5 text-[10.5px] text-slate-600">
                      {c.author_role}
                    </span>
                  )}
                  {c.visibility === "Assessor" && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ebf6ff] px-2 py-0.5 text-[10.5px] font-medium text-[#0067d3]">
                      <Lock className="h-2.5 w-2.5" />
                      Assessor visible
                    </span>
                  )}
                </div>
                <span className="shrink-0 whitespace-nowrap text-[11px] text-slate-400">
                  {c.created_at.slice(0, 16).replace("T", " ")}
                </span>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700">{c.body}</p>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-2">
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={`Comment as ${actor}…`}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-full bg-[#f2f3f5] p-0.5 text-[11.5px]">
            {(["Internal", "Assessor"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVisibility(v)}
                className={`rounded-full px-2.5 py-1 font-medium cursor-pointer ${
                  visibility === v ? "bg-white text-[#1f2128] shadow-xs" : "text-[#6e7380]"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={!body.trim() || submitting}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0b5cff] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#094ed4] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            Post comment
          </button>
        </div>
      </form>
    </div>
  );
}
