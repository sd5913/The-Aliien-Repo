import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabase/client";
import { clearDraft, isCreateDraft, readDraft, type CreateDraft } from "../utils/drafts";

type Cloud = { content: CreateDraft | null; revision: string; modified: string; conflict: boolean };
type Cache = { value: CreateDraft | null; revision: string | null; savedAt: number; dirty: boolean };

function load(key: string): Cache {
  const value = readDraft(key, isCreateDraft);
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    if (raw?.version === 1 && (value || raw.value === null)) {
      return { value, revision: raw.revision ?? null, savedAt: raw.savedAt, dirty: raw.dirty ?? true };
    }
  } catch { /* Cloud restore can still succeed. */ }
  clearDraft(key);
  return { value: null, revision: null, savedAt: Date.now(), dirty: false };
}

export function useCreationDraft(account: string | undefined, restore: (draft: CreateDraft | null) => void) {
  const [ready, setReady] = useState(false);
  const [conflict, setConflict] = useState<Cloud | null>(null);
  const [failed, setFailed] = useState(false);
  const session = useRef<ReturnType<typeof start> | null>(null);

  function start(id: string) {
    const key = "bothpls:draft:create:" + id + ":new";
    let cache = load(key);
    let busy: Promise<void> | null = null;
    let pending: Cloud | null = null;
    let disposed = false;
    let timer: number | undefined;
    const persist = () => {
      try { localStorage.setItem(key, JSON.stringify({ ...cache, version: 1 })); }
      catch { if (!disposed) setFailed(true); }
    };
    const accept = (cloud: Cloud) => {
      cache = { value: cloud.content, revision: cloud.revision, dirty: false, savedAt: Date.parse(cloud.modified) };
      persist();
      if (!disposed) restore(cache.value);
    };
    async function sync() {
      while (!pending) {
        const snapshot = cache;
        const writing = snapshot.dirty && !!snapshot.revision;
        const { data, error } = await supabase.rpc("creation_draft", {
          p_account: id, p_revision: snapshot.revision, p_write: writing,
          p_content: writing ? snapshot.value : null, p_modified: new Date(snapshot.savedAt).toISOString(),
        });
        if (error || !data || (data.content !== null && !isCreateDraft(data.content))) throw error ?? new Error("Invalid draft");
        const cloud = data as Cloud;
        if (disposed && !cache.dirty) return;
        if (!disposed) setFailed(false);
        if (writing && !cloud.conflict) {
          cache = { ...cache, revision: cloud.revision, dirty: snapshot !== cache };
          persist();
          if (cache.dirty) continue;
          return;
        }
        if (!cache.dirty || (cache.value === null && !cloud.content)) {
          if (cache.revision !== cloud.revision || cache.dirty) accept(cloud);
          return;
        }
        if (cache.revision === cloud.revision || (!cache.revision && !cloud.content)) {
          cache.revision = cloud.revision;
          continue;
        }
        pending = cloud;
        if (!disposed) setConflict(cloud);
      }
    }
    function flush() {
      window.clearTimeout(timer);
      busy ??= sync().catch(() => { if (!disposed) setFailed(true); }).finally(() => {
        busy = null;
        if (!disposed) setReady(true);
      });
      return busy;
    }
    if (cache.value) restore(cache.value);
    queueMicrotask(() => { if (!disposed) void flush(); });
    return {
      flush,
      save(value: CreateDraft | null) {
        cache = { ...cache, value, savedAt: Date.now(), dirty: true };
        persist();
        window.clearTimeout(timer);
        timer = window.setTimeout(flush, 500);
      },
      resolve(local: boolean) {
        if (!pending) return;
        if (local) cache.revision = pending.revision;
        else accept(pending);
        pending = null;
        setConflict(null);
        if (local) void flush();
      },
      async prepare() {
        if (cache.dirty || busy) await flush();
        return !pending && !cache.dirty && cache.value ? cache.revision : null;
      },
      published() {
        disposed = true;
        window.clearTimeout(timer);
        clearDraft(key);
      },
      stop() {
        disposed = true;
        if (cache.dirty && timer !== undefined) void flush();
      },
    };
  }

  useEffect(() => {
    if (!account) return;
    const current = start(account);
    session.current = current;
    window.addEventListener("online", current.flush);
    window.addEventListener("focus", current.flush);
    return () => {
      window.removeEventListener("online", current.flush);
      window.removeEventListener("focus", current.flush);
      current.stop();
      session.current = null;
    };
  }, [account, restore]);

  const save = useCallback((draft: CreateDraft | null) => session.current?.save(draft), []);
  return { ready, failed, conflict, save, session };
}
