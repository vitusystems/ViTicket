import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ImagePlus, Plus, Upload, X } from 'lucide-react';
import { useCreateEvent, useCreateEventFlyerUpload, useUpdateAdminEventDetails, useUpdateEvent, EventInputCategory } from '@workspace/api-client-react';
import type { Event, EventInput } from '@workspace/api-client-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { PRESET_IMAGES, errMsg, refreshAll } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

const CATS = Object.values(EventInputCategory);
type BuiltInTicketName = 'Regular' | 'VIP' | 'VVIP' | 'Table';
type CustomTicketForm = { id: string; name: string; price: string };
const TIER_OPTIONS: { name: BuiltInTicketName; description: string }[] = [
  { name: 'Regular', description: 'General admission' },
  { name: 'VIP', description: 'Premium entry' },
  { name: 'VVIP', description: 'Top-tier access' },
  { name: 'Table', description: 'Price per table booking' },
];

function toLocal(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}

const blank = {
  title: '', description: '', category: 'Music' as EventInput['category'], city: 'Kampala', venue: '',
  startsAt: '', enabledTiers: ['Regular', 'VIP'] as BuiltInTicketName[],
  ticketPrices: { Regular: '50000', VIP: '120000', VVIP: '', Table: '' } as Record<BuiltInTicketName, string>,
  capacity: '80', seated: false, image: PRESET_IMAGES[0].src,
};

export function EventFormSheet({ open, onOpenChange, event, adminMode = false }: { open: boolean; onOpenChange: (o: boolean) => void; event: Event | null; adminMode?: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateEvent();
  const requestFlyerUpload = useCreateEventFlyerUpload();
  const update = useUpdateEvent();
  const adminUpdate = useUpdateAdminEventDetails();
  const [f, setF] = useState(blank);
  const [customTicketTypes, setCustomTicketTypes] = useState<CustomTicketForm[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [flyerFile, setFlyerFile] = useState<File | null>(null);
  const [flyerPreview, setFlyerPreview] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!flyerFile) { setFlyerPreview(''); return; }
    const url = URL.createObjectURL(flyerFile);
    setFlyerPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [flyerFile]);

  useEffect(() => {
    if (!open) return;
    setErrs({});
    setFlyerFile(null);
    if (event) {
      const ticketTypes = event.ticketTypes?.length ? event.ticketTypes : [
        { name: 'Regular' as const, price: event.price },
        { name: 'VIP' as const, price: event.vipPrice },
      ];
      const builtInTypes = ticketTypes.filter((ticket) => TIER_OPTIONS.some((option) => option.name === ticket.name));
      const ticketPrices = { Regular: '', VIP: '', VVIP: '', Table: '' } as Record<BuiltInTicketName, string>;
      builtInTypes.forEach((ticket) => { ticketPrices[ticket.name as BuiltInTicketName] = String(ticket.price); });
      setCustomTicketTypes(ticketTypes
        .filter((ticket) => !TIER_OPTIONS.some((option) => option.name === ticket.name))
        .map((ticket, index) => ({ id: `existing-${index}`, name: ticket.name, price: String(ticket.price) })));
      setF({
        title: event.title, description: event.description, category: event.category, city: event.city, venue: event.venue,
        startsAt: toLocal(event.startsAt), enabledTiers: builtInTypes.map((ticket) => ticket.name as BuiltInTicketName), ticketPrices,
        capacity: String(event.capacity), seated: event.seated, image: event.image || PRESET_IMAGES[0].src,
      });
    } else {
      setCustomTicketTypes([]);
      setF(blank);
    }
  }, [open, event]);

  const set = <K extends keyof typeof blank>(k: K, v: (typeof blank)[K]) => setF((p) => ({ ...p, [k]: v }));
  const setTicketPrice = (name: BuiltInTicketName, value: string) => setF((p) => ({ ...p, ticketPrices: { ...p.ticketPrices, [name]: value } }));
  const toggleTier = (name: BuiltInTicketName) => setF((p) => ({
    ...p,
    enabledTiers: p.enabledTiers.includes(name) ? p.enabledTiers.filter((tier) => tier !== name) : [...p.enabledTiers, name],
  }));
  const updateCustomType = (id: string, field: 'name' | 'price', value: string) => setCustomTicketTypes((types) =>
    types.map((type) => type.id === id ? { ...type, [field]: value } : type));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (f.title.trim().length < 3) x.title = 'At least 3 characters.';
    if (f.description.trim().length < 10) x.description = 'Tell people a bit more (10+ characters).';
    if (f.city.trim().length < 2) x.city = 'Required.';
    if (f.venue.trim().length < 2) x.venue = 'Required.';
    if (!f.startsAt || isNaN(new Date(f.startsAt).getTime())) x.startsAt = 'Pick a date and time.';
    if (!f.enabledTiers.length && !customTicketTypes.length) x.ticketTypes = 'Choose or add at least one ticket type to sell.';
    if (f.seated && f.enabledTiers.includes('Table')) x.ticketTypes = 'Table bookings are available for general-admission events only.';
    const ticketTypes = [
      ...f.enabledTiers.map((name) => ({ name, price: Number(f.ticketPrices[name]) })),
      ...customTicketTypes.map((type) => ({ name: type.name.trim(), price: Number(type.price) })),
    ];
    if (ticketTypes.length > 12) x.ticketTypes = 'You can offer up to 12 ticket types per event.';
    customTicketTypes.forEach((type) => {
      if (!type.name.trim() || type.name.trim().length > 40) x[`custom-name-${type.id}`] = 'Enter a name from 1 to 40 characters.';
    });
    if (new Set(ticketTypes.map((ticket) => ticket.name.toLowerCase())).size !== ticketTypes.length) {
      x.ticketTypes = 'Ticket type names must be unique.';
    }
    for (const name of f.enabledTiers) {
      const rawPrice = f.ticketPrices[name].trim();
      const value = Number(rawPrice);
      if (!rawPrice || !Number.isInteger(value) || value < 0 || value > 10_000_000) {
        x[`ticket-${name}`] = 'Enter a whole-number price from 0 to 10,000,000 UGX.';
      }
    }
    for (const type of customTicketTypes) {
      const rawPrice = type.price.trim();
      const value = Number(rawPrice);
      if (!rawPrice || !Number.isInteger(value) || value < 0 || value > 10_000_000) {
        x[`custom-price-${type.id}`] = 'Enter a whole-number price from 0 to 10,000,000 UGX.';
      }
    }
    const cap = Number(f.capacity);
    if (!(cap >= 10 && cap <= 10000)) x.capacity = 'Between 10 and 10,000.';
    if (f.seated && cap > 80) x.capacity = 'Seated events use the A1 to H10 grid: 80 seats max.';
    setErrs(x);
    if (Object.keys(x).length) return;
    let image = f.image;
    if (flyerFile) {
      try {
        setUploading(true);
        const upload = await requestFlyerUpload.mutateAsync({
          data: { name: flyerFile.name, size: flyerFile.size, contentType: flyerFile.type as 'image/jpeg' | 'image/png' | 'image/webp' },
        });
        const response = await fetch(upload.uploadURL, {
          method: 'PUT',
          headers: { 'Content-Type': flyerFile.type },
          body: flyerFile,
        });
        if (!response.ok) throw new Error('The flyer upload did not complete. Please try again.');
        image = upload.objectPath;
      } catch (err) {
        setUploading(false);
        toast({ title: 'Flyer upload failed', description: errMsg(err), variant: 'destructive' });
        return;
      } finally {
        setUploading(false);
      }
    }
    const data: EventInput = {
      title: f.title.trim(), description: f.description.trim(), category: f.category, city: f.city.trim(), venue: f.venue.trim(),
      startsAt: new Date(f.startsAt).toISOString(),
      price: Math.min(...ticketTypes.map((ticket) => ticket.price)),
      vipPrice: ticketTypes.find((ticket) => ticket.name === 'VIP')?.price ?? Math.min(...ticketTypes.map((ticket) => ticket.price)),
      ticketTypes, capacity: cap, seated: f.seated, image,
    };
    const opts = {
      onSuccess: () => { refreshAll(qc); toast({ title: event ? 'Event updated' : 'Event published', description: data.title }); onOpenChange(false); },
      onError: (err: unknown) => toast({ title: 'Could not save', description: errMsg(err), variant: 'destructive' as const }),
    };
    if (event && adminMode) adminUpdate.mutate({ id: event.id, data }, opts);
    else if (event) update.mutate({ id: event.id, data }, opts);
    else create.mutate({ data }, opts);
  };

  const pending = create.isPending || update.isPending || adminUpdate.isPending || requestFlyerUpload.isPending || uploading;
  const E = ({ k }: { k: string }) => (errs[k] ? <div className="text-xs text-[#f0857a] mt-1.5">{errs[k]}</div> : null);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl bg-[#0e1813] border-[#1a2b21] overflow-y-auto p-0">
        <SheetHeader className="p-6 pb-2 text-left">
          <SheetTitle className="text-2xl font-extrabold tracking-tight">{event ? 'Edit event' : 'New event'}</SheetTitle>
          <SheetDescription className="text-[#7E9A88]">{adminMode ? 'Update the listing as an administrator. Existing booking protections still apply.' : event ? 'Title, date, venue and seating lock once people have booked.' : 'Your event will appear in listings after you save it.'}</SheetDescription>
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
          <div>
            <div className="flex items-end justify-between gap-3 mb-2">
              <div><label className="vt-label mb-0">Ticket types and prices</label><p className="text-xs text-[#7E9A88] mt-1">Choose the options buyers can book. Capacity is shared across the event.</p></div>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {TIER_OPTIONS.map(({ name, description }) => {
                const enabled = f.enabledTiers.includes(name);
                return <div key={name} className={`rounded-lg border p-3 ${enabled ? 'border-[#31523b] bg-[#101d15]' : 'border-[#213528] bg-[#0b1410]'}`}>
                  <button type="button" aria-pressed={enabled} onClick={() => toggleTier(name)} className="flex w-full items-center gap-2 text-left" data-testid={`button-event-tier-${name}`}>
                    <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${enabled ? 'border-[#22C35D] bg-[#22C35D] text-[#06110A]' : 'border-[#536b5b]'}`}>{enabled && <Check className="h-3 w-3" />}</span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{name}</span><span className="block text-[10px] text-[#7E9A88]">{description}</span></span>
                  </button>
                  {enabled && <div className="mt-3"><label className="vt-label">{name} price · UGX</label><input inputMode="numeric" className="vt-input" value={f.ticketPrices[name]} onChange={(e) => setTicketPrice(name, e.target.value.replace(/\D/g, ''))} data-testid={`input-event-tier-price-${name}`} /><E k={`ticket-${name}`} /></div>}
                </div>;
              })}
            </div>
            <div className="mt-3 space-y-2">
              {customTicketTypes.map((type, index) => (
                <div key={type.id} className="rounded-lg border border-[#31523b] bg-[#101d15] p-3" data-testid={`row-custom-ticket-type-${index}`}>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#c8d9ce]">Custom ticket type {index + 1}</span>
                    <button
                      type="button"
                      className="grid h-8 w-8 place-items-center rounded-md border border-[#3b302d] text-[#c9978e] hover:bg-[#291c18]"
                      aria-label={`Remove custom ticket type ${index + 1}`}
                      data-testid={`button-remove-custom-ticket-type-${index}`}
                      onClick={() => setCustomTicketTypes((types) => types.filter((item) => item.id !== type.id))}
                    ><X className="h-4 w-4" /></button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="vt-label" htmlFor={`custom-ticket-name-${type.id}`}>Ticket name</label>
                      <input id={`custom-ticket-name-${type.id}`} className="vt-input" maxLength={40} value={type.name} onChange={(e) => updateCustomType(type.id, 'name', e.target.value)} placeholder="Early Bird, Student, Backstage..." data-testid={`input-custom-ticket-name-${index}`} />
                      <E k={`custom-name-${type.id}`} />
                    </div>
                    <div>
                      <label className="vt-label" htmlFor={`custom-ticket-price-${type.id}`}>Price · UGX</label>
                      <input id={`custom-ticket-price-${type.id}`} inputMode="numeric" className="vt-input" value={type.price} onChange={(e) => updateCustomType(type.id, 'price', e.target.value.replace(/\D/g, ''))} data-testid={`input-custom-ticket-price-${index}`} />
                      <E k={`custom-price-${type.id}`} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="vt-btn vt-ghost mt-3 h-9 text-xs"
              data-testid="button-add-custom-ticket-type"
              disabled={f.enabledTiers.length + customTicketTypes.length >= 12}
              onClick={() => setCustomTicketTypes((types) => [...types, { id: `custom-${Date.now()}-${types.length}`, name: '', price: '' }])}
            ><Plus className="h-4 w-4" />Add custom type</button>
            <E k="ticketTypes" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="vt-label">Total capacity</label><input inputMode="numeric" className="vt-input" value={f.capacity} onChange={(e) => set('capacity', e.target.value.replace(/\D/g, ''))} data-testid="input-event-capacity" /><E k="capacity" /></div>
          </div>
          <label className="flex items-center justify-between gap-4 rounded-lg border border-[#213528] p-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold">Seated event</div>
              <div className="text-xs text-[#7E9A88] mt-0.5">Fans pick seats from rows A to H, 10 per row (up to 80). Table bookings use general admission.</div>
            </div>
            <Switch checked={f.seated} onCheckedChange={(v) => set('seated', v)} data-testid="switch-event-seated" />
          </label>
          <div>
            <label className="vt-label">Event flyer or banner</label>
            <p className="text-xs text-[#7E9A88] mt-1 mb-3">{adminMode ? 'Choose a preset cover. An existing custom flyer stays in place unless you select a preset.' : 'Upload a prepared JPEG, PNG or WebP flyer (up to 10 MB), or choose a cover below.'}</p>
            {!adminMode && <label className="flex items-center gap-3 rounded-lg border border-dashed border-[#31523b] bg-[#101d15] px-4 py-3 cursor-pointer hover:border-[#22C35D] transition-colors">
              <span className="grid w-10 h-10 place-items-center rounded-lg bg-[#1E3A24] text-[#22C35D]"><ImagePlus className="w-5 h-5" /></span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-[#E7EFE9]">{flyerFile ? flyerFile.name : 'Choose a flyer or banner'}</span>
                <span className="block text-xs text-[#7E9A88] mt-0.5">{flyerFile ? `${(flyerFile.size / 1024 / 1024).toFixed(1)} MB · ready to upload` : 'Optimized for event pages and share previews'}</span>
              </span>
              <Upload className="w-4 h-4 text-[#22C35D]" />
              <input
                type="file"
                className="sr-only"
                accept="image/jpeg,image/png,image/webp"
                data-testid="input-event-flyer"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (!file) return;
                  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
                    toast({ title: 'Unsupported flyer', description: 'Choose a JPEG, PNG or WebP image up to 10 MB.', variant: 'destructive' });
                    return;
                  }
                  setFlyerFile(file);
                }}
              />
            </label>}
            {(flyerPreview || f.image) && (
              <div className="relative mt-3 aspect-[16/9] overflow-hidden rounded-lg border border-[#213528] bg-[#0B1410]">
                <img src={flyerPreview || f.image} alt="Event flyer preview" className="h-full w-full object-cover" />
                {flyerFile && (
                  <button type="button" onClick={() => { setFlyerFile(null); set('image', event?.image || PRESET_IMAGES[0].src); }} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/70 text-white" aria-label="Remove uploaded flyer">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {PRESET_IMAGES.map((img) => (
                <button type="button" key={img.src} onClick={() => { setFlyerFile(null); set('image', img.src); }} className={`relative aspect-[4/3] rounded overflow-hidden border-2 transition-all ${f.image === img.src ? 'border-[#22C35D]' : 'border-transparent opacity-70 hover:opacity-100'}`} data-testid={`button-image-${img.label}`}>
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
