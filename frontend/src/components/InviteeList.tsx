import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, QrCode, Share, UserMinus } from 'lucide-react';
import { api } from '../api/client';
import { Event, Invitee, RsvpStatus } from '../types';
import { useToast } from '../context/ToastContext';
import { QrLink, QrModal } from './QrModal';
import { Modal } from './Modal';
import { shortDateInZone, timeInZone, zoneName } from '../utils/zoned';

interface InviteeListProps {
  event: Event;
}

// Status pills are outlines: colored border and text, no fill
export const pill = 'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 max-sm:px-2 py-0.5 text-[11px] font-medium';
export const RESPONSE_PILL = {
  responded: `${pill} border-emerald-400/60 text-emerald-300`,
  waiting: `${pill} border-zinc-600 text-zinc-400`,
};
// After the host picks a time the column shows RSVPs: going green, maybe white, not going red, no answer gray
export const RSVP_PILL: Record<RsvpStatus, { label: string; className: string }> = {
  going: { label: 'Going', className: `${pill} border-emerald-400/60 text-emerald-300` },
  maybe: { label: 'Maybe', className: `${pill} border-white/60 text-white` },
  not_going: { label: 'Not going', className: `${pill} border-red-400/60 text-red-300` },
};

const iconButton =
  'w-8 h-8 inline-flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer';

export const InviteeList: React.FC<InviteeListProps> = ({ event }) => {
  const { showToast } = useToast();
  const [invitees, setInvitees] = useState<Invitee[]>([]);
  const [name, setName] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  // Who the host asked to remove, waiting on the confirm dialog (DEV-176)
  const [removing, setRemoving] = useState<Invitee | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const copiedTimer = useRef<number>();
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const [qr, setQr] = useState<QrLink | null>(null);
  // Once a time is set the list switches to RSVPs, and share/copy hand out RSVP links instead
  const rsvpMode = event.status === 'finalized' && !!event.finalized_start_time;
  // Built from the site the host is on, like the group link (DEV-181). The server's links use PUBLIC_APP_URL,
  // which is only right for texts; when it pointed somewhere else, people answered a different copy of the app.
  const respondLink = (invitee: Invitee) =>
    `${window.location.origin}/events/${event.id}/respond?invite=${encodeURIComponent(invitee.response_token)}`;
  const rsvpLink = (invitee: Invitee) => `${window.location.origin}/rsvp/${encodeURIComponent(invitee.response_token)}`;
  const linkFor = (invitee: Invitee) => (rsvpMode ? rsvpLink(invitee) : respondLink(invitee));

  const load = async () => {
    try {
      setInvitees(await api.listInvitees(event.id));
    } catch (err: any) {
      showToast(err.message || 'Could not load invitees', 'error');
    }
  };

  useEffect(() => {
    load();
  }, [event.id]);

  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  const host = event.creator_name || 'Someone';
  const inviteMessage = (invitee: Invitee) => {
    if (rsvpMode && event.finalized_start_time) {
      const start = event.finalized_start_time;
      const when = `${shortDateInZone(start, event.timezone)} at ${timeInZone(start, event.timezone)} ${zoneName(start, event.timezone)}`;
      return `${host} set a time for ${event.title}: ${when}. Are you coming? ${rsvpLink(invitee)}`;
    }
    return `${host} would like to know when you can meet for ${event.title}! ${respondLink(invitee)}`;
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Link copied', 'success');
      return true;
    } catch {
      showToast('Could not copy. Copy it by hand instead.', 'error');
      return false;
    }
  };

  // The server hands back the current group link, or a new one if it expired (DEV-172).
  // Safari only allows copying during the click, so the clipboard is given the pending link up front.
  const copyGroupLink = async () => {
    const link = api.getGroupLink(event.id).then(({ token }) => `${window.location.origin}/share/${token}/respond`);
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        const blob = link.then((text) => new Blob([text], { type: 'text/plain' }));
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      } else {
        await navigator.clipboard.writeText(await link);
      }
      showToast('Group link copied', 'success');
    } catch (err: any) {
      const reason = await link.then(() => null, (e: any) => e);
      showToast(reason?.message || err?.message || 'Could not copy. Copy it by hand instead.', 'error');
    }
  };

  const showGroupQr = async () => {
    try {
      const { token } = await api.getGroupLink(event.id);
      setQr({
        title: 'Group QR code',
        note: `Anyone who scans this can add their times for ${event.title}.`,
        link: `${window.location.origin}/share/${token}/respond`,
      });
    } catch (err: any) {
      showToast(err.message || 'Could not make the QR code', 'error');
    }
  };

  const showInviteeQr = (invitee: Invitee) => {
    setQr({
      title: `QR code for ${invitee.name}`,
      note: `Only for ${invitee.name}. Whoever scans it answers as ${invitee.name}.`,
      link: linkFor(invitee),
    });
  };

  // Copy is the link only; the message is for the share sheet
  const copyLink = async (invitee: Invitee) => {
    if (!(await copy(linkFor(invitee)))) return;
    setCopiedId(invitee.id);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopiedId(null), 1500);
  };

  const share = async (invitee: Invitee) => {
    try {
      await navigator.share({ text: inviteMessage(invitee) });
    } catch {
      // The person closed the share sheet, nothing to do
    }
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await api.removeInvitee(event.id, removing.id);
      showToast(`${removing.name} was removed. Their link no longer works.`, 'success');
      setRemoving(null);
      load();
    } catch (err: any) {
      showToast(err.message || 'Could not remove this invitee', 'error');
    } finally {
      setRemoveBusy(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.addInvitee(event.id, name.trim());
      setName('');
      load();
    } catch (err: any) {
      showToast(err.message || 'Could not add invitee', 'error');
    }
  };

  const textStatus = (invitee: Invitee) => {
    if (invitee.can_text) {
      return invitee.reminder_sent_at ? 'Gets texts, reminder sent' : 'Gets texts';
    }
    return invitee.sms_opted_out ? 'Opted out of texts' : 'No texts';
  };

  return (
    <section id="invitees" className="glass-panel p-6 rounded-3xl border border-white/10 space-y-5 scroll-mt-28">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">Invitees</h2>
          <p className="text-xs text-zinc-400 mt-1">
            {rsvpMode
              ? 'The time is set. Send each person their RSVP link to ask if they are coming.'
              : 'Send each person their own link from your phone.'}{' '}
            Phone numbers are never shown here.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={copyGroupLink}
            className="px-3 py-1.5 rounded-lg text-xs border border-white/15 text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            Copy group link
          </button>
          <button
            onClick={showGroupQr}
            className="px-3 py-1.5 rounded-lg text-xs border border-white/15 text-zinc-200 hover:bg-white/10 transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5" />
            Group QR code
          </button>
        </div>
      </div>

      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Invitee name"
          aria-label="Invitee name"
          className="flex-1 min-w-0 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-xs"
        />
        <button
          type="submit"
          className="px-4 py-2 rounded-xl text-xs font-bold bg-white text-black hover:bg-zinc-200 cursor-pointer"
        >
          Add
        </button>
      </form>

      {invitees.length === 0 ? (
        <p className="text-xs text-zinc-500">No invitees yet.</p>
      ) : (
        <div className="overflow-x-auto -mx-2">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-500">
              <tr className="border-b border-white/10">
                <th scope="col" className="py-2 px-2 max-sm:px-1.5 font-medium sm:w-[55%]">Name</th>
                <th scope="col" className="py-2 px-2 max-sm:px-1.5 font-medium sm:w-[17%]">{rsvpMode ? 'RSVP' : 'Response'}</th>
                <th scope="col" className="py-2 px-2 max-sm:px-1.5 font-medium">Updates</th>
                <th scope="col" className="py-2 px-2 max-sm:px-1.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {invitees.map((invitee) => (
                <tr key={invitee.id}>
                  <td className="py-3 px-2 max-sm:px-1.5 text-sm max-sm:text-xs text-white break-words">
                    {invitee.name}
                    {invitee.joined_via_link && (
                      <span className="block text-[11px] text-zinc-500">joined via link</span>
                    )}
                  </td>
                  <td className="py-3 px-2 max-sm:px-1.5">
                    {rsvpMode ? (
                      invitee.rsvp_status ? (
                        <span className={RSVP_PILL[invitee.rsvp_status].className}>{RSVP_PILL[invitee.rsvp_status].label}</span>
                      ) : (
                        <span className={RESPONSE_PILL.waiting}>Not responded</span>
                      )
                    ) : (
                      <span className={invitee.responded_at ? RESPONSE_PILL.responded : RESPONSE_PILL.waiting}>
                        {invitee.responded_at ? 'Responded' : 'Not responded'}
                      </span>
                    )}
                  </td>
                  <td className={`py-3 px-2 max-sm:px-1.5 ${invitee.can_text ? 'text-emerald-300' : 'text-zinc-500'}`}>
                    {textStatus(invitee)}
                  </td>
                  <td className="py-3 px-2 max-sm:px-1.5">
                    {/* Phones: a 2x2 grid so four buttons don't make the row very tall */}
                    <div className="flex items-end justify-end gap-1.5 max-sm:grid max-sm:grid-cols-2 max-sm:justify-items-end">
                    {(rsvpMode || !invitee.joined_via_link) && (
                      <>
                        {canShare && (
                          <button
                            onClick={() => share(invitee)}
                            aria-label={`Share ${invitee.name}'s ${rsvpMode ? 'RSVP ' : ''}link`}
                            title={rsvpMode ? 'Share RSVP link' : 'Share'}
                            className={iconButton}
                          >
                            <Share className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => copyLink(invitee)}
                          aria-label={`Copy ${invitee.name}'s ${rsvpMode ? 'RSVP ' : ''}link`}
                          title={rsvpMode ? 'Copy RSVP link' : 'Copy link'}
                          className={iconButton}
                        >
                          {copiedId === invitee.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => showInviteeQr(invitee)}
                          aria-label={`Show a QR code of ${invitee.name}'s ${rsvpMode ? 'RSVP ' : ''}link`}
                          title="QR code"
                          className={iconButton}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                      <button
                        onClick={() => setRemoving(invitee)}
                        aria-label={`Remove ${invitee.name}`}
                        title="Remove"
                        className={`${iconButton} hover:!text-red-300 hover:!border-red-400/50 hover:!bg-red-500/10`}
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <QrModal qr={qr} onClose={() => setQr(null)} />
      <Modal isOpen={removing !== null} onClose={() => setRemoving(null)} title={`Remove ${removing?.name ?? ''}?`}>
        <div className="space-y-4">
          <p className="text-xs text-zinc-300">
            {removing?.name} will be taken off the invitee list. Their {rsvpMode ? 'availability and RSVP are' : 'availability is'}{' '}
            deleted, and their personal link stops working.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRemoving(null)}
              className="px-4 py-2 rounded-xl text-xs text-zinc-300 hover:bg-white/5 border border-white/10 cursor-pointer"
            >
              Keep
            </button>
            <button
              type="button"
              onClick={confirmRemove}
              disabled={removeBusy}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer"
            >
              {removeBusy ? 'Removing...' : 'Remove'}
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
};
