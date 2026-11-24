import { type ReactNode, useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, useClerk } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { dark } from '@clerk/themes';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Layout } from '@/components/layout';
import { PresenceHeartbeat } from '@/components/presence-heartbeat';
import { useRecordSiteVisit } from '@workspace/api-client-react';
import { classifyWebVisitPath, getWebVisitorId } from '@/lib/site-visits';
import { Protected } from '@/lib/auth';
import NotFound from '@/pages/not-found';
import Home from '@/pages/home';
import Events from '@/pages/events';
import EventDetail from '@/pages/event-detail';
import Checkout from '@/pages/checkout';
import Tickets from '@/pages/tickets';
import Saved from '@/pages/saved';
import Organizer from '@/pages/organizer';
import Attendees from '@/pages/attendees';
import CheckIn from '@/pages/check-in';
import Help from '@/pages/help';
import Documentation from '@/pages/documentation';
import Travel from '@/pages/travel';
import TravelDetail from '@/pages/travel-detail';
import AccountPage from '@/pages/account';
import Gates from '@/pages/gates';
import OrganizerTeam from '@/pages/organizer-team';
import OrganizerPayouts from '@/pages/organizer-payouts';
import OrganizerFinance from '@/pages/organizer-finance';
import AdminPage from '@/pages/admin';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

// REQUIRED — copy verbatim. Resolves the key from window.location.hostname so the
// same build serves multiple Clerk custom domains.
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

// REQUIRED — copy verbatim. Empty in dev, auto-set in prod.
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || '/'
    : path;
}

if (!clerkPubKey) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');
}

const clerkAppearance = {
  theme: dark,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#22C35D',
    colorForeground: '#E7EFE9',
    colorMutedForeground: '#9bb7a5',
    colorDanger: '#f0857a',
    colorBackground: '#0f1a14',
    colorInput: '#0B1410',
    colorInputForeground: '#E7EFE9',
    colorNeutral: '#E7EFE9',
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
    borderRadius: '0.6rem',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-[#0f1a14] border border-[#1f3527] rounded-xl w-[440px] max-w-full overflow-hidden shadow-xl',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-[#E7EFE9] font-extrabold tracking-tight',
    headerSubtitle: 'text-[#9bb7a5]',
    socialButtonsBlockButtonText: 'text-[#E7EFE9] font-medium',
    formFieldLabel: 'text-[#cfe0d4] font-medium',
    footerActionLink: 'text-[#22C35D] font-semibold hover:text-[#2bd96a]',
    footerActionText: 'text-[#9bb7a5]',
    dividerText: 'text-[#7E9A88]',
    identityPreviewEditButton: 'text-[#22C35D]',
    formFieldSuccessText: 'text-[#22C35D]',
    alertText: 'text-[#f3c3bd]',
    logoBox: 'justify-center',
    logoImage: 'h-11 w-11',
    socialButtonsBlockButton: 'bg-[#111D17] border border-[#1f3527]',
    formButtonPrimary: 'bg-[#22C35D] text-[#06110b] font-bold shadow-none',
    formFieldInput: 'bg-[#0B1410] border border-[#1f3527] text-[#E7EFE9]',
    footerAction: 'bg-[#0c1611] border-t border-[#16241c]',
    dividerLine: 'bg-[#1f3527]',
    alert: 'bg-[#2a1512] border border-[#4a2420]',
    otpCodeFieldInput: 'bg-[#0B1410] border border-[#1f3527] text-[#E7EFE9]',
    formFieldRow: 'gap-3',
    main: 'gap-5',
  },
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10000, retry: 1, refetchOnWindowFocus: true } },
});

function ScrollTop() {
  const [loc] = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc]);
  return null;
}

function SignInPage() {
  return (
    <div className="flex min-h-[80dvh] items-center justify-center px-4 py-10">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="flex min-h-[80dvh] items-center justify-center px-4 py-10">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </div>
  );
}

// Clears all cached query data whenever the signed-in user changes.
function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  return null;
}

const CheckoutPage = () => <Protected need="signed-in"><Checkout /></Protected>;
const TicketsPage = () => <Protected need="signed-in"><Tickets /></Protected>;
const AccountRoute = () => <Protected need="signed-in"><AccountPage /></Protected>;
const AdminRoute = () => <Protected need="signed-in"><AdminPage /></Protected>;
const OrganizerPage = () => <Protected need="organizer"><Organizer /></Protected>;
const GatesPage = () => <Protected need="organizer"><Gates /></Protected>;
const OrganizerTeamPage = () => <Protected need="organizer"><OrganizerTeam /></Protected>;
const OrganizerPayoutsPage = () => <Protected need="organizer"><OrganizerPayouts /></Protected>;
const OrganizerFinancePage = () => <Protected need="finance"><OrganizerFinance /></Protected>;
const EventGuestsPage = () => <Protected need="guest-list"><Attendees /></Protected>;
const CheckInPage = () => <Protected need="door"><CheckIn /></Protected>;

function Router() {
  return (
    <Layout>
      <ScrollTop />
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
          <Route path="/events" component={Events} />
          <Route path="/events/:id" component={EventDetail} />
          <Route path="/travel" component={Travel} />
          <Route path="/travel/:id" component={TravelDetail} />
          <Route path="/checkout/:id" component={CheckoutPage} />
          <Route path="/tickets" component={TicketsPage} />
          <Route path="/saved" component={Saved} />
          <Route path="/account" component={AccountRoute} />
          <Route path="/admin" component={AdminRoute} />
          <Route path="/organizer" component={OrganizerPage} />
          <Route path="/organizer/attendees" component={EventGuestsPage} />
          <Route path="/organizer/gates" component={GatesPage} />
          <Route path="/organizer/team" component={OrganizerTeamPage} />
          <Route path="/organizer/payouts" component={OrganizerPayoutsPage} />
          <Route path="/organizer/finance" component={OrganizerFinancePage} />
          <Route path="/check-in" component={CheckInPage} />
          <Route path="/help" component={Help} />
          <Route path="/documentation" component={Documentation} />
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </Layout>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: 'Welcome back to viticket', subtitle: 'Sign in to book, hold your tickets and run your door' } },
        signUp: { start: { title: 'Create your viticket account', subtitle: 'Create an account to save tickets and manage events' } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <PresenceHeartbeat />
        <WebVisitTracker />
        <TooltipProvider>
          <Router />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function WebVisitTracker() {
  const [location] = useLocation();
  const recordVisit = useRecordSiteVisit({ mutation: { retry: false } });
  const mutateRef = useRef(recordVisit.mutate);
  const lastLocation = useRef<string | null>(null);
  mutateRef.current = recordVisit.mutate;

  useEffect(() => {
    if (lastLocation.current === location) return;
    lastLocation.current = location;
    const route = classifyWebVisitPath(location);
    if (!route) return;
    const visitorId = getWebVisitorId();
    if (!visitorId) return;
    mutateRef.current({ data: { visitorId, channel: 'web', route } });
  }, [location]);

  return null;
}

function App() {
  useEffect(() => {
    document.documentElement.classList.add('dark');
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`).catch(() => undefined);
    }
  }, []);
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
