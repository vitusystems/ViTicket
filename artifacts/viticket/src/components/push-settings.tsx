import { useEffect, useState } from 'react';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { useGetPushConfig, useSavePushSubscription, useRemovePushSubscription } from '@workspace/api-client-react';
import { errMsg } from '@/lib/viticket';
import { useToast } from '@/hooks/use-toast';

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
    setSupported(!!(window.isSecureContext && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window));
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready
      .then(reg => reg.pushManager.getSubscription())
      .then(subscription => setSubscribed(!!subscription))
      .catch(() => setSubscribed(false));
  }, []);

  const enable = async () => {
    if (!config.data?.enabled || !config.data.publicKey) return;
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow notifications in your browser settings to receive ticket updates.');
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(config.data.publicKey) as BufferSource,
      });
      const value = subscription.toJSON();
      const keys = value.keys;
      if (!value.endpoint || !keys?.auth || !keys.p256dh) throw new Error('Your browser returned an incomplete push subscription.');
      await save.mutateAsync({ data: { endpoint: value.endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } } });
      setSubscribed(true);
      toast({ title: 'Push notifications enabled', description: 'Ticket updates can now appear in this browser.' });
    } catch (e) {
      toast({ title: 'Could not enable notifications', description: errMsg(e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await remove.mutateAsync({ data: { endpoint: subscription.endpoint } });
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      toast({ title: 'Push notifications turned off' });
    } catch (e) {
      toast({ title: 'Could not turn off notifications', description: errMsg(e), variant: 'destructive' });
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
            <button className={`vt-btn ${subscribed ? 'vt-ghost' : 'vt-primary'} mt-3`} onClick={subscribed ? disable : enable} disabled={busy || config.isLoading} data-testid="button-push-toggle">
              {subscribed ? <><BellOff className="w-4 h-4" />{busy ? 'Turning off…' : 'Turn off'}</> :
                <><Bell className="w-4 h-4" />{busy ? 'Enabling…' : 'Enable push notifications'}</>}
            </button>
          )}
          {config.isError && <p className="text-xs text-[#f0857a] mt-2">Could not check notification setup. Refresh your account page and try again.</p>}
        </div>
      </div>
    </section>
  );
}
