import { useState, type ReactNode } from 'react';
import {
  GAMES,
  SLOT_IDS,
  SLOTS,
  getGame,
  type AdminSnapshot,
  type RoundState,
  type Settings,
  type SlotId,
} from '@kiosk/shared';
import { fmtClock, login, logout, socket, useAdminState, useAuth, useNow } from './net';

// =====================================================================
// Small building blocks
// =====================================================================

function Panel({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-wide text-slate-400 uppercase">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Btn({
  children,
  onClick,
  disabled,
  tone = 'default',
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'default' | 'primary' | 'danger';
  title?: string;
}) {
  const tones = {
    default: 'bg-slate-800 hover:bg-slate-700 text-slate-100',
    primary: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    danger: 'bg-rose-700 hover:bg-rose-600 text-white',
  };
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${tones[tone]}`}
    >
      {children}
    </button>
  );
}

const STATE_STYLE: Record<RoundState, string> = {
  LOBBY: 'bg-sky-900 text-sky-200',
  COUNTDOWN: 'bg-amber-900 text-amber-200',
  PLAYING: 'bg-emerald-900 text-emerald-200',
  PAUSED: 'bg-orange-900 text-orange-200',
  RESULTS: 'bg-violet-900 text-violet-200',
};

const SHAPE_ICON = { circle: '●', square: '■', triangle: '▲', star: '★' } as const;

// =====================================================================
// Round control
// =====================================================================

function RoundPanel({ snap }: { snap: AdminSnapshot }) {
  const now = useNow();
  const r = snap.round;
  const running = r.state === 'PLAYING' || r.state === 'PAUSED';
  const left = r.state === 'PAUSED' ? (r.remaining ?? 0) : r.endsAt ? r.endsAt - now : null;
  const label: Record<RoundState, string> = {
    LOBBY: r.endsAt ? 'Lobby countdown' : 'Lobby',
    COUNTDOWN: '3-2-1',
    PLAYING: 'Playing',
    PAUSED: 'Paused',
    RESULTS: 'Results',
  };

  return (
    <Panel
      title="Round"
      right={
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATE_STYLE[r.state]}`}>
          {label[r.state]}
        </span>
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-6xl font-bold tabular-nums">
            {left === null ? '—' : fmtClock(left)}
          </div>
          <div className="mt-1 text-sm text-slate-400">
            {getGame(r.gameId)?.name}
            {r.teams && (
              <span className="ml-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-300">
                2v2
              </span>
            )}
          </div>
        </div>
        <label className="text-sm text-slate-400">
          Game
          <select
            className="mt-1 block rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-slate-100 disabled:opacity-50"
            value={r.gameId}
            disabled={r.state !== 'LOBBY'}
            onChange={(e) =>
              socket.emit('admin:setGame', {
                gameId: e.target.value as (typeof GAMES)[number]['id'],
              })
            }
          >
            {GAMES.map((g) => (
              <option key={g.id} value={g.id} disabled={!g.available}>
                {g.name}
                {g.available ? '' : ' (coming soon)'}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Btn
          tone="primary"
          disabled={r.state !== 'LOBBY' || snap.roster.length === 0}
          onClick={() => socket.emit('admin:start')}
          title="Start now, without waiting for Ready"
        >
          ▶ Start
        </Btn>
        {r.state === 'PAUSED' ? (
          <Btn tone="primary" onClick={() => socket.emit('admin:resume')}>
            ▶ Resume
          </Btn>
        ) : (
          <Btn disabled={r.state !== 'PLAYING'} onClick={() => socket.emit('admin:pause')}>
            ❚❚ Pause
          </Btn>
        )}
        {[15, 30, 60].map((s) => (
          <Btn key={s} disabled={!running} onClick={() => socket.emit('admin:extend', { secs: s })}>
            +{s}s
          </Btn>
        ))}
        <Btn tone="danger" disabled={!running} onClick={() => socket.emit('admin:end')}>
          ■ End round
        </Btn>
      </div>
    </Panel>
  );
}

// =====================================================================
// Players + queue
// =====================================================================

function rename(id: string, current: string) {
  const name = prompt('New name (max 14 characters)', current)?.trim();
  if (name) socket.emit('admin:rename', { id, name: name.slice(0, 14) });
}

function kick(id: string, name: string) {
  if (confirm(`Remove ${name}?`)) socket.emit('admin:kick', { id });
}

function PlayersPanel({ snap }: { snap: AdminSnapshot }) {
  const bySlot = new Map(snap.roster.map((p) => [p.slot, p]));
  const lobby = snap.round.state === 'LOBBY';
  return (
    <Panel title="Players">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SLOT_IDS.map((id) => {
          const p = bySlot.get(id);
          const s = SLOTS[id];
          return (
            <div
              key={id}
              className="rounded-lg border-2 bg-slate-950/60 p-3"
              style={{ borderColor: p ? s.colour : '#1e293b' }}
            >
              <div className="flex items-center gap-2">
                <span className="text-2xl" style={{ color: s.colour }}>
                  {SHAPE_ICON[s.shape]}
                </span>
                <span className="font-bold">{id}</span>
                <span className="truncate text-lg font-semibold">
                  {p ? p.name : <span className="text-slate-600">Open</span>}
                </span>
                {p?.cpu && (
                  <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-300">
                    CPU
                  </span>
                )}
              </div>
              {!p && (
                <div className="mt-3">
                  <Btn
                    disabled={!lobby}
                    onClick={() => socket.emit('admin:addCpu', { slot: id })}
                    title="A computer player. Gives way when a real person joins."
                  >
                    Add CPU
                  </Btn>
                </div>
              )}
              {p && (
                <>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
                    <span
                      className={
                        p.status === 'disconnected'
                          ? 'text-rose-400'
                          : p.status === 'ready'
                            ? 'text-emerald-400'
                            : ''
                      }
                    >
                      {p.status}
                    </span>
                    <span>score {p.score}</span>
                    {!p.cpu && (
                      <span
                        className={
                          p.ping === null
                            ? ''
                            : p.ping < 100
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                        }
                      >
                        {p.ping === null ? 'ping —' : `ping ${p.ping} ms`}
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex gap-2">
                    {p.cpu ? (
                      <Btn onClick={() => socket.emit('admin:removeCpu', { slot: id })}>Remove</Btn>
                    ) : (
                      <>
                        <Btn onClick={() => rename(p.playerId, p.name)}>Rename</Btn>
                        <Btn tone="danger" onClick={() => kick(p.playerId, p.name)}>
                          Kick
                        </Btn>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function QueuePanel({ snap }: { snap: AdminSnapshot }) {
  const taken = new Set(snap.roster.map((p) => p.slot));
  const free = SLOT_IDS.filter((s) => !taken.has(s));
  const canPromote = snap.round.state === 'LOBBY' && free.length > 0;
  return (
    <Panel title={`Queue (${snap.queue.length})`}>
      {snap.queue.length === 0 ? (
        <p className="text-sm text-slate-500">Nobody waiting.</p>
      ) : (
        <ol className="space-y-2">
          {snap.queue.map((q, i) => (
            <li
              key={q.queueId}
              className="flex items-center gap-3 rounded-lg bg-slate-950/60 px-3 py-2"
            >
              <span className="w-6 text-right font-mono text-slate-500">{i + 1}</span>
              <span className="flex-1 truncate font-semibold">
                {q.name}
                {!q.connected && <span className="ml-2 text-xs text-rose-400">offline</span>}
              </span>
              <Btn
                disabled={!canPromote}
                title={canPromote ? `Move into ${free[0]}` : 'Only in the lobby, with a free slot'}
                onClick={() =>
                  socket.emit('admin:promote', { queueId: q.queueId, slot: free[0] as SlotId })
                }
              >
                → {free[0] ?? 'slot'}
              </Btn>
              <Btn onClick={() => rename(q.queueId, q.name)}>Rename</Btn>
              <Btn tone="danger" onClick={() => kick(q.queueId, q.name)}>
                ✕
              </Btn>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

// =====================================================================
// Settings, results, connection
// =====================================================================

function SettingsPanel({ settings }: { settings: Settings }) {
  const set = (patch: Partial<Settings>) => socket.emit('admin:settings', patch);
  const num = (
    key: 'roundSeconds' | 'lobbyCountdownSeconds' | 'minPlayers',
    label: string,
    min: number,
    max: number,
  ) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-slate-300">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        defaultValue={settings[key]}
        key={settings[key]}
        onBlur={(e) => {
          const v = Math.round(Number(e.target.value));
          if (v >= min && v <= max && v !== settings[key]) set({ [key]: v });
          else e.target.value = String(settings[key]);
        }}
        className="w-24 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-right"
      />
    </label>
  );
  return (
    <Panel title="Settings">
      <div className="space-y-3">
        {num('roundSeconds', 'Round length (s)', 10, 600)}
        {num('lobbyCountdownSeconds', 'Lobby countdown (s)', 0, 120)}
        {num('minPlayers', 'Ready players to auto-start', 1, 4)}
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-300">After a round</span>
          <select
            value={settings.rotation}
            onChange={(e) => set({ rotation: e.target.value as Settings['rotation'] })}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1"
          >
            <option value="everyone">Everyone rotates out</option>
            <option value="winnerStays">Winner stays</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-300">Auto-loop (start rounds on Ready)</span>
          <input
            type="checkbox"
            checked={settings.autoLoop}
            onChange={(e) => set({ autoLoop: e.target.checked })}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-300">Cycle games (next game after every round)</span>
          <input
            type="checkbox"
            checked={settings.cycleGames}
            onChange={(e) => set({ cycleGames: e.target.checked })}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-300">
            2v2 teams (P1+P2 vs P3+P4, team games with 3–4 players)
          </span>
          <input
            type="checkbox"
            checked={settings.teamMode}
            onChange={(e) => set({ teamMode: e.target.checked })}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>
      </div>
    </Panel>
  );
}

function ResultsPanel({ snap }: { snap: AdminSnapshot }) {
  const res = snap.lastResults;
  return (
    <>
      <Panel title="Last round">
        {!res ? (
          <p className="text-sm text-slate-500">No finished round yet.</p>
        ) : (
          <ol className="space-y-1 text-sm">
            {res.ranking.map((r) => (
              <li key={r.playerId} className="flex gap-3">
                <span className="w-6 text-slate-500">#{r.rank}</span>
                <span className="flex-1" style={{ color: SLOTS[r.slot].colour }}>
                  {r.name}
                </span>
                <span className="font-mono">{r.score}</span>
              </li>
            ))}
            {res.partial && (
              <li className="pt-1 text-xs text-amber-400">
                Partial: the display didn't send final scores.
              </li>
            )}
          </ol>
        )}
      </Panel>
      <Panel
        title={`All-time best${res ? ` · ${getGame(res.gameId)?.name ?? ''}` : ''}`}
        right={
          <Btn
            tone="danger"
            onClick={() =>
              confirm('Delete all saved rounds and the leaderboard? This cannot be undone.') &&
              socket.emit('admin:resetLeaderboard')
            }
          >
            Reset
          </Btn>
        }
      >
        {!res || res.leaderboard.length === 0 ? (
          <p className="text-sm text-slate-500">Shown after the next round.</p>
        ) : (
          <ol className="space-y-1 text-sm">
            {res.leaderboard.map((e, i) => (
              <li key={`${e.at}-${i}`} className="flex gap-3">
                <span className="w-6 text-slate-500">{i + 1}.</span>
                <span className="flex-1" style={{ color: SLOTS[e.slot].colour }}>
                  {e.name}
                </span>
                <span className="font-mono">{e.score}</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </>
  );
}

// =====================================================================
// Page
// =====================================================================

function PinScreen({ error, checking }: { error?: string; checking: boolean }) {
  const [pin, setPin] = useState('');
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-4 text-slate-100">
      <form
        className="w-full max-w-xs space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (pin) login(pin);
        }}
      >
        <h1 className="text-2xl font-bold">Kiosk Admin</h1>
        <label className="block text-sm text-slate-400">
          Admin PIN
          <input
            autoFocus
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-lg tracking-widest text-slate-100"
          />
        </label>
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <button
          type="submit"
          disabled={!pin || checking}
          className="w-full rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          {checking ? 'Checking…' : 'Unlock'}
        </button>
        <p className="text-xs text-slate-500">The PIN is ADMIN_PIN in the server's .env file.</p>
      </form>
    </main>
  );
}

export function App() {
  const auth = useAuth();
  if (auth.kind !== 'ok')
    return (
      <PinScreen
        error={auth.kind === 'needPin' ? auth.error : undefined}
        checking={auth.kind === 'checking'}
      />
    );
  return <Dashboard />;
}

function Dashboard() {
  const { connected, snap, info } = useAdminState();
  const [showQr, setShowQr] = useState(false);

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-slate-100">
      <header className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <h1 className="text-2xl font-bold">Kiosk Admin</h1>
        <Status ok={connected} label={connected ? 'Server connected' : 'Server offline'} />
        {snap && (
          <Status
            ok={snap.displayConnected}
            label={snap.displayConnected ? 'Display on' : 'Display offline'}
          />
        )}
        {snap && <span className="text-sm text-slate-400">{snap.connectedDevices} devices</span>}
        <div className="ml-auto flex items-center gap-2">
          {snap && <code className="hidden text-xs text-slate-500 md:inline">{snap.joinUrl}</code>}
          <Btn onClick={() => setShowQr((v) => !v)}>{showQr ? 'Hide QR' : 'Show QR'}</Btn>
          <Btn
            onClick={() =>
              confirm(
                'New QR code? Old photos of the code stop working; people already in stay in.',
              ) && socket.emit('admin:rotateToken')
            }
          >
            Rotate QR
          </Btn>
          <Btn onClick={logout} title="Forget the PIN on this device">
            Lock
          </Btn>
        </div>
      </header>

      {showQr && info && (
        <div className="mb-4 flex gap-4">
          <img src={info.joinQr} alt="Join QR" className="h-40 w-40 rounded bg-white p-1" />
          <img src={info.wifiQr} alt="Wi-Fi QR" className="h-40 w-40 rounded bg-white p-1" />
        </div>
      )}

      {!snap ? (
        <p className="text-slate-400">Waiting for the server…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <RoundPanel snap={snap} />
            <PlayersPanel snap={snap} />
            <QueuePanel snap={snap} />
          </div>
          <div className="space-y-4">
            <SettingsPanel settings={snap.settings} />
            <ResultsPanel snap={snap} />
          </div>
        </div>
      )}
    </main>
  );
}

function Status({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-emerald-400' : 'bg-rose-500'}`} />
      {label}
    </span>
  );
}
