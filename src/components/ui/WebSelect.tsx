import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface WebSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  badgeClass?: string;
}

export interface WebSelectProps {
  options: WebSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
}

/**
 * WebSelect — Dropdown web kustom (bukan bawaan browser) yang responsif di HP dan desktop,
 * mendukung pencarian ketik langsung serta navigasi keyboard.
 */
export const WebSelect: React.FC<WebSelectProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Pilih salah satu',
  ariaLabel,
  searchable = false,
  searchPlaceholder = 'Ketik untuk mencari...',
  emptyText = 'Data tidak ditemukan.',
  disabled = false,
  className = '',
  triggerClassName = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [openUpward, setOpenUpward] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!searchable || !trimmed) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(trimmed) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(trimmed)) ||
        (opt.badge && opt.badge.toLowerCase().includes(trimmed))
    );
  }, [options, query, searchable]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
        setQuery('');
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (triggerRef.current && typeof window !== 'undefined') {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setOpenUpward(spaceBelow < 250 && spaceAbove > spaceBelow);
    }

    if (searchable) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 30);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen, searchable]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      const activeIdx = options.findIndex((opt) => opt.value === value);
      setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0);
    } else {
      setHighlightedIndex(filteredOptions.length > 0 ? 0 : -1);
    }
  }, [query, filteredOptions.length, isOpen, options, value]);

  const handleToggle = () => {
    if (disabled) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (!next) setQuery('');
      return next;
    });
  };

  const handleSelectOption = (optValue: string) => {
    onChange(optValue);
    setIsOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleKeyNavigation = (event: React.KeyboardEvent) => {
    if (!isOpen) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (filteredOptions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = filteredOptions[highlightedIndex >= 0 ? highlightedIndex : 0];
      if (chosen) handleSelectOption(chosen.value);
    }
  };

  return (
    <div ref={containerRef} className={`relative w-full min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        onClick={handleToggle}
        onKeyDown={handleKeyNavigation}
        className={`w-full min-w-0 min-h-11 px-3.5 py-2 bg-white border rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-[#0D5C46] ${
          isOpen
            ? 'border-[#0D5C46] ring-2 ring-[#0D5C46]/15'
            : 'border-slate-300 hover:border-slate-400'
        } ${disabled ? 'opacity-60 cursor-not-allowed bg-slate-100' : ''} ${triggerClassName}`}
      >
        <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
          {selectedOption ? (
            <>
              <div className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#0F172A] truncate">
                  {selectedOption.label}
                </span>
                {selectedOption.subtitle && (
                  <span className="block text-[11px] text-slate-500 truncate leading-tight">
                    {selectedOption.subtitle}
                  </span>
                )}
              </div>
              {selectedOption.badge && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                    selectedOption.badgeClass || 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {selectedOption.badge}
                </span>
              )}
            </>
          ) : (
            <span className="text-sm font-medium text-slate-400 truncate">{placeholder}</span>
          )}
        </div>
        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#0D5C46]' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute left-0 right-0 z-50 bg-white border border-slate-200 rounded-xl shadow-[0_10px_28px_rgba(15,23,42,0.12)] overflow-hidden flex flex-col max-h-72 ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {searchable && (
            <div className="p-2 border-b border-slate-100 bg-slate-50 shrink-0">
              <div className="relative flex items-center bg-white border border-slate-200 rounded-lg px-2.5 focus-within:border-[#0D5C46] focus-within:ring-2 focus-within:ring-[#0D5C46]/15">
                <Search aria-hidden="true" className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyNavigation}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full min-w-0 h-10 px-2 bg-transparent text-base sm:text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Hapus kata pencarian"
                    className="w-8 h-8 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="overflow-y-auto overscroll-contain divide-y divide-slate-100 p-1">
            {filteredOptions.length === 0 ? (
              <div className="py-6 px-3 text-center space-y-1.5">
                <p className="text-xs font-medium text-slate-500">{emptyText}</p>
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#0F172A] cursor-pointer"
                  >
                    Tampilkan semua
                  </button>
                )}
              </div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={`${opt.value}_${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectOption(opt.value)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`w-full min-h-11 px-3 py-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50 text-[#0D5C46]'
                        : isHighlighted
                          ? 'bg-slate-50 text-[#0F172A]'
                          : 'text-[#0F172A] hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span
                        className={`block text-sm truncate ${
                          isSelected ? 'font-bold text-[#0D5C46]' : 'font-medium text-[#0F172A]'
                        }`}
                      >
                        {opt.label}
                      </span>
                      {opt.subtitle && (
                        <span className="block text-[11px] text-slate-500 truncate leading-tight">
                          {opt.subtitle}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            opt.badgeClass || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && <Check aria-hidden="true" className="w-4 h-4 text-[#0D5C46]" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
