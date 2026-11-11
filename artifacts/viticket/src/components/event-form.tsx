import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useCreateEvent, useUpdateEvent, EventInputCategory } from '@workspace/api-client-react';
import type { Event, EventInput } from '@workspace/api-client-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { PRESET_IMAGES, errMsg, refreshAll } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

const CATS = Object.values(EventInputCategory);

function toLocal(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}

const blank = {
  title: '', description: '', category: 'Music' as EventInput['category'], city: 'Kampala', venue: '',
  startsAt: '', price: '50000', vipPrice: '120000', capacity: '80', seated: false, image: PRESET_IMAGES[0].src,
};

export function EventFormSheet({ open, onOpenChange, event }: { open: boolean; onOpenChange: (o: boolean) => void; event: Event | null }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const [f, setF] = useState(blank);
  const [errs, setErrs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrs({});
    setF(event ? {
      title: event.title, description: event.description, category: event.category, city: event.city, venue: event.venue,
      startsAt: toLocal(event.startsAt), price: String(event.price), vipPrice: String(event.vipPrice), capacity: String(event.capacity),
      seated: event.seated, image: event.image || PRESET_IMAGES[0].src,
    } : blank);
  }, [open, event]);

  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (f.title.trim().length < 3) x.title = 'At least 3 characters.';
    if (f.description.trim().length < 10) x.description = 'Tell people a bit more (10+ characters).';
    if (f.city.trim().length < 2) x.city = 'Required.';
    if (f.venue.trim().length < 2) x.venue = 'Required.';
    if (!f.startsAt || isNaN(new Date(f.startsAt).getTime())) x.startsAt = 'Pick a date and time.';
    const price = Number(f.price), vip = Number(f.vipPrice), cap = Number(f.capacity);
    if (!(price >= 0)) x.price = 'Enter a price in UGX.';
    if (!(vip >= 0)) x.vipPrice = 'Enter a VIP price in UGX.';
    if (!(cap >= 10 && cap <= 10000)) x.capacity = 'Between 10 and 10,000.';
    if (f.seated && cap > 80) x.capacity = 'Seated events use the A1 to H10 grid: 80 seats max.';
    setErrs(x);
    if (Object.keys(x).length) return;
    const data: EventInput = {
      title: f.title.trim(), description: f.description.trim(), category: f.category, city: f.city.trim(), venue: f.venue.trim(),
      startsAt: new Date(f.startsAt).toISOString(), price, vipPrice: vip, capacity: cap, seated: f.seated, image: f.image,
    };
    const opts = {
      onSuccess: () => { refreshAll(qc); toast({ title: event ? 'Event updated' : 'Event published', description: data.title }); onOpenChange(false); },
      onError: (err: unknown) => toast({ title: 'Could not save', description: errMsg(err), variant: 'destructive' as const }),
    };
    if (event) update.mutate({ id: event.id, data }, opts);
    else create.mutate({ data }, opts);
  };

  const pending = create.isPending || update.isPending;
  const E = ({ k }: { k: string }) => (errs[k] ? <div className="text-xs text-[#f0857a] mt-1.5">{errs[k]}</div> : null);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl bg-[#0e1813] border-[#1a2b21] overflow-y-auto p-0">
        <SheetHeader className="p-6 pb-2 text-left">
          <SheetTitle className="text-2xl font-extrabold tracking-tight">{event ? 'Edit event' : 'New event'}</SheetTitle>
          <SheetDescription className="text-[#7E9A88]">{event ? 'Title, date, venue and seating lock once people have booked.' : 'Your event will appear in listings after you save it.'}</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} className="p-6 pt-4 space-y-5" noValidate>
          <div><label className="vt-label">Title</label><input className="vt-input" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Kadongo Kamu Sundays" data-testid="input-event-title" /><E k="title" /></div>
          <div><label className="vt-label">Description</label><textarea rows={4} className="vt-input" value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="What should people expect?" data-testid="input-event-description" /><E k="description" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="vt-label">Category</label>
              <select className="vt-input" value={f.category} onChange={(e) => set('category', e.target.value as EventInput['category'])} data-testid="select-event-category">
                {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div><label className="vt-label">Date and time</label><input type="datetime-local" className="vt-input" value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} data-testid="input-event-date" /><E k="startsAt" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="vt-label">City</label><input className="vt-input" value={f.city} onChange={(e) => set('city', e.target.value)} list="vt-cities" data-testid="input-event-city" /><E k="city" />
              <datalist id="vt-cities"><option value="Kampala" /><option value="Jinja" /><option value="Entebbe" /><option value="Mbarara" /><option value="Gulu" /></datalist>
            </div>
            <div><label className="vt-label">Venue</label><input className="vt-input" value={f.venue} onChange={(e) => set('venue', e.target.value)} placeholder="Kololo Airstrip" data-testid="input-event-venue" /><E k="venue" /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="vt-label">Regular UGX</label><input inputMode="numeric" className="vt-input" value={f.price} onChange={(e) => set('price', e.target.value.replace(/\D/g, ''))} data-testid="input-event-price" /><E k="price" /></div>
            <div><label className="vt-label">VIP UGX</label><input inputMode="numeric" className="vt-input" value={f.vipPrice} onChange={(e) => set('vipPrice', e.target.value.replace(/\D/g, ''))} data-testid="input-event-vip" /><E k="vipPrice" /></div>
            <div><label className="vt-label">Capacity</label><input inputMode="numeric" className="vt-input" value={f.capacity} onChange={(e) => set('capacity', e.target.value.replace(/\D/g, ''))} data-testid="input-event-capacity" /><E k="capacity" /></div>
          </div>
          <label className="flex items-center justify-between gap-4 rounded-lg border border-[#213528] p-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold">Seated event</div>
              <div className="text-xs text-[#7E9A88] mt-0.5">Fans pick seats from rows A to H, 10 per row (up to 80).</div>
            </div>
            <Switch checked={f.seated} onCheckedChange={(v) => set('seated', v)} data-testid="switch-event-seated" />
          </label>
          <div>
            <label className="vt-label">Cover image</label>
            <div className="grid grid-cols-3 gap-2">
              {PRESET_IMAGES.map((img) => (
                <button type="button" key={img.src} onClick={() => set('image', img.src)} className={`relative aspect-[4/3] rounded-md overflow-hidden border-2 transition-all ${f.image === img.src ? 'border-[#22C35D] shadow-[0_0_14px_rgba(34,195,93,.45)]' : 'border-transparent opacity-70 hover:opacity-100'}`} data-testid={`button-image-${img.label}`}>
                  <img src={img.src} alt={img.label} className="w-full h-full object-cover" />
                  {f.image === img.src && <span className="absolute top-1 right-1 grid place-items-center w-5 h-5 rounded-full bg-[#22C35D] text-[#06110A]"><Check className="w-3 h-3" /></span>}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 pt-2 sticky bottom-0 bg-[#0e1813] py-4 -mx-6 px-6 border-t border-[#1a2b21]">
            <button type="button" className="vt-btn vt-ghost flex-1" onClick={() => onOpenChange(false)}>Cancel</button>
            <button type="submit" className="vt-btn vt-primary flex-[2]" disabled={pending} data-testid="button-save-event">{pending ? 'Saving...' : event ? 'Save changes' : 'Publish event'}</button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
