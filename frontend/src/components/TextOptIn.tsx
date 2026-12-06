import React, { useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { CodeEntry } from './auth/CodeEntry';
import { SmsConsentBox, SmsDisclosure } from './SmsConsent';

interface TextOptInProps {
  editToken: string;
  onDone: () => void;
}

/**
 * Shown after someone saves their availability (DEV-65, DEV-185). They can sign up for texts about the event:
 * 1. phone number, the required texts box and the optional host-updates box (both start unchecked)
 * 2. the code we text, so a typo doesn't text a stranger
 * 3. ask before making an account: "save this to an account?" or, if the number has one, "log in to add it?"
 */
export const TextOptIn: React.FC<TextOptInProps> = ({ editToken, onDone }) => {
  const { refreshUser } = useAuth();
  const [step, setStep] = useState<'phone' | 'code' | 'account' | 'done'>('phone');
  const [phone, setPhone] = useState('');
  const [textsOptIn, setTextsOptIn] = useState(false);
  const [hostUpdates, setHostUpdates] = useState(false);
  const [code, setCode] = useState('');
  const [codeRejected, setCodeRejected] = useState(false);
  const [maskedPhone, setMaskedPhone] = useState('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [hasAccount, setHasAccount] = useState(false);
  const [claim, setClaim] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.requestInviteePhoneCode(editToken, phone);
      setMaskedPhone(res.phone_masked);
      setExpiresAt(Date.now() + res.expires_in_seconds * 1000);
      setStep('code');
    } catch (err: any) {
      setError(err.message || 'Could not send the code');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.verifyInviteePhone(editToken, phone, code, textsOptIn, hostUpdates);
      setHasAccount(res.has_account);
      setClaim(res.account_claim);
      setStep('account');
    } catch (err: any) {
      setError(err.message || 'That code did not work');
      setCodeRejected(true);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const saveToAccount = async () => {
    setBusy(true);
    setError('');
    try {
      await api.saveInviteeToAccount(editToken, claim);
      await refreshUser();
      setMessage("Done. You're logged in. Log in with this number anytime to see all your events.");
      setStep('done');
    } catch (err: any) {
      setError(err.message || 'Could not save this to an account');
    } finally {
      setBusy(false);
    }
  };

  const notNow = () => {
    setMessage("Done. We'll text you when the time is set.");
    setStep('done');
  };

  const primary =
    'px-5 py-2 rounded-full text-xs font-bold bg-white text-black hover:bg-zinc-200 disabled:opacity-50 cursor-pointer';

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-white/10 space-y-5">
        {step === 'phone' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCode();
            }}
            className="space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-white">Your availability is saved</h2>
              <p className="text-xs text-zinc-400 mt-1">Want a text when the time is set?</p>
            </div>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(972) 555-0142"
              aria-label="Phone number"
              aria-describedby="optin-terms"
              className="w-full px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-white text-sm"
            />
            <div className="space-y-2.5">
              <SmsConsentBox id="texts-opt-in" checked={textsOptIn} onChange={setTextsOptIn} required>
                Text me about events I&apos;m invited to on Tentative, including response reminders, final times,
                cancellations and changes.
              </SmsConsentBox>
              <SmsConsentBox id="host-updates-opt-in" checked={hostUpdates} onChange={setHostUpdates}>
                Also text me updates from the host.
              </SmsConsentBox>
              <SmsDisclosure id="optin-terms" className="pl-[26px]" />
            </div>
            {error && <p className="text-xs text-red-300">{error}</p>}
            <div className="flex items-center justify-between">
              <button type="button" onClick={onDone} className="text-xs text-zinc-400 hover:text-white cursor-pointer">
                No thanks
              </button>
              <button type="submit" disabled={busy || !textsOptIn} className={primary}>
                {busy ? 'Sending...' : 'Text me a code'}
              </button>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={verify} className="space-y-4">
            <CodeEntry
              code={code}
              onChange={(value) => {
                setCode(value);
                setCodeRejected(false);
              }}
              invalid={codeRejected}
              expiresAt={expiresAt}
              maskedPhone={maskedPhone}
              onResend={sendCode}
              resending={busy}
              disabled={busy}
            />
            {error && <p className="text-xs text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="w-full px-5 py-2.5 rounded-full text-xs font-bold bg-white text-black hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Checking...' : 'Confirm'}
            </button>
          </form>
        )}

        {step === 'account' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-bold text-white">You&apos;re signed up for texts</h2>
              <p className="text-xs text-zinc-400 mt-1">
                {hasAccount
                  ? 'This number has an account. Log in to add this response to it?'
                  : 'Save this to an account so you can see all your events?'}
              </p>
            </div>
            {error && <p className="text-xs text-red-300">{error}</p>}
            <div className="flex items-center justify-between">
              <button type="button" onClick={notNow} className="text-xs text-zinc-400 hover:text-white cursor-pointer">
                Not now
              </button>
              <button type="button" onClick={saveToAccount} disabled={busy} className={primary}>
                {busy ? 'Saving...' : hasAccount ? 'Log in' : 'Create account'}
              </button>
            </div>
          </div>
        )}

        {step === 'done' && (
          <div className="space-y-4">
            <p className="text-sm text-white">{message}</p>
            <button onClick={onDone} className={primary}>
              See the heatmap
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
