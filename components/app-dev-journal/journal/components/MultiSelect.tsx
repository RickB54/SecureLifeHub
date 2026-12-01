// @ts-nocheck
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useSharedOptions } from '../sharedOptions';
import { sanitizeSpelling } from '../backupData';
import { Plus, X, Edit2, Save, Trash2, ChevronDown } from 'lucide-react';

interface AccountMultiDropdownProps {
  label: string;
  option: string;
  accounts: string[];
  allAccounts: string[];
  onChangeAccounts: (next: string[]) => void;
  onAddCustomAccount: () => void;
}

function AccountMultiDropdown({
  label,
  option,
  accounts,
  allAccounts,
  onChangeAccounts,
  onAddCustomAccount,
}: AccountMultiDropdownProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [geom, setGeom] = useState({
    isMobile: false,
    top: 0,
    left: 8,
    maxHeight: 320,
  });

  useEffect(() => {
    if (!open) return;

    const computePos = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 640) {
        const next = { isMobile: true, top: 0, left: 0, maxHeight: Math.floor(vh * 0.68) };
        setGeom(prev =>
          prev.isMobile === next.isMobile && prev.maxHeight === next.maxHeight ? prev : next
        );
        return;
      }
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const margin = 8;
      const panelWidth = Math.min(280, vw - margin * 2);
      const left = Math.max(margin, Math.min(rect.left, vw - panelWidth - margin));
      const spaceBelow = vh - rect.bottom - margin;
      const spaceAbove = rect.top - margin;
      const flipUp = spaceBelow < 200 && spaceAbove > spaceBelow;
      const available = Math.max(140, (flipUp ? spaceAbove : spaceBelow) - 6);
      const maxHeight = Math.min(Math.floor(vh * 0.65), available);
      const top = flipUp
        ? Math.max(margin, rect.top - maxHeight - 6)
        : Math.min(vh - maxHeight - margin, rect.bottom + 6);
      const next = {
        isMobile: false,
        top: Math.round(top),
        left: Math.round(left),
        maxHeight: Math.round(maxHeight),
      };
      setGeom(prev =>
        prev.isMobile === next.isMobile &&
        prev.top === next.top &&
        prev.left === next.left &&
        prev.maxHeight === next.maxHeight
          ? prev
          : next
      );
    };

    computePos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', computePos);
    window.addEventListener('orientationchange', computePos);
    window.addEventListener('scroll', computePos, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', computePos);
      window.removeEventListener('orientationchange', computePos);
      window.removeEventListener('scroll', computePos, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  // Preserve any legacy/custom account already saved on this item even if not in allAccounts
  const mergedOptions = Array.from(new Set([...allAccounts, ...accounts]));

  const toggleAccount = (acct: string) => {
    if (accounts.includes(acct)) {
      onChangeAccounts(accounts.filter(a => a !== acct));
    } else {
      onChangeAccounts([...accounts, acct]);
    }
  };

  const triggerText =
    accounts.length === 0
      ? 'Account…'
      : accounts.length === 1
        ? accounts[0]
        : `${accounts[0]} +${accounts.length - 1}`;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(v => !v);
        }}
        aria-label={`${label} ${option} accounts`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Tick every account used for this item"
        className={`ml-2 bg-gray-700 hover:bg-gray-600/90 border rounded text-xs px-1.5 py-0.5 max-w-[7.5rem] inline-flex items-center justify-between gap-1 cursor-pointer transition-colors ${
          accounts.length > 0 ? 'border-blue-400/60 text-blue-200' : 'border-gray-600 text-gray-200'
        }`}
      >
        <span className="truncate">{triggerText}</span>
        <ChevronDown size={12} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <>
          {geom.isMobile && (
            <div
              className="fixed inset-0 z-[99998] bg-black/65 backdrop-blur-[2px]"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
          )}
          <div
            ref={panelRef}
            role="dialog"
            aria-modal={geom.isMobile ? 'true' : undefined}
            aria-label={`${label} ${option} accounts`}
            style={
              geom.isMobile
                ? { maxHeight: `${geom.maxHeight}px` }
                : {
                    position: 'fixed',
                    top: `${geom.top}px`,
                    left: `${geom.left}px`,
                    width: 'min(280px, calc(100vw - 16px))',
                    maxHeight: `${geom.maxHeight}px`,
                  }
            }
            className={
              geom.isMobile
                ? 'fixed inset-x-0 bottom-0 z-[99999] w-full rounded-t-2xl bg-gray-900 border-t border-gray-700 shadow-2xl p-3 flex flex-col overflow-hidden text-gray-100'
                : 'z-[99999] rounded-lg bg-gray-900 border border-gray-700 shadow-2xl p-2 flex flex-col overflow-hidden text-gray-100'
            }
          >
            <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5 mb-1 border-b border-gray-700 shrink-0">
              <span className="text-xs font-semibold text-gray-200 truncate" title={`${option} accounts`}>
                {option} — Accounts
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {accounts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeAccounts([])}
                    className="text-[11px] font-semibold text-blue-300 hover:text-blue-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                {geom.isMobile && (
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-y-auto overflow-x-hidden space-y-0.5 pr-0.5 min-h-0">
              {mergedOptions.map(acct => {
                const checked = accounts.includes(acct);
                return (
                  <label
                    key={acct}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer transition-colors ${
                      checked ? 'bg-blue-500/20 text-blue-100' : 'text-gray-200 hover:bg-gray-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAccount(acct)}
                      className="rounded accent-blue-500 cursor-pointer shrink-0"
                    />
                    <span className="truncate">{acct}</span>
                  </label>
                );
              })}
            </div>

            <div className="pt-1.5 mt-1 border-t border-gray-700 shrink-0">
              <button
                type="button"
                onClick={onAddCustomAccount}
                className="w-full text-left px-2 py-1.5 rounded text-xs font-medium text-blue-300 hover:bg-gray-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={12} className="shrink-0" />
                <span>Custom…</span>
              </button>
            </div>
          </div>
        </>,
        document.body
      )}
    </>
  );
}

interface MultiSelectProps {
  label: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
  customValue?: string;
  onCustomChange?: (value: string) => void;
  accountOptions?: string[];
}

export default function MultiSelect({
  label,
  options,
  selected,
  onChange,
  customValue,
  onCustomChange,
  accountOptions,
}: MultiSelectProps) {
  const shared = useSharedOptions();
  const [customDraft, setCustomDraft] = useState('');
  const draft = customValue ?? customDraft;
  // Selected entries are stored as "Item", "Item, Account", or "Item, Account1, Account2, ..."
  const findEntry = (option: string) =>
    selected.find(item => item === option || item.startsWith(option + ', '));
  const isChecked = (option: string) => findEntry(option) !== undefined;
  const getAccounts = (option: string): string[] => {
    const entry = findEntry(option);
    if (!entry || entry === option) return [];
    const rest = entry.slice(option.length + 2);
    return Array.from(
      new Set(
        rest
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      )
    );
  };
  const [customAccounts, setCustomAccounts] = useState<string[]>([]);
  const allAccounts = accountOptions
    ? (shared ? shared.options('Google Account', accountOptions) : [...new Set([...accountOptions, ...customAccounts])])
    : [];
  const handleAccountsChange = (option: string, nextAccounts: string[]) => {
    const clean = Array.from(new Set(nextAccounts.map(a => a.trim()).filter(Boolean)));
    const newEntry = clean.length > 0 ? `${option}, ${clean.join(', ')}` : option;
    const idx = selected.findIndex(item => item === option || item.startsWith(option + ', '));
    if (idx >= 0) {
      const copy = [...selected];
      copy[idx] = newEntry;
      onChange(copy);
    } else {
      onChange([...selected, newEntry]);
    }
  };
  const handleAddCustomAccount = (option: string) => {
    const typed = window.prompt('Enter a custom account name:')?.trim();
    if (!typed) return;
    const account = sanitizeSpelling(typed);
    shared?.add('Google Account', account);
    if (!shared && !allAccounts.includes(account)) setCustomAccounts(prev => [...prev, account]);
    const current = getAccounts(option);
    if (!current.includes(account)) {
      handleAccountsChange(option, [...current, account]);
    }
  };

  const [showCustomInput, setShowCustomInput] = useState(false);
  const [editingOptions, setEditingOptions] = useState(false);
  const [newOption, setNewOption] = useState('');
  const [localOptions, setLocalOptions] = useState(() => [...new Set([...options, ...selected.map(item => item.split(', ')[0])])]);

  const visibleOptions = shared ? shared.options(label, options) : localOptions;
  useEffect(() => { if (!shared) setLocalOptions([...new Set([...options, ...selected.map(item => item.split(', ')[0])])]); }, [options, selected, shared]);

  const handleCheckboxChange = (option: string) => {
    const newSelected = isChecked(option)
      ? selected.filter(item => item !== option && !item.startsWith(option + ', '))
      : [...selected, option];
    onChange(newSelected);
  };

  const handleCustomSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && draft.trim()) {
      e.preventDefault();
      const value = sanitizeSpelling(draft.trim());
      shared?.add(label, value);
      onCustomChange?.('');
      setCustomDraft('');
      onChange([...new Set([...selected, value])]);
      setShowCustomInput(false);
      // Add the new option to the local options
      setLocalOptions(prev => [...new Set([...prev, value])]);
    }
  };

  const handleAddOption = (e: React.FormEvent) => {
    e.preventDefault();
    if (newOption.trim()) {
      const value = sanitizeSpelling(newOption.trim());
      shared?.add(label, value);
      setLocalOptions(prev => [...new Set([...prev, value])]);
      setNewOption('');
    }
  };

  const handleDeleteOption = (optionToDelete: string) => {
    if (shared) { shared.remove(label, optionToDelete); return; }
    setLocalOptions(prev => prev.filter(option => option !== optionToDelete));
    // Also remove from selected if it was selected
    if (isChecked(optionToDelete)) {
      onChange(selected.filter(item => item !== optionToDelete && !item.startsWith(optionToDelete + ', ')));
    }
  };

  // Split options into two rows
  const halfLength = Math.ceil(visibleOptions.length / 2);
  const firstRow = visibleOptions.slice(0, halfLength);
  const secondRow = visibleOptions.slice(halfLength);

  const renderOptionRow = (option: string) => {
    const accts = getAccounts(option);
    return (
      <div key={option} className="flex items-center justify-between group">
        <label className="flex items-center space-x-2 flex-1 min-w-0">
          <input
            type="checkbox"
            checked={isChecked(option)}
            onChange={() => handleCheckboxChange(option)}
            className="rounded bg-gray-700 shrink-0"
          />
          <span className="break-words">
            {option}
            {accts.length > 0 && <span className="text-blue-300">, {accts.join(', ')}</span>}
          </span>
        </label>
        {accountOptions && (
          <AccountMultiDropdown
            label={label}
            option={option}
            accounts={accts}
            allAccounts={allAccounts}
            onChangeAccounts={(next) => handleAccountsChange(option, next)}
            onAddCustomAccount={() => handleAddCustomAccount(option)}
          />
        )}
        {editingOptions && (
          <Button
            aria-label={`Delete ${label} option ${option}`}
            title={`Delete ${option} from all records`}
            onClick={() => handleDeleteOption(option)}
            variant="ghost" size="icon" className="text-destructive"
          >
            <Trash2 size={14} />
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2 journal-field-section" data-section={label}>
      <div className="flex justify-between items-center">
        <label className="block text-sm font-medium">{label}</label>
        <Button
          onClick={() => setEditingOptions(!editingOptions)}
          className="text-blue-400 hover:text-blue-300 p-1"
          aria-label={`${editingOptions ? "Save" : "Edit"} ${label} options`}
          title={editingOptions ? "Save changes" : "Edit options"}
        >
          {editingOptions ? <Save size={16} /> : <Edit2 size={16} />}
        </Button>
      </div>
      
      <div className="space-y-2 bg-gray-800 p-3 rounded">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            {firstRow.map(renderOptionRow)}
          </div>
          <div className="space-y-2">
            {secondRow.map(renderOptionRow)}
          </div>
        </div>
        
        {editingOptions && (
          <form onSubmit={handleAddOption} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newOption}
              onChange={(e) => setNewOption(e.target.value)}
              placeholder="Add new option..."
              className="flex-1 bg-gray-700 rounded p-2"
            />
            <Button
              type="submit"
              className="bg-blue-600 p-2 rounded hover:bg-blue-500"
              disabled={!newOption.trim()}
            >
              <Plus size={16} />
            </Button>
          </form>
        )}

        {!editingOptions && (
          <>
            {showCustomInput ? (
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => { setCustomDraft(e.target.value); onCustomChange?.(e.target.value); }}
                  onKeyDown={handleCustomSubmit}
                  placeholder="Type and press Enter"
                  className="flex-1 bg-gray-700 rounded p-2"
                  autoFocus
                />
                <Button
                  onClick={() => setShowCustomInput(false)}
                  className="p-2 text-gray-400 hover:text-white"
                >
                  <X size={16} />
                </Button>
              </div>
            ) : (
              <Button
                onClick={() => setShowCustomInput(true)}
                className="flex items-center gap-1 text-blue-400 hover:text-blue-300 mt-2"
              >
                <Plus size={16} /> Add Custom
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}