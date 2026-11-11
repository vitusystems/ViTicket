import { type ReactNode, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Layout } from '@/components/layout';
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
import Travel from '@/pages/travel';
import TravelDetail from '@/pages/travel-detail';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 10000, retry: 1, refetchOnWindowFocus: true } },
});

function ScrollTop() {
  const [loc] = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc]);
  return null;
}

function Router() {
  return (
    <Layout>
      <ScrollTop />
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/events" component={Events} />
          <Route path="/events/:id" component={EventDetail} />
          <Route path="/travel" component={Travel} />
          <Route path="/travel/:id" component={TravelDetail} />
          <Route path="/checkout/:id" component={Checkout} />
          <Route path="/tickets" component={Tickets} />
          <Route path="/saved" component={Saved} />
          <Route path="/organizer" component={Organizer} />
          <Route path="/organizer/attendees" component={Attendees} />
          <Route path="/check-in" component={CheckIn} />
          <Route path="/help" component={Help} />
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

function App() {
  useEffect(() => { document.documentElement.classList.add('dark'); }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
