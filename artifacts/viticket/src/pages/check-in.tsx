import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, CameraOff, CheckCircle2, XCircle, KeyRound, Download, RefreshCw, WifiOff } from 'lucide-react';
import { getOfflineManifest, syncOfflineCheckIns, useCheckInTicket, useListEvents } from '@workspace/api-client-react';
import { useAccountState } from '@/lib/auth';
import type { Ticket } from '@workspace/api-client-react';
import { PageHeader } from '@/components/layout';
import { errMsg, refreshAll, usePageMeta } from '@/lib/viticket';
import { cacheManifest, loadManifest, pendingScans, queueScan, removePending, verifyManifest, type PendingScan } from '@/lib/offline-checkin';

type Result = { ok: true; ticket: Ticket; syncPending?: boolean } | { ok: false; message: string; code: string };
type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type OfflineManifest = Awaited<ReturnType<typeof getOfflineManifest>>;

export default function CheckIn() {
  usePageMeta('Door check-in', 'Scan or type ticket codes at the door.');
  const qc = useQueryClient();
  const m = useCheckInTicket();
  const { account } = useAccountState();
  const acct = account.data;
  const isOrg = acct?.role === 'organizer';
  const events = useListEvents(undefined, { query: { enabled: isOrg, queryKey: ['/api/events'] } });
  const own = (events.data ?? []).filter((e) => e.isOwned);
  const staff = [
    ...(acct?.assignments ?? []),
    ...(acct?.teamAssignments ?? []).filter(a => a.role === 'box_office' && a.gate).map(a => ({ ...a, gate: a.gate! })),
  ];
  const [stationKey, setStationKey] = useState('');
  const [orgGate, setOrgGate] = useState('Main gate');
  const stations = [
    ...own.map((e) => ({ key: `own:${e.id}`, eventId: e.id, title: e.title, gate: null as string | null })),
    ...(events.data ?? []).filter((e) => e.demoScanGate).map((e) => ({ key: `demo:${e.id}`, eventId: e.id, title: `${e.title} — your demo tickets only`, gate: e.demoScanGate as string | null })),
    ...staff.map((g) => ({ key: `as:${g.id}`, eventId: g.eventId, title: g.eventTitle, gate: g.gate as string | null })),
  ];
  const station = stations.find((x) => x.key === stationKey) ?? stations[0];
  const gate = station ? (station.gate ?? orgGate.trim()) : '';
  const [code, setCode] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<Result[]>([]);
  const [camOn, setCamOn] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [offlineMode, setOfflineMode] = useState(false);
  const [manifest, setManifest] = useState<OfflineManifest | null>(null);
  const [pending, setPending] = useState<PendingScan[]>([]);
  const [offlineBusy, setOfflineBusy] = useState(false);
  const [offlineError, setOfflineError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const lastCode = useRef({ c: '', t: 0 });
  const supported = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  const refreshPending = async () => {
    if (!station || !gate) { setPending([]); return; }
    try { setPending(await pendingScans(station.eventId, gate)); } catch { setPending([]); }
  };

  useEffect(() => {
    setManifest(null);
    setOfflineMode(false);
    setOfflineError('');
    if (!station || !gate || !('indexedDB' in window)) return;
    void loadManifest(station.eventId, gate).then(async cached => {
      if (cached) {
        await verifyManifest(cached);
        setManifest(cached);
      }
    }).catch(error => setOfflineError(errMsg(error)));
    void refreshPending();
  }, [station?.eventId, gate]);

  const prepareOffline = async () => {
    if (!station || !gate || offlineBusy) return;
    setOfflineBusy(true);
    setOfflineError('');
    try {
      const fresh = await getOfflineManifest({ eventId: station.eventId, gate });
      await verifyManifest(await cacheManifest(fresh));
      setManifest(fresh);
      await refreshPending();
    } catch (error) {
      setOfflineError(errMsg(error, 'Could not prepare the offline ticket list.'));
    } finally { setOfflineBusy(false); }
  };

  const syncOffline = async () => {
    if (!station || !gate || !pending.length || offlineBusy) return;
    setOfflineBusy(true);
    setOfflineError('');
    try {
      const results = await syncOfflineCheckIns({
        eventId: station.eventId,
        gate,
        scans: pending.map(({ id, code, scannedAt }) => ({ id, code, scannedAt })),
      });
      const resolved = results.map(result => result.id);
      await removePending(resolved);
      await refreshPending();
      const failed = results.filter(result => !result.ok);
      if (failed.length) setOfflineError(`${failed.length} scan${failed.length === 1 ? '' : 's'} need review. ${failed[0].message}`);
      else setOfflineError('All saved scans were checked by the server.');
      refreshAll(qc);
    } catch (error) {
      setOfflineError(errMsg(error, 'Could not sync scans. They remain saved on this device.'));
    } finally { setOfflineBusy(false); }
  };

  const run = (raw: string) => {
    const c = raw.trim();
    if (!c || busy.current) return;
    if (!station || !gate) { setResult({ ok: false, message: 'Choose an event and gate first.', code: c }); return; }
    if (offlineMode) {
      busy.current = true;
      void (async () => {
        try {
          if (!manifest) throw new Error('Prepare an offline ticket list before scanning.');
          await verifyManifest(manifest);
          const match = manifest.tickets.find(ticket => ticket.code === c);
          if (!match) throw new Error('This ticket is not in the signed offline list for this gate.');
          const queued = await queueScan({ id: crypto.randomUUID(), eventId: station.eventId, gate, code: c, scannedAt: new Date().toISOString() });
          if (queued === 'duplicate') throw new Error('This ticket was already scanned on this device.');
          const ticket = {
            id: match.id, orderId: '', eventId: station.eventId, eventTitle: manifest.eventTitle,
            eventDate: '', venue: '', tier: match.tier, seat: match.seat, code: match.code,
            attendeeName: match.name, attendeeEmail: '', checkedIn: false, status: 'offline_pending',
            identityVerified: match.identityVerified,
          } as Ticket;
          const r: Result = { ok: true, ticket, syncPending: true };
          setResult(r); setHistory(h => [r, ...h].slice(0, 8)); setCode('');
          await refreshPending();
        } catch (error) {
          const r: Result = { ok: false, message: errMsg(error, 'Offline scan was not accepted.'), code: c };
          setResult(r); setHistory(h => [r, ...h].slice(0, 8));
        } finally { busy.current = false; }
      })();
      return;
    }
    busy.current = true;
    m.mutate({ data: { code: c, eventId: station.eventId, gate: gate.slice(0, 80) } }, {
      onSuccess: (ticket) => { const r: Result = { ok: true, ticket }; setResult(r); setHistory((h) => [r, ...h].slice(0, 8)); refreshAll(qc); setCode(''); },
      onError: (e) => { const r: Result = { ok: false, message: errMsg(e, 'Ticket not accepted.'), code: c }; setResult(r); setHistory((h) => [r, ...h].slice(0, 8)); },
      onSettled: () => { busy.current = false; },
    });
  };
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    if (!camOn) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let alive = true;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!alive || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        const det = new Ctor({ formats: ['qr_code'] });
        const tick = async () => {
          if (!alive || !videoRef.current) return;
          try {
            const codes = await det.detect(videoRef.current);
            const v = codes[0]?.rawValue;
            const now = Date.now();
            if (v && !(v === lastCode.current.c && now - lastCode.current.t < 3000)) {
              lastCode.current = { c: v, t: now };
              if (navigator.vibrate) navigator.vibrate(60);
              runRef.current(v);
            }
          } catch { /* frame not ready */ }
          raf = window.setTimeout(tick, 350);
        };
        tick();
      } catch {
        setCamErr('Camera access was blocked or is unavailable. Use the code field instead.');
        setCamOn(false);
      }
    })();
    return () => { alive = false; clearTimeout(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camOn]);

  return (
    <div className="mx-auto max-w-5xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="At the door" title="Check guests in" sub="Each ticket gets in once. A second scan of the same code is refused by the server." />

      <div className="vt-surface p-4 mt-8 grid sm:grid-cols-[1.5fr_1fr] gap-3" data-testid="panel-station">
        {stations.length === 0 ? (
          <p className="text-sm text-[#7E9A88] sm:col-span-2">{events.isLoading ? 'Loading your events...' : 'No events to scan for yet. Create an event or ask an organizer to assign you a gate.'}</p>
        ) : (
          <>
            <label className="block"><span className="vt-label">Scanning for</span>
              <select className="vt-input w-full mt-1" value={station?.key} onChange={(e) => { setStationKey(e.target.value); setResult(null); }} data-testid="select-station">
                {stations.map((x) => <option key={x.key} value={x.key}>{x.title}{x.gate ? ` (${x.gate})` : ' (your event)'}</option>)}
              </select>
            </label>
            <label className="block"><span className="vt-label">Gate</span>
              {station?.gate ? (
                <div className="vt-input w-full mt-1 flex items-center" data-testid="text-gate">{station.gate}</div>
              ) : (
                <input className="vt-input w-full mt-1" maxLength={80} value={orgGate} onChange={(e) => setOrgGate(e.target.value)} data-testid="input-gate" />
              )}
            </label>
          </>
        )}
        {station && (
          <div className="sm:col-span-2 flex flex-wrap items-center gap-2 border-t border-[#1a2b21] pt-3">
            <button className="vt-btn vt-ghost" onClick={prepareOffline} disabled={offlineBusy || !station} data-testid="button-prepare-offline">
              <Download className="w-4 h-4" />{offlineBusy ? 'Preparing…' : 'Prepare offline scans'}
            </button>
            {manifest && <span className="text-xs text-[#7E9A88]">Signed list expires {new Date(manifest.expiresAt).toLocaleString()}</span>}
            <button className={`vt-btn ${offlineMode ? 'vt-primary' : 'vt-ghost'}`} onClick={() => setOfflineMode(v => !v)} disabled={!manifest} data-testid="button-toggle-offline">
              <WifiOff className="w-4 h-4" />{offlineMode ? 'Offline mode on' : 'Use offline mode'}
            </button>
            {pending.length > 0 && <button className="vt-btn vt-ghost" onClick={syncOffline} disabled={offlineBusy || !navigator.onLine} data-testid="button-sync-offline">
              <RefreshCw className="w-4 h-4" />{offlineBusy ? 'Syncing…' : `Sync ${pending.length} saved`}
            </button>}
            {offlineError && <span className="basis-full text-xs text-[#f3c3bd]" role="status">{offlineError}</span>}
            {offlineMode && <span className="basis-full text-xs text-amber-200">Offline scans are saved on this device and are not confirmed until synced.</span>}
          </div>
        )}
      </div>
      {station?.key.startsWith('demo:') && (
        <p className="mt-3 text-sm text-[#9bb7a5]">Example-event self-check: only demo tickets booked by your account are accepted. This does not grant access to other buyers or permission to manage this event.</p>
      )}

      <div className="grid md:grid-cols-2 gap-6 mt-6">
        <div className="space-y-4">
          <div className="vt-surface relative overflow-hidden aspect-square md:aspect-[4/3] grid place-items-center">
            {camOn ? (
              <>
                <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted />
                <div className="absolute inset-[18%] border-2 border-[#22C35D] rounded-xl shadow-[0_0_0_9999px_rgba(11,20,16,.55),0_0_24px_rgba(34,195,93,.5)]">
                  <div className="absolute left-2 right-2 top-2 h-[2px] bg-[#22C35D] shadow-[0_0_12px_#22C35D] vt-scanline" />
                </div>
              </>
            ) : (
              <div className="text-center px-6">
                <div className="mx-auto w-14 h-14 rounded-2xl grid place-items-center bg-[#1E3A24] text-[#22C35D]"><Camera className="w-6 h-6" /></div>
                <p className="mt-4 text-sm text-[#7E9A88] max-w-xs mx-auto">{supported ? 'Point the camera at a viticket QR code.' : 'This browser has no built-in QR detection. Chrome on Android supports it; elsewhere, type the code.'}</p>
                {camErr && <p className="mt-2 text-xs text-[#f0857a]">{camErr}</p>}
              </div>
            )}
          </div>
          {supported && (
            <button className={`vt-btn w-full ${camOn ? 'vt-ghost' : 'vt-primary'}`} onClick={() => { setCamErr(''); setCamOn((v) => !v); }} data-testid="button-toggle-camera">
              {camOn ? <><CameraOff className="w-4 h-4" />Stop camera</> : <><Camera className="w-4 h-4" />Start scanning</>}
            </button>
          )}
          <form onSubmit={(e) => { e.preventDefault(); run(code); }} className="flex gap-2">
            <div className="relative flex-1">
              <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#7E9A88]" />
              <input className="vt-input pl-10 font-mono uppercase" placeholder="Ticket code" value={code} onChange={(e) => setCode(e.target.value)} data-testid="input-checkin-code" autoCapitalize="characters" />
            </div>
            <button className="vt-btn vt-primary" disabled={!code.trim() || m.isPending} data-testid="button-checkin">{m.isPending ? 'Checking...' : 'Check in'}</button>
          </form>
        </div>

        <div className="space-y-4">
          <div className={`rounded-xl border p-6 min-h-[200px] flex flex-col justify-center transition-colors ${!result ? 'border-[#1a2b21] bg-[#111D17]' : result.ok ? 'border-[#22C35D]/60 bg-[#133020] shadow-[0_0_40px_-12px_rgba(34,195,93,.6)]' : 'border-[#f0857a]/50 bg-[#2a1513]'}`} data-testid="status-checkin-result" key={history.length}>
            {!result ? (
              <p className="text-sm text-[#7E9A88] text-center">Results show here. Green means let them in.</p>
            ) : result.ok ? (
              <div className="vt-rise">
                <CheckCircle2 className="w-10 h-10 text-[#22C35D]" />
                <div className="text-3xl font-extrabold tracking-tight mt-3">{result.syncPending ? 'Scan saved' : 'Welcome in'}</div>
                <div className="text-lg font-semibold mt-1">{result.ticket.attendeeName}</div>
                <div className="text-sm text-[#B9CCBF] mt-1">{result.ticket.eventTitle}</div>
                <div className="text-sm text-[#9bd8ad] mt-1 font-mono">{result.ticket.tier}{result.ticket.seat ? ` · Seat ${result.ticket.seat}` : ''} · {result.ticket.code}</div>
                {result.syncPending && <div className="text-xs text-amber-200 mt-2">Check-in is pending server sync. Confirm admission after the device reconnects.</div>}
                {result.ticket.identityVerified && <div className="text-xs text-[#7E9A88] mt-1">Verified viticket account email</div>}
              </div>
            ) : (
              <div className="vt-rise">
                <XCircle className="w-10 h-10 text-[#f0857a]" />
                <div className="text-3xl font-extrabold tracking-tight mt-3">Stop</div>
                <div className="text-sm text-[#f3c3bd] mt-2">{result.message}</div>
                <div className="text-xs font-mono text-[#7E9A88] mt-2">{result.code}</div>
              </div>
            )}
          </div>
          {history.length > 0 && (
            <div className="vt-surface divide-y divide-[#16241c]">
              <div className="px-4 py-2.5 vt-label mb-0">This session</div>
              {history.map((h, i) => (
                <div key={i} className="px-4 py-2.5 flex items-center gap-3 text-sm">
                  {h.ok ? <CheckCircle2 className="w-4 h-4 text-[#22C35D]" /> : <XCircle className="w-4 h-4 text-[#f0857a]" />}
                  <span className="flex-1 truncate">{h.ok ? h.ticket.attendeeName : h.message}</span>
                  <span className="font-mono text-xs text-[#7E9A88]">{h.ok ? h.ticket.code : h.code}</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-[#5b7465]">Offline scans require a fresh signed list. They remain pending until the server accepts them. “Verified” means the ticket is linked to an account with a verified email; it is not government ID verification.</p>
        </div>
      </div>
    </div>
  );
}
