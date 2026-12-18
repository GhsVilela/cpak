'use client';

import { useState, useRef, useEffect } from 'react';
import { SearchIcon, XIcon } from './icons';

interface GameSearchInputProps {
  onSearch: (query: string) => void;
  placeholder?: string;
}

export default function GameSearchInput({ onSearch, placeholder = 'Search games...' }: GameSearchInputProps) {
  const [value, setValue] = useState('');
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setValue(newValue);

    if (debounceRef.current) clearTimeout(debounceRef.current);

    debounceRef.current = setTimeout(() => {
      onSearch(newValue.trim());
    }, 300);
  };

  const handleClear = () => {
    setValue('');
    if (debounceRef.current) clearTimeout(debounceRef.current);
    onSearch('');
  };

  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-ink-subtle" />
      <input
        type="text"
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        aria-label="Search games"
        className="field !h-11 !rounded-xl !bg-white/[0.035] !pl-10 !pr-10 hover:!bg-white/[0.05]"
      />
      {value && (
        <button
          onClick={handleClear}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-subtle transition hover:bg-white/[0.07] hover:text-ink"
          aria-label="Clear search"
        >
          <XIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
