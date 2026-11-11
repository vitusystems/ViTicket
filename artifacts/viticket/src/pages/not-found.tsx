import { Link } from 'wouter';
import { usePageMeta } from '@/lib/viticket';

export default function NotFound() {
  usePageMeta('Not found');
  return (
    <div className="mx-auto max-w-xl px-4 pt-24 text-center">
      <div className="font-mono text-[#22C35D] text-sm tracking-widest">404</div>
      <h1 className="vt-h1 mt-4">Wrong door.</h1>
      <p className="mt-4 text-[#7E9A88]">This page isn't on the guest list. The party is probably back this way.</p>
      <Link href="/" className="vt-btn vt-primary mt-8">Back to discovery</Link>
    </div>
  );
}
