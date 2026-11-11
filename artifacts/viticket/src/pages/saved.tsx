import { Link } from 'wouter';
import { Heart } from 'lucide-react';
import { useListEvents } from '@workspace/api-client-react';
import { EventCard, EventCardSkeleton } from '@/components/event-card';
import { EmptyState, ErrorState, PageHeader } from '@/components/layout';
import { usePageMeta, useSaved } from '@/lib/viticket';

export default function Saved() {
  usePageMeta('Saved events', 'Events you have saved on this device.');
  const { saved } = useSaved();
  const events = useListEvents();
  const list = (events.data ?? []).filter((e) => saved.includes(e.id));

  return (
    <div className="mx-auto max-w-7xl px-4 md:px-8 pt-8 md:pt-14">
      <PageHeader eyebrow="Shortlist" title="Saved for later" sub="Kept on this device only. Clear your browser data and they go too." />
      <div className="mt-8">
        {events.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <EventCardSkeleton key={i} />)}</div>
        ) : events.isError ? (
          <ErrorState onRetry={() => events.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState icon={<Heart className="w-6 h-6" />} title="Nothing saved yet" body="Tap the heart on any event to keep it here while you round up your people." action={<Link href="/events" className="vt-btn vt-primary">Browse events</Link>} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">{list.map((e) => <EventCard key={e.id} event={e} />)}</div>
        )}
      </div>
    </div>
  );
}
