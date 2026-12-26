import type { RecordSort } from './recordView';
import { getActiveLocalItem, setActiveLocalItem } from '@/lib/user-storage';

export type ThemePreset = 'dark' | 'light' | 'oled' | 'cyberpunk';
export type FieldPlacement = 'afterDates' | 'afterTechnologies' | 'afterAccounts' | 'afterUrls' | 'customSection' | 'afterNotes';
export const placementLabels: Record<FieldPlacement, string> = {
  afterDates: 'After Request Dates', afterTechnologies: 'After Platforms / AI / Cloud', afterAccounts: 'After Google Account / Local Host',
  afterUrls: 'After Project Dir / Published URL', customSection: 'Custom Fields section (before Notes)', afterNotes: 'After Notes',
};
export interface CustomFieldDef { id: string; name: string; type: string; options?: string[]; placement?: FieldPlacement }

export interface JournalSettings {
  theme: ThemePreset; density: 'comfortable' | 'compact';
  defaultSort: RecordSort; defaultTab: 'projects' | 'todo' | 'ideas' | 'favorites' | 'slh' | 'hidden' | 'settings'; rememberLastRecord: boolean; showHiddenRecords: boolean;
  pdfOrientation: 'portrait' | 'landscape'; exportScope: 'summary' | 'all';
  autoSave: boolean; autoSaveDelay: number; confirmDelete: boolean;
}
export const defaultSettings: JournalSettings = {
  theme: 'dark', density: 'comfortable', defaultSort: 'appName', defaultTab: 'projects', rememberLastRecord: false, showHiddenRecords: false,
  pdfOrientation: 'portrait', exportScope: 'summary', autoSave: true, autoSaveDelay: 500, confirmDelete: true,
};
export const SETTINGS_KEY = 'journal-settings';
const SORT_MIGRATED_KEY = 'journal-sort-migrated-appname-v1';
export function loadSettings(): JournalSettings {
  try {
    const raw = getActiveLocalItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const merged: JournalSettings = { ...defaultSettings, ...parsed };
    if (typeof window !== 'undefined' && !getActiveLocalItem(SORT_MIGRATED_KEY)) {
      if (parsed.defaultSort === 'platform') {
        merged.defaultSort = 'appName';
        setActiveLocalItem(SETTINGS_KEY, JSON.stringify(merged));
      }
      setActiveLocalItem(SORT_MIGRATED_KEY, '1');
    }
    return merged;
  } catch {
    return defaultSettings;
  }
}
export function saveSettings(settings: JournalSettings) { setActiveLocalItem(SETTINGS_KEY, JSON.stringify(settings)); }

export function fieldsAt(fields: CustomFieldDef[], placement: FieldPlacement) {
  return fields.filter(field => (field.placement || 'customSection') === placement);
}
/** Renames a custom field's stored values in every record. */
export function renameFieldInRecords<T extends Record<string, unknown>>(records: T[], from: string, to: string): T[] {
  if (from === to) return records;
  return records.map(record => { const { [from]: value, ...rest } = record; return { ...rest, [to]: value } as T; });
}
export function removeFieldFromRecords<T extends Record<string, unknown>>(records: T[], name: string): T[] {
  return records.map(record => { const { [name]: _removed, ...rest } = record; return rest as T; });
}
