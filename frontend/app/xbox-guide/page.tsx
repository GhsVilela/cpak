'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangleIcon, ChevronLeftIcon, XboxMark } from '../../components/icons';

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section className="panel p-4 sm:p-5">
      <div className="flex gap-3.5 sm:gap-4">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[rgb(var(--xbox-accent-rgb)/0.25)] bg-[rgb(var(--xbox-accent-rgb)/0.1)] text-xs font-bold text-[var(--xbox-accent)]">
          {number}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="mb-2.5 text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
          <div className="space-y-2.5 text-[13px] leading-relaxed text-ink-muted">{children}</div>
        </div>
      </div>
    </section>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice notice-warning">
      <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2.5 break-words [overflow-wrap:anywhere]">
        {children}
      </div>
    </div>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="min-w-0 max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-md border border-white/[0.07] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] text-ink">
      {children}
    </code>
  );
}

function CodeBlock({ children }: { children: React.ReactNode }) {
  return (
    <pre className="max-w-full overflow-x-auto whitespace-pre rounded-xl border border-white/[0.07] bg-black/25 p-4 font-mono text-[11px] leading-relaxed text-ink">
      {children}
    </pre>
  );
}

export default function XboxGuidePage() {
  const router = useRouter();

  const [nasHost, setNasHost] = useState('<nas-ip>');
  const [nasPort, setNasPort] = useState('<port>');
  const [isHttps, setIsHttps] = useState(false);

  useEffect(() => {
    const host = window.location.hostname;
    const port = window.location.port;
    const https = window.location.protocol === 'https:';
    setNasHost(host);
    // If on a default port (80/443), port string is empty - make it explicit
    setNasPort(port || (https ? '443' : '80'));
    setIsHttps(https);
  }, []);

  const isLocalhost = nasHost === 'localhost' || nasHost === '127.0.0.1';
  // Callback URL using the protocol and address the user is currently on
  const currentCallbackUrl = `${isHttps ? 'https' : 'http'}://${nasHost}${nasPort !== (isHttps ? '443' : '80') ? `:${nasPort}` : ''}/api/auth/xbox/callback`;
  // HTTPS callback URL for options E/F - keep same host, assume port 443 mapping
  const httpsCallbackUrl = `https://${nasHost}:${nasPort}/api/auth/xbox/callback`;

  return (
    <div data-platform="xbox" className="mx-auto max-w-5xl pb-4">
      {/* Header */}
      <div className="mb-6">
        <button
          onClick={() => router.back()}
          className="group mb-5 inline-flex items-center gap-1.5 rounded-lg py-1 text-[13px] font-semibold text-ink-muted transition hover:text-ink"
        >
          <ChevronLeftIcon className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          Back
        </button>

        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/[0.075] bg-page-accent text-page-accent">
            <XboxMark className="h-6 w-6" />
          </span>
          <div>
            <p className="eyebrow mb-1">Xbox setup</p>
            <h1 className="page-title">Xbox OAuth Setup Guide</h1>
          </div>
        </div>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
          Follow these steps to create an Entra app registration and configure Xbox sign-in for cpak.
        </p>
      </div>

      <div className="panel mb-6 border border-[var(--xbox-accent)]/35 p-5 sm:p-6">
        <h2 className="section-title mb-2 text-lg text-[var(--xbox-accent)]">Option A — Device-code sign-in (recommended)</h2>
        <p className="mb-3 text-[13px] leading-relaxed text-ink-muted">
          Device-code sign-in works on any self-hosted hostname and does not need a client secret or redirect URI.
          cpak shows a short code; you enter it at Microsoft&apos;s official device-login page.
        </p>
        <ol className="list-inside list-decimal space-y-1.5 text-[13px] leading-relaxed text-ink-muted">
          <li>In <a href="https://entra.microsoft.com" target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--xbox-accent)] hover:underline">entra.microsoft.com</a>, create an app registration.</li>
          <li>Under <strong className="text-ink">Supported account types</strong>, choose an option that includes <strong className="text-ink">personal Microsoft accounts</strong>.</li>
          <li>Open <strong className="text-ink">Authentication</strong> and enable <strong className="text-ink">Allow public client flows</strong>.</li>
          <li>Do <strong className="text-ink">not</strong> create a client secret or redirect URI for this mode.</li>
          <li>Copy the <strong className="text-ink">Application (client) ID</strong> and paste it into cpak&apos;s Settings → Xbox OAuth Settings.</li>
        </ol>
        <p className="mt-3 text-xs text-ink-subtle">
          The Setup page automatically uses device-code sign-in when a Client ID is present but no secret/redirect URI is configured.
        </p>
      </div>

      <div className="mb-4">
        <h2 className="section-title text-lg text-ink">Option B — Redirect URI flow</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
          Use the steps below if you want to configure a confidential app with a client secret and redirect URI.
        </p>
      </div>

      {/* Steps */}
      <div className="space-y-3.5">

        {/* Step 1 */}
        <Step number={1} title="Create a Free Azure Account">
          <p>
            Go to{' '}
            <a href="https://azure.microsoft.com/free" target="_blank" rel="noopener noreferrer" className="text-[var(--xbox-accent)] hover:underline">
              azure.microsoft.com/free
            </a>{' '}
            and sign up for a free account using your personal Microsoft account.
          </p>
          <Note>
            A free Azure account is sufficient. No paid subscription or credit card charge is needed for app registrations.
          </Note>
        </Step>

        {/* Step 2 */}
        <Step number={2} title="Register a New Application">
          <ol className="space-y-2 list-none">
            <li>
              1. Go to{' '}
              <a href="https://entra.microsoft.com" target="_blank" rel="noopener noreferrer" className="text-[var(--xbox-accent)] hover:underline">
                entra.microsoft.com
              </a>
            </li>
            <li>2. In the left sidebar, navigate to <strong className="text-white">Applications → App registrations</strong></li>
            <li>3. Click <strong className="text-white">New registration</strong></li>
            <li>4. Fill in the form:
              <ul className="mt-2 ml-4 space-y-1.5">
                <li>• <strong className="text-white">Name:</strong> anything you like, e.g. <Code>cpak</Code></li>
                <li>• <strong className="text-white">Supported account types:</strong> select <Code>Accounts in this organizational directory only (Default Directory only – Single tenant)</Code></li>
                <li>• <strong className="text-white">Redirect URI:</strong> choose <Code>Web</Code> and enter your redirect URI (see note below)</li>
              </ul>
            </li>
            <li>5. Click <strong className="text-white">Register</strong></li>
          </ol>
          <Note>
            <strong>Redirect URI - important:</strong> Microsoft requires HTTPS for any redirect URI that is not <Code>localhost</Code>.
            Depending on how you are running cpak, choose one of the options below:
            <ul className="mt-2 space-y-3 list-none">
              <li>
                <strong className="text-amber-200">Option A - running on this machine (localhost)</strong><br />
                Use <Code>{`http://localhost:${isLocalhost ? nasPort : '8000'}/api/auth/xbox/callback`}</Code>. HTTP is allowed for localhost on any port. Access cpak via <Code>{`http://localhost:${isLocalhost ? nasPort : '8000'}`}</Code> when adding your Xbox profile.
              </li>
              <li>
                <strong className="text-amber-200">Option B - local port-forward from your desktop to the NAS</strong><br />
                Forward a local port on your desktop to cpak running on the NAS, then register <Code>http://localhost:8000/api/auth/xbox/callback</Code>.
                Open cpak via <Code>http://localhost:8000</Code>, complete sign-in, then remove the rule. Subsequent syncs do not use OAuth.
                <div className="mt-3 space-y-3 text-xs">
                  <div>
                    <span className="text-ink-subtle uppercase tracking-wide font-semibold">SSH tunnel (any OS)</span>
                    <div className="mt-1 space-y-1">
                      <div className="flex items-start gap-2"><span className="text-emerald-400 shrink-0">Create</span><Code>{`ssh -L 8000:localhost:${nasPort} user@${nasHost}`}</Code></div>
                      <div className="flex items-start gap-2"><span className="text-rose-300 shrink-0">Undo</span><span className="text-ink-subtle">Close the terminal / Ctrl+C</span></div>
                    </div>
                  </div>
                  <div>
                    <span className="text-ink-subtle uppercase tracking-wide font-semibold">Windows - netsh (run as Administrator)</span>
                    <div className="mt-1 space-y-1">
                      <div className="flex items-start gap-2"><span className="text-emerald-400 shrink-0">Create</span><Code>{`netsh interface portproxy add v4tov4 listenport=8000 listenaddress=127.0.0.1 connectport=${nasPort} connectaddress=${nasHost}`}</Code></div>
                      <div className="flex items-start gap-2"><span className="text-rose-300 shrink-0">Undo</span><Code>netsh interface portproxy delete v4tov4 listenport=8000 listenaddress=127.0.0.1</Code></div>
                    </div>
                  </div>
                  <div>
                    <span className="text-ink-subtle uppercase tracking-wide font-semibold">macOS - pfctl</span>
                    <div className="mt-1 space-y-1">
                      <div className="flex items-start gap-2"><span className="text-emerald-400 shrink-0">Create</span><Code>{`echo "rdr pass on lo0 proto tcp from any to 127.0.0.1 port 8000 -> ${nasHost} port ${nasPort}" | sudo pfctl -ef -`}</Code></div>
                      <div className="flex items-start gap-2"><span className="text-rose-300 shrink-0">Undo</span><Code>sudo pfctl -F all -f /etc/pf.conf</Code></div>
                    </div>
                  </div>
                  <div>
                    <span className="text-ink-subtle uppercase tracking-wide font-semibold">Linux - socat</span>
                    <div className="mt-1 space-y-1">
                      <div className="flex items-start gap-2"><span className="text-emerald-400 shrink-0">Create</span><Code>{`socat TCP-LISTEN:8000,bind=127.0.0.1,fork TCP:${nasHost}:${nasPort}`}</Code></div>
                      <div className="flex items-start gap-2"><span className="text-rose-300 shrink-0">Undo</span><span className="text-ink-subtle">Kill the socat process (Ctrl+C or pkill socat)</span></div>
                    </div>
                  </div>
                </div>
                <div className="mt-2 text-ink-subtle text-xs">The commands above are pre-filled with <Code>{nasHost}</Code> and port <Code>{nasPort}</Code> detected from the address bar.</div>
                <div className="mt-2 min-w-0 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2.5 text-xs leading-relaxed text-rose-200/85 break-words [overflow-wrap:anywhere]">
                  <strong>SSH &quot;administratively prohibited&quot; error?</strong> Your NAS has TCP forwarding disabled in sshd_config, common on Synology, QNAP, and similar appliances, on truenas scale this can be enabled in the UI. Use the <strong>netsh / pfctl / socat</strong> approach above, or switch to <strong>Option C</strong> or <strong>Option D</strong>.
                </div>
              </li>
              <li>
                <strong className="text-amber-200">Option C - self-signed certificate (built-in)</strong><br />
                cpak includes built-in support for self-signed HTTPS via Caddy&apos;s internal CA. Set the environment variable
                <div className="mt-1 mb-1"><Code>HTTPS_MODE=self-signed</Code></div>
                when running the container. Caddy will serve HTTPS on port 443 and automatically redirect port 80 to HTTPS. Map port 443 in your container, e.g.{' '}
                <Code>{`-p ${nasPort}:443`}</Code>, then register
                <div className="mt-1 mb-1"><Code>{httpsCallbackUrl}</Code></div>
                as the redirect URI. The first time you open cpak your browser will show an &quot;untrusted certificate&quot; warning, click <strong className="text-amber-200">Advanced → Proceed</strong> to accept it. After that, the OAuth sign-in flow will work normally because the browser has already accepted the certificate exception.
              </li>
              <li>
                <strong className="text-amber-200">Option D - your own certificate (Let&apos;s Encrypt, ZeroSSL, corporate CA…)</strong><br />
                If you already have a valid certificate for your domain or IP, set{' '}
                <Code>HTTPS_MODE=custom-cert</Code> and mount the PEM files into the container:
                <div className="mt-2 space-y-1 text-xs">
                  <div className="flex items-start gap-2"><span className="text-ink-subtle shrink-0">cert</span><Code>-v /path/to/cert.pem:/etc/caddy/tls/cert.pem:ro</Code></div>
                  <div className="flex items-start gap-2"><span className="text-ink-subtle shrink-0">key</span><Code>-v /path/to/key.pem:/etc/caddy/tls/key.pem:ro</Code></div>
                </div>
                <div className="mt-2">Register <Code>{httpsCallbackUrl}</Code> as the redirect URI. Because the certificate is trusted by browsers, no warning is shown and Microsoft will also accept the redirect URI without issues.</div>
              </li>
            </ul>
          </Note>
        </Step>

        {/* Step 3 */}
        <Step number={3} title="Copy the Application (Client) ID">
          <p>
            After the app is created you will land on its Overview page. Find and copy the{' '}
            <strong className="text-white">Application (client) ID</strong> - it looks like{' '}
            <Code>xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx</Code>.
          </p>
          <p>This is the <strong className="text-white">Client ID</strong> you will paste into cpak Settings.</p>
        </Step>

        {/* Step 4 */}
        <Step number={4} title="Create a Client Secret">
          <ol className="space-y-2 list-none">
            <li>1. In the left sidebar of your app, click <strong className="text-white">Certificates &amp; secrets</strong></li>
            <li>2. Under <strong className="text-white">Client secrets</strong>, click <strong className="text-white">New client secret</strong></li>
            <li>3. Add a description (e.g. <Code>cpak</Code>) and choose an expiry. Click <strong className="text-white">Add</strong></li>
            <li>4. Copy the <strong className="text-white">Value</strong> column immediately - it is only shown once</li>
          </ol>
          <Note>
            Copy the <strong>Value</strong>, not the Secret ID. The value will start with random characters and contain letters, numbers and symbols.
          </Note>
        </Step>

        {/* Step 5 */}
        <Step number={5} title="Update the Manifest">
          <p>
            Two manifest settings must be updated so that personal Microsoft accounts (Xbox live accounts) can sign in.
          </p>
          <ol className="space-y-3 list-none mt-3">
            <li>
              1. In the left sidebar click <strong className="text-white">Manifest</strong>
            </li>
            <li>
              2. Find <Code>requestedAccessTokenVersion</Code> inside the <Code>api</Code> object and set it to <Code>2</Code>:
              <div className="mt-2">
                <CodeBlock>{`"api": {
  "acceptMappedClaims": null,
  "knownClientApplications": [],
  "requestedAccessTokenVersion": 2,
  "oauth2PermissionScopes": [],
  "preAuthorizedApplications": []
}`}</CodeBlock>
              </div>
            </li>
            <li>
              3. Find <Code>signInAudience</Code> at the top level and set it to <Code>AzureADandPersonalMicrosoftAccount</Code>:
              <div className="mt-2">
                <CodeBlock>{`"signInAudience": "AzureADandPersonalMicrosoftAccount",`}</CodeBlock>
              </div>
            </li>
            <li>4. Click <strong className="text-white">Save</strong></li>
          </ol>
          <Note>
            Without these two changes Xbox / personal Microsoft accounts will be rejected during sign-in.
          </Note>
        </Step>

        {/* Step 6 */}
        <Step number={6} title="Enter the Credentials in cpak">
          <p>Go back to <strong className="text-white">Settings → Xbox OAuth Settings</strong> and fill in:</p>
          <ul className="mt-2 ml-4 space-y-1.5">
            <li>• <strong className="text-white">Application (Client) ID</strong> - from Step 3</li>
            <li>• <strong className="text-white">Client Secret</strong> - the Value from Step 4</li>
            <li>• <strong className="text-white">Redirect URI</strong> - the same URI you registered in Step 2</li>
          </ul>
          <p className="mt-2">Click <strong className="text-white">Save Xbox Settings</strong>, then add your Xbox profile and sign in.</p>
        </Step>

      </div>

      {/* Footer back button */}
      <div className="mt-8 border-t border-white/[0.06] pt-5">
        <button onClick={() => router.back()} className="btn btn-secondary">
          <ChevronLeftIcon className="h-4 w-4" />
          Back to Settings
        </button>
      </div>
    </div>
  );
}
