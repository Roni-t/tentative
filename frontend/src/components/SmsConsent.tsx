import React from 'react';
import { LegalNote, PrivacyLink, TermsLink } from './LegalLinks';

/**
 * An SMS consent checkbox (A2P 10DLC, DEV-185 / DEV-186). Always starts unchecked and is never bundled with
 * agreeing to the terms. The label wording is registered with the carrier campaign, so keep it as written.
 */
export const SmsConsentBox: React.FC<{
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
  required?: boolean;
}> = ({ id, checked, onChange, children, required }) => (
  <label htmlFor={id} className="flex items-start gap-2.5 cursor-pointer select-none">
    <input
      id={id}
      type="checkbox"
      checked={checked}
      required={required}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-white/5 accent-white cursor-pointer"
    />
    <span className="text-xs leading-relaxed text-zinc-300">{children}</span>
  </label>
);

/** The disclosures that go with the boxes: frequency, rates, HELP and STOP, and both policies (new tab). */
export const SmsDisclosure: React.FC<{ id?: string; className?: string }> = ({ id, className = '' }) => (
  <LegalNote id={id} className={className}>
    Msg frequency varies. Msg &amp; data rates may apply. Reply <strong className="text-zinc-400">HELP</strong> for
    help, <strong className="text-zinc-400">STOP</strong> to opt out. <TermsLink /> · <PrivacyLink />
  </LegalNote>
);
