'use client';

import { useState } from 'react';

const NPSSO_HELPER_BOOKMARKLET =
  "javascript:(async()=>{try{const r=await fetch('https://ca.account.sony.com/api/v1/ssocookie',{credentials:'include'});const j=await r.json();prompt('Copy your NPSSO token:',j.npsso||JSON.stringify(j));}catch(e){alert('Could not read NPSSO. Sign in to PlayStation first.');}})()";

interface PlayStationNpssoHelpProps {
  onError?: (message: string) => void;
}

export default function PlayStationNpssoHelp({ onError }: PlayStationNpssoHelpProps) {
  const [helperCopied, setHelperCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  const copyNpssoHelper = async () => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(NPSSO_HELPER_BOOKMARKLET);
      setHelperCopied(true);
      setTimeout(() => setHelperCopied(false), 2500);
    } catch {
      const message = 'Could not copy the helper. You can still follow the steps above.';
      setCopyError(message);
      onError?.(message);
    }
  };

  return (
    <div className="notice">
      <div className="min-w-0 space-y-2">
        <p className="font-semibold text-ink">How to get a new NPSSO token:</p>
        <ol className="list-inside list-decimal space-y-1.5">
          <li>
            Sign in to{' '}
            <a
              href="https://store.playstation.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-page-accent hover:underline"
            >
              store.playstation.com
            </a>{' '}
            to authenticate your PlayStation account
          </li>
          <li>
            Visit{' '}
            <a
              href="https://ca.account.sony.com/api/v1/ssocookie"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-page-accent hover:underline"
            >
              ca.account.sony.com/api/v1/ssocookie
            </a>
          </li>
          <li>
            Copy the <code className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-ink">npsso</code>{' '}
            value from the JSON response and paste it in the field above
          </li>
        </ol>
        <p className="pt-1 text-[11px] leading-relaxed text-ink-subtle">
          The NPSSO token expires in ~24 hours but is exchanged for a longer-lived OAuth token (~60 days) when saved.
        </p>
        <div className="space-y-2 border-t border-white/[0.06] pt-3">
          <p className="text-[11px] leading-relaxed text-ink-subtle">
            Optional: copy the helper bookmarklet, save it as a browser bookmark, and click it while on a
            PlayStation page.
          </p>
          <button
            type="button"
            onClick={copyNpssoHelper}
            className="btn btn-secondary w-full text-xs"
          >
            {helperCopied ? 'Helper copied to clipboard' : 'Copy NPSSO helper bookmarklet'}
          </button>
          {copyError && (
            <p role="alert" className="text-[11px] leading-relaxed text-rose-300">
              {copyError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
