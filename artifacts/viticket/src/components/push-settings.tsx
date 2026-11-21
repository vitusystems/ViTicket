import { useEffect, useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { useGetPushConfig, useSavePushSubscription, useRemovePushSubscription } from '@workspace/api-client-react';
import { errMsg } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';
import { Switch } from '@/components/ui/switch';

function decodeKey(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(bytes, c => c.charCodeAt(0));
}

export function PushSettings() {
  const config = useGetPushConfig();
  const save = useSavePushSubscription();
  const remove = useRemovePushSubscription();
  const { toast } = useToast();
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const canUsePush = !!(window.isSecureContext && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window);
    setSupported(canUsePush);
    if (!canUsePush) return;

    let active = true;
    const sync = async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (active) setSubscribed(Notification.permission === 'granted' && !!subscription);
      } catch {
        if (active) setSubscribed(false);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    void sync();
    window.addEventListener('focus', onVisibilityChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener('focus', onVisibilityChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const enable = async () => {
    if (!config.data?.enabled || !config.data.publicKey) return;
    setBusy(true);
    let createdSubscription: PushSubscription | undefined;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow notifications in your browser settings to receive ticket updates.');
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing ?? (createdSubscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(config.data.publicKey) as BufferSource,
        }));
      const value = subscription.toJSON();
      const keys = value.keys;
      if (!value.endpoint || !keys?.auth || !keys.p256dh) throw new Error('Your browser returned an incomplete push subscription.');
      await save.mutateAsync({ data: { endpoint: value.endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } } });
      setSubscribed(true);
      toast({ title: 'Push notifications enabled', description: 'Ticket updates can now appear in this browser.' });
    } catch (e) {
      if (createdSubscription) await createdSubscription.unsubscribe().catch(() => false);
      setSubscribed(false);
      toast({ title: 'Could not enable notifications', description: errMsg(e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    let removedFromViticket = false;
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await remove.mutateAsync({ data: { endpoint: subscription.endpoint } });
        removedFromViticket = true;
        await subscription.unsubscribe().catch(() => false);
      }
      setSubscribed(false);
      toast({ title: 'Push notifications turned off' });
    } catch (e) {
      if (removedFromViticket) {
        setSubscribed(false);
        toast({ title: 'Push notifications turned off', description: 'Viticket has removed this browser subscription.' });
      } else {
        toast({ title: 'Could not turn off notifications', description: errMsg(e), variant: 'destructive' });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="vt-surface p-5 mt-5" data-testid="panel-push-notifications">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 shrink-0 grid place-items-center rounded-xl bg-[#1E3A24] border border-[#22C35D]/30 text-[#22C35D]">
          {subscribed ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-bold">Push notifications</h2>
          <p className="text-sm text-[#7E9A88] mt-1 leading-relaxed">
            {subscribed ? 'This browser is subscribed to ticket updates.' :
              !supported ? 'Push notifications are not supported in this browser.' :
              config.isLoading ? 'Checking notification setup…' :
              !config.data?.enabled ? 'Push delivery is being configured.' :
              'Get ticket updates in this browser. Nothing is sent until you opt in.'}
          </p>
          {supported && config.data?.enabled && (
            <div className="mt-3 flex items-center gap-3">
              <Switch
                id="push-notifications-switch"
                checked={subscribed}
                onCheckedChange={(checked) => { if (checked) void enable(); else void disable(); }}
                disabled={busy || config.isLoading}
                aria-label="Push notifications"
                data-testid="button-push-toggle"
                className="data-[state=checked]:bg-[#22C35D] data-[state=unchecked]:bg-[#293b2f] data-[state=checked]:border-[#22C35D] data-[state=unchecked]:border-[#45604e] focus-visible:ring-[#22C35D]"
              />
              <span className="text-xs font-semibold text-[#B9CCBF]" aria-live="polite">
                {busy ? 'Updating…' : subscribed ? 'On' : 'Off'}
              </span>
              {busy && <span className="sr-only" role="status">Updating push notification preference</span>}
            </div>
          )}
          {config.isError && <p className="text-xs text-[#f0857a] mt-2">Could not check notification setup. Refresh your account page and try again.</p>}
        </div>
      </div>
    </section>
  );
}
