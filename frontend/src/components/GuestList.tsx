import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { Event, Guest } from '../types';
import { RESPONSE_PILL, RSVP_PILL } from './InviteeList';

/**
 * The invitee list as an invitee sees it (DEV-175): names and response or RSVP status only.
 * No add form, group link, share/copy buttons or text settings, and the API sends no links.
 */
export const GuestList: React.FC<{ event: Event }> = ({ event }) => {
  const [guests, setGuests] = useState<Guest[] | null>(null);
  const rsvpMode = event.status === 'finalized' && !!event.finalized_start_time;

  useEffect(() => {
    api
      .listGuests(event.id)
      .then(setGuests)
      .catch(() => setGuests([]));
  }, [event.id]);

  if (!guests) return null;

  return (
    <section className="glass-panel p-6 rounded-3xl border border-white/10 space-y-5">
      <div>
        <h2 className="text-base font-bold text-white">Invitees</h2>
        <p className="text-xs text-zinc-400 mt-1">
          {rsvpMode ? 'Who is coming.' : 'Who has shared their availability so far.'}
        </p>
      </div>

      {guests.length === 0 ? (
        <p className="text-xs text-zinc-500">No invitees yet.</p>
      ) : (
        <div className="overflow-x-auto -mx-2">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-500">
              <tr className="border-b border-white/10">
                <th scope="col" className="py-2 px-2 max-sm:px-1.5 font-medium">Name</th>
                {/* Status sits on the right edge; this list has no actions column (DEV-184) */}
                <th scope="col" className="py-2 px-2 max-sm:px-1.5 font-medium text-right w-px whitespace-nowrap">
                  {rsvpMode ? 'RSVP' : 'Response'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {guests.map((guest) => (
                <tr key={guest.id}>
                  <td className="py-3 px-2 max-sm:px-1.5 text-sm max-sm:text-xs text-white break-words">
                    {guest.name}
                    {guest.joined_via_link && <span className="block text-[11px] text-zinc-500">joined via link</span>}
                  </td>
                  <td className="py-3 px-2 max-sm:px-1.5 text-right whitespace-nowrap">
                    {rsvpMode ? (
                      guest.rsvp_status ? (
                        <span className={RSVP_PILL[guest.rsvp_status].className}>{RSVP_PILL[guest.rsvp_status].label}</span>
                      ) : (
                        <span className={RESPONSE_PILL.waiting}>Not responded</span>
                      )
                    ) : (
                      <span className={guest.responded ? RESPONSE_PILL.responded : RESPONSE_PILL.waiting}>
                        {guest.responded ? 'Responded' : 'Not responded'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
