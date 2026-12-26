import { useState, type ComponentType, type ReactNode } from 'react';
import { Check, Copy, DoorOpen, LoaderCircle, Radio, Users } from 'lucide-react';
import type { Deck } from './types';
import { useRooms, validRoom } from './rooms';
import './rooms.css';

export { useRooms };

type Props = {
  rooms: ReturnType<typeof useRooms>;
  decks: Deck[];
  selectedId: string;
  language: 'en' | 'sr';
  Modal: ComponentType<{ title: string; children: ReactNode; close: () => void; eyebrow?: string }>;
};

const errors: Record<string, [string, string]> = {
  ROOM_FULL: ['Both seats are taken. Ask your friend for a new code.', 'Oba mjesta su zauzeta. Zatraži novi kod od prijatelja.'],
  ROOM_INPUT: ['Check the 12-character invite code.', 'Provjeri pozivni kod od 12 znakova.'],
  ROOM_LIMIT: ['Too many requests. Try again in a minute.', 'Previše zahtjeva. Pokušaj ponovo za minut.'],
  ROOM_DECK: ['Choose a valid deck with supported cards.', 'Izaberi ispravan špil sa podržanim kartama.'],
  ROOM_STORE: ['Private rooms are unavailable on this server. Check the shared room storage settings.', 'Privatne sobe nisu dostupne na ovom serveru. Provjeri podešavanja za čuvanje soba.'],
  ROOM_GONE: ['The room was closed, expired or the code is incorrect.', 'Soba je zatvorena, istekla je ili je kod pogrešan.'],
  ROOM_AUTH: ['This tab no longer has a seat in that room.', 'Ova kartica preglednika više nema mjesto u toj sobi.'],
  ROOM_STALE: ['The board changed. Check the latest position before playing.', 'Stanje se promijenilo. Provjeri tablu prije sljedećeg poteza.'],
  ROOM_NETWORK: ['Connection interrupted. Reconnect to check the latest position.', 'Veza je prekinuta. Poveži se ponovo da provjeriš posljednje stanje.'],
  ROOM_FAILED: ['The server could not confirm the change. Try reconnecting.', 'Server nije potvrdio promjenu. Pokušaj ponovo da se povežeš.'],
};

export function RoomDialog(props: Props) {
  return props.rooms.isOpen ? <RoomPanel {...props} /> : null;
}

function RoomPanel({ rooms, decks, selectedId, language, Modal }: Props) {
  const sr = language === 'sr';
  const label = (en: string, local: string) => sr ? local : en;
  const [join, setJoin] = useState(false);
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deckId, setDeckId] = useState(selectedId);
  const playable = decks.filter(deck => deck.supported !== false);
  const deck = playable.find(item => item.id === deckId) || playable[0];
  const waiting = rooms.snapshot?.status === 'waiting';
  const saved = rooms.saved;
  const pending = rooms.busy;
  const title = label('Private room', 'Privatna soba');
  const copy = async () => {
    if (!rooms.code) return;
    try { await navigator.clipboard.writeText(rooms.code); setCopied(true); }
    catch {
      const input = document.querySelector<HTMLInputElement>('.room-code input');
      input?.focus();
      input?.select();
    }
  };
  return <Modal title={title} close={rooms.close} eyebrow={label('PLAY A FRIEND', 'IGRAJ SA PRIJATELJEM')}>
    <div className="modal-body room-panel">
      {rooms.error && <p className="room-error" role="alert">{(errors[rooms.error] || errors.ROOM_FAILED)[sr ? 1 : 0]}</p>}
      {!saved ? <form onSubmit={event => {
        event.preventDefault();
        if (deck && !pending && (!join || validRoom(code))) void rooms.start(deck, join ? code : '');
      }}>
        <div className="room-tabs">
          <button type="button" aria-pressed={!join} disabled={pending} onClick={() => setJoin(false)}>{label('Create', 'Napravi')}</button>
          <button type="button" aria-pressed={join} disabled={pending} onClick={() => setJoin(true)}>{label('Join', 'Pridruži se')}</button>
        </div>
        <p>{join ? label('Enter the code from your friend. The match starts as soon as you join.', 'Unesi kod koji ti je poslao prijatelj. Partija počinje čim uđeš u sobu.')
          : label('Choose your deck and send your friend a private invite code. Each player sees only their own hand.', 'Izaberi špil i pošalji prijatelju privatni kod. Svaki igrač vidi samo svoje karte u ruci.')}</p>
        {join && <label>{label('Invite code', 'Pozivni kod')}
          <input value={code} disabled={pending} placeholder="XXXX XXXX XXXX" autoComplete="off" spellCheck={false}
            onChange={e => setCode(e.target.value.toUpperCase().replace(/[\s-]/g, '').slice(0, 12))} />
        </label>}
        <label>{label('Your deck', 'Tvoj špil')}
          <select value={deck?.id || ''} disabled={pending || !deck} onChange={e => setDeckId(e.target.value)}>
            {playable.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button className="primary-button" type="submit" disabled={!deck || pending || (join && !validRoom(code))}>
          {pending ? <LoaderCircle className="spin" size={17} /> : <Users size={17} />}
          {join ? label('Join room', 'Uđi u sobu') : label('Create room', 'Napravi sobu')}
        </button>
      </form> : <>
        <div className="room-status" role="status">
          <Radio size={19} />{waiting ? label('Waiting for your friend', 'Čekamo prijatelja') : rooms.active
            ? label('Both players have joined', 'Oba igrača su u sobi') : label('Your seat is saved in this tab', 'Tvoje mjesto je sačuvano u ovoj kartici')}
        </div>
        {waiting ? <>
          <p>{label('Send this code only to your friend. It admits one guest. Keep this window open for automatic start.', 'Kod pošalji samo prijatelju. Važi za jednog gosta. Ostavi ovaj prozor otvoren za automatski početak.')}</p>
          <div className="room-code">
            <input readOnly value={rooms.code} aria-label={label('Invite code', 'Pozivni kod')} onClick={event => event.currentTarget.select()} />
            <button type="button" className="secondary-button" onClick={() => void copy()}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? label('Copied', 'Kopirano') : label('Copy', 'Kopiraj')}
            </button>
          </div>
        </> : <p>{label('Your solo save is separate. Return to the lobby and reopen the room in this tab to reconnect.', 'Solo partija se čuva odvojeno. Možeš se vratiti u lobi i ponovo otvoriti sobu u istoj kartici.')}</p>}
        {rooms.snapshot && <small>{label('Expires at ', 'Ističe u ')}{new Intl.DateTimeFormat(sr ? 'sr-Latn-BA' : 'en-GB', {
          hour: '2-digit', minute: '2-digit',
        }).format(rooms.snapshot.expiresAt)}</small>}
        {confirm ? <>
          <p>{label('Closing the room ends the match for both players.', 'Zatvaranje sobe završava partiju za oba igrača.')}</p>
          <div className="room-actions">
            <button className="secondary-button" disabled={pending} onClick={() => setConfirm(false)}>{label('Cancel', 'Odustani')}</button>
            <button className="primary-button" disabled={pending} onClick={() => void rooms.leave()}>{label('Close room', 'Zatvori sobu')}</button>
          </div>
        </> : <>
          {(!rooms.snapshot || rooms.error) && <button className="primary-button" disabled={pending} onClick={() => void rooms.resume()}>
            {pending && <LoaderCircle className="spin" size={17} />}{label('Reconnect', 'Poveži se ponovo')}
          </button>}
          {rooms.active && <button className="secondary-button" disabled={pending} onClick={rooms.close}>{label('Back to match', 'Nastavi partiju')}</button>}
          <div className="room-actions">
            {rooms.snapshot && <button className="text-button" disabled={pending} onClick={rooms.pause}>{label('Return to lobby', 'Povratak u lobi')}</button>}
            <button className="text-button room-leave" disabled={pending} onClick={() => setConfirm(true)}><DoorOpen size={16} />{label('End room', 'Završi sobu')}</button>
          </div>
        </>}
      </>}
    </div>
  </Modal>;
}
