import { create } from "zustand";
import { supabase } from "@/lib/supabase";
import type { StickySourceContext } from "@/lib/sticky-source-context";

export interface Note {
  id: string;
  user_id: string;
  section_id: string | null;
  title: string;
  content: string;
  tags: string[];
  is_pinned: boolean;
  is_locked: boolean;
  versions: any[];
  created_at: string;
  updated_at: string;
  source_app?: string | null;
  source_screen?: string | null;
  source_route?: string | null;
  source_record_id?: string | null;
}

export type NoteUpdateFields = Omit<
  Partial<Note>,
  "id" | "user_id" | "source_app" | "source_screen" | "source_route" | "source_record_id"
>;

const NOTE_SELECT_COLS =
  "id, user_id, section_id, title, content, tags, is_pinned, is_locked, versions, created_at, updated_at, source_app, source_screen, source_route, source_record_id";

function formatMigrationError(err: any): Error {
  const msg = String(err?.message || "");
  const code = String(err?.code || "");
  if (code === "42703" || (msg.includes("source_") && msg.includes("does not exist"))) {
    return new Error(
      "Source-tracking columns are missing in Supabase. Run migration supabase/migrations/20261211_sticky_notes_source_tracking.sql first. Your draft has been kept."
    );
  }
  return err instanceof Error ? err : new Error(msg || "Failed to save note.");
}

export interface Section {
  id: string;
  notebook_id: string;
  name: string;
  user_id: string;
  created_at: string;
}

export interface Notebook {
  id: string;
  name: string;
  user_id: string;
  created_at: string;
}

// Sync state stored in localStorage per section
export interface SectionSyncState {
  enabled: boolean;
  status: 'green' | 'red' | 'none'; // green=synced, red=mismatched/never, none=disabled
  lastSyncedAt?: string;
}

interface NotesState {
  notes: Note[];
  sections: Section[];
  notebooks: Notebook[];
  lastFetchedAt: number;
  lastUserId: string | null;
  lastError: string | null;
  // Per-section sync state (keyed by section id)
  sectionSyncStates: Record<string, SectionSyncState>;
  refresh: (force?: boolean) => Promise<void>;
  createNotebook: (name: string) => Promise<Notebook>;
  deleteNotebook: (id: string) => Promise<void>;
  updateNotebook: (id: string, name: string) => Promise<void>;
  createSection: (notebookId: string, name: string) => Promise<Section>;
  deleteSection: (id: string) => Promise<void>;
  updateSection: (id: string, name: string) => Promise<void>;
  moveSection: (id: string, newNotebookId: string) => Promise<void>;
  createNote: (
    sectionId: string | null,
    title: string,
    content: string,
    tags?: string[],
    source?: StickySourceContext | null
  ) => Promise<string>;
  updateNote: (id: string, updates: NoteUpdateFields) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  setSectionSyncState: (sectionId: string, state: Partial<SectionSyncState>) => void;
  loadSectionSyncStates: () => void;
}

const SYNC_STATES_KEY = 'sticky_notes_section_sync_states';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes session TTL

function loadSyncStatesFromStorage(): Record<string, SectionSyncState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SYNC_STATES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSyncStatesToStorage(states: Record<string, SectionSyncState>) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SYNC_STATES_KEY, JSON.stringify(states));
  } catch {}
}

export const useNotesStore = create<NotesState>((set, get) => ({
  notes: [],
  sections: [],
  notebooks: [],
  lastFetchedAt: 0,
  lastUserId: null,
  lastError: null,
  sectionSyncStates: loadSyncStatesFromStorage(),

  loadSectionSyncStates: () => {
    set({ sectionSyncStates: loadSyncStatesFromStorage() });
  },

  setSectionSyncState: (sectionId: string, state: Partial<SectionSyncState>) => {
    const current = get().sectionSyncStates;
    const existing = current[sectionId] || { enabled: false, status: 'none' };
    const updated = { ...current, [sectionId]: { ...existing, ...state } };
    saveSyncStatesToStorage(updated);
    set({ sectionSyncStates: updated });
  },

  refresh: async (force: boolean = false) => {
    const state = get();
    const now = Date.now();

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        set({ notes: [], sections: [], notebooks: [], lastFetchedAt: 0, lastUserId: null });
        return;
      }

      // Session cache check: only reuse cache if same user AND within 10m TTL
      if (!force && state.lastUserId === user.id && state.lastFetchedAt && (now - state.lastFetchedAt) < CACHE_TTL_MS) {
        return;
      }

      const [notebooksRes, sectionsRes, notesRes] = await Promise.all([
        supabase
          .from("sticky_notebooks")
          .select("id, name, user_id, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("sticky_sections")
          .select("id, notebook_id, name, user_id, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("sticky_notes")
          .select(NOTE_SELECT_COLS)
          .eq("user_id", user.id)
          .order("created_at", { ascending: true }),
      ]);

      if (notebooksRes.error) throw notebooksRes.error;
      if (sectionsRes.error) throw sectionsRes.error;
      if (notesRes.error) throw notesRes.error;

      set({
        notebooks: notebooksRes.data || [],
        sections: sectionsRes.data || [],
        notes: notesRes.data || [],
        lastFetchedAt: Date.now(),
        lastUserId: user.id,
        lastError: null,
      });
    } catch (error) {
      const formatted = formatMigrationError(error);
      console.warn("Sticky Notes refresh error:", formatted.message);
      set({ lastError: formatted.message });
    }
  },

  createNotebook: async (name: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User not authenticated");

    const { data, error } = await supabase
      .from("sticky_notebooks")
      .insert({ name, user_id: user.id })
      .select("id, name, user_id, created_at")
      .single();

    if (error) throw error;
    set((s) => ({ notebooks: [...s.notebooks, data] }));
    return data;
  },

  deleteNotebook: async (id: string) => {
    const { error } = await supabase
      .from("sticky_notebooks")
      .delete()
      .eq("id", id);

    if (error) throw error;
    set((s) => ({
      notebooks: s.notebooks.filter((nb) => nb.id !== id),
      sections: s.sections.filter((sec) => sec.notebook_id !== id),
    }));
  },

  updateNotebook: async (id: string, name: string) => {
    const { error } = await supabase
      .from("sticky_notebooks")
      .update({ name })
      .eq("id", id);

    if (error) throw error;
    set((s) => ({
      notebooks: s.notebooks.map((nb) => (nb.id === id ? { ...nb, name } : nb)),
    }));
  },

  createSection: async (notebookId: string, name: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User not authenticated");

    const { data, error } = await supabase
      .from("sticky_sections")
      .insert({ notebook_id: notebookId, name, user_id: user.id })
      .select("id, notebook_id, name, user_id, created_at")
      .single();

    if (error) throw error;
    set((s) => ({ sections: [...s.sections, data] }));
    return data;
  },

  moveSection: async (id: string, newNotebookId: string) => {
    const { error } = await supabase
      .from("sticky_sections")
      .update({ notebook_id: newNotebookId })
      .eq("id", id);
    if (error) throw error;
    set((s) => ({
      sections: s.sections.map((sec) => (sec.id === id ? { ...sec, notebook_id: newNotebookId } : sec)),
    }));
  },

  deleteSection: async (id: string) => {
    const { error } = await supabase
      .from("sticky_sections")
      .delete()
      .eq("id", id);

    if (error) throw error;
    // Also remove sync state for this section
    const current = get().sectionSyncStates;
    const { [id]: _, ...rest } = current;
    saveSyncStatesToStorage(rest);
    set((s) => ({
      sectionSyncStates: rest,
      sections: s.sections.filter((sec) => sec.id !== id),
    }));
  },

  updateSection: async (id: string, name: string) => {
    const { error } = await supabase
      .from("sticky_sections")
      .update({ name })
      .eq("id", id);

    if (error) throw error;
    set((s) => ({
      sections: s.sections.map((sec) => (sec.id === id ? { ...sec, name } : sec)),
    }));
  },

  createNote: async (
    sectionId: string | null,
    title: string,
    content: string,
    tags: string[] = [],
    source?: StickySourceContext | null
  ) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("User not authenticated");

    const insertPayload: Record<string, any> = {
      section_id: sectionId,
      title,
      content,
      tags,
      user_id: user.id,
      source_app: source?.source_app ?? null,
      source_screen: source?.source_screen ?? null,
      source_route: source?.source_route ?? null,
      source_record_id: source?.source_record_id ?? null,
    };

    const { data, error } = await supabase
      .from("sticky_notes")
      .insert(insertPayload)
      .select(NOTE_SELECT_COLS)
      .single();

    if (error) throw formatMigrationError(error);
    set((s) => ({ notes: [...s.notes, data as Note] }));
    return data.id;
  },

  updateNote: async (id: string, updates: NoteUpdateFields) => {
    // Original source is strictly immutable — strip any source_* keys defensively at runtime
    const safeUpdates: Record<string, any> = { ...updates };
    delete safeUpdates.id;
    delete safeUpdates.user_id;
    delete safeUpdates.source_app;
    delete safeUpdates.source_screen;
    delete safeUpdates.source_route;
    delete safeUpdates.source_record_id;

    const { data, error } = await supabase
      .from("sticky_notes")
      .update(safeUpdates)
      .eq("id", id)
      .select(NOTE_SELECT_COLS)
      .single();

    if (error) throw formatMigrationError(error);
    set((s) => ({
      notes: s.notes.map((n) => (n.id === id ? ({ ...n, ...safeUpdates, ...(data || {}) } as Note) : n)),
    }));
  },

  deleteNote: async (id: string) => {
    const { error } = await supabase
      .from("sticky_notes")
      .delete()
      .eq("id", id);

    if (error) throw error;
    set((s) => ({ notes: s.notes.filter((n) => n.id !== id) }));
  },
}));
