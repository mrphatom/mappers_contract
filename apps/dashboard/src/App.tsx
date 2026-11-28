import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Switch,
  Route,
  Router as WouterRouter,
  Link,
  useLocation,
} from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Activity,
  LayoutDashboard,
  List,
  PlusCircle,
  X,
  Menu,
  Orbit,
} from "lucide-react";
import { SolanaWalletProvider } from "@/components/wallet-provider";
import { WalletButton } from "@/components/wallet-button";
import WebGLBackground from "@/components/webgl-background";
import { PageTransition } from "@/components/motion";
import NotFound from "@/pages/not-found";

import Dashboard from "./pages/dashboard";
import Jobs from "./pages/jobs";
import CreateJob from "./pages/create-job";
import JobDetail from "./pages/job-detail";
import Oracle from "./pages/oracle";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, retry: 1 },
  },
});

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/jobs", label: "Escrows", icon: List },
  { href: "/jobs/new", label: "New Escrow", icon: PlusCircle },
  { href: "/oracle", label: "Oracle", icon: Activity },
];

function isActive(href: string, location: string) {
  if (href === "/") return location === "/";
  if (href === "/jobs")
    return location.startsWith("/jobs/") && location !== "/jobs/new";
  if (href === "/jobs/new") return location === "/jobs/new";
  return location === href;
}

/* ── Logo mark ─────────────────────────────────────────────── */
function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative w-9 h-9 flex items-center justify-center shrink-0">
        <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-[#2dffb3]/25 to-[#a855f7]/25 blur-md animate-pulse" />
        <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-[#2dffb3] to-[#19d3a2] flex items-center justify-center shadow-[0_0_24px_rgba(45,255,179,0.35)]">
          <Orbit className="w-5 h-5 text-[#03130c]" strokeWidth={2.2} />
        </div>
      </div>
      {!compact && (
        <div className="leading-none">
          <div className="display font-bold text-[15px] tracking-tight text-white">
            Mappers
          </div>
          <div className="text-[9px] font-mono text-[#2dffb3]/70 uppercase tracking-[0.25em] mt-1">
            Protocol
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Desktop icon rail ─────────────────────────────────────── */
function IconRail({ location }: { location: string }) {
  return (
    <aside className="hidden md:flex flex-col items-center w-[76px] shrink-0 min-h-dvh py-5 gap-2 relative z-20">
      <div className="absolute inset-y-4 left-1/2 -translate-x-1/2 w-px bg-gradient-to-b from-transparent via-white/[0.08] to-transparent" />
      <div className="mb-4">
        <Logo compact />
      </div>

      <nav className="flex-1 flex flex-col items-center gap-1.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(href, location);
          return (
            <Link
              key={href}
              href={href}
              title={label}
              aria-label={label}
              className="group relative"
            >
              {active && (
                <motion.span
                  layoutId="rail-indicator"
                  className="absolute -left-2.5 top-1/2 -translate-y-1/2 w-[3px] h-7 rounded-full bg-gradient-to-b from-[#2dffb3] to-[#7dd3fc] shadow-[0_0_12px_rgba(45,255,179,0.8)]"
                  transition={{ type: "spring", stiffness: 500, damping: 34 }}
                />
              )}
              <motion.span
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.94 }}
                className={`relative flex items-center justify-center w-11 h-11 rounded-xl border transition-colors duration-200 ${
                  active
                    ? "bg-[#2dffb3]/[0.12] border-[#2dffb3]/30 text-[#2dffb3]"
                    : "glass text-white/40 border-white/[0.06] group-hover:text-white/85 group-hover:border-white/[0.14]"
                }`}
              >
                <Icon
                  className="w-[18px] h-[18px]"
                  strokeWidth={active ? 2.3 : 1.8}
                />
              </motion.span>
              {/* tooltip */}
              <span className="pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg glass-deep text-[10px] font-mono text-white/80 whitespace-nowrap opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 z-50">
                {label}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-col items-center gap-3">
        <div className="glass rounded-xl px-2 py-2 flex flex-col items-center gap-1.5">
          <span className="pulse-dot bg-[#2dffb3]" />
          <span className="text-[8px] font-mono text-white/35 uppercase tracking-widest [writing-mode:vertical-rl]">
            Devnet
          </span>
        </div>
        <WalletButton compact />
      </div>
    </aside>
  );
}

/* ── Mobile top bar + drawer ───────────────────────────────── */
function MobileBar({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-16 border-b border-white/[0.06] bg-[#05070f]/70 backdrop-blur-2xl">
      <Logo />
      <div className="flex items-center gap-2">
        <WalletButton compact />
        <button
          onClick={onMenu}
          aria-label="Open menu"
          className="w-10 h-10 flex items-center justify-center glass rounded-xl text-white/50 active:scale-95 transition-transform"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
}

function MobileDrawer({
  open,
  onClose,
  location,
}: {
  open: boolean;
  onClose: () => void;
  location: string;
}) {
  return (
    <AnimatePresenceCompat open={open}>
      <div className="md:hidden fixed inset-0 z-50">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        />
        <motion.div
          initial={{ x: "-100%" }}
          animate={{ x: 0 }}
          exit={{ x: "-100%" }}
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
          className="absolute left-0 top-0 bottom-0 w-72 max-w-[85vw] glass-deep border-r border-white/[0.08] flex flex-col"
        >
          <div className="h-16 flex items-center justify-between px-5 border-b border-white/[0.06]">
            <Logo />
            <button
              onClick={onClose}
              aria-label="Close menu"
              className="w-9 h-9 flex items-center justify-center glass rounded-lg text-white/50 active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <nav className="flex-1 py-5 px-3 space-y-1.5">
            {NAV.map(({ href, label, icon: Icon }) => {
              const active = isActive(href, location);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onClose}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl font-mono text-sm transition-colors ${
                    active
                      ? "bg-[#2dffb3]/[0.1] text-[#2dffb3] border border-[#2dffb3]/20"
                      : "text-white/40 hover:text-white/80 hover:bg-white/[0.04] border border-transparent"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="px-4 py-4 border-t border-white/[0.06]">
            <WalletButton />
            <p className="mt-3 text-[9px] font-mono text-white/25 break-all leading-relaxed">
              C2SY2MDge8KLkbxs4AqDBRTvgmaJ1xrBnNpL1oWciWdH
            </p>
          </div>
        </motion.div>
      </div>
    </AnimatePresenceCompat>
  );
}

function AnimatePresenceCompat({
  open,
  children,
}: {
  open: boolean;
  children: React.ReactNode;
}) {
  return <AnimatePresence>{open ? children : null}</AnimatePresence>;
}

/* ── Mobile floating dock ──────────────────────────────────── */
function MobileDock({ location }: { location: string }) {
  return (
    <nav className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-2 py-1.5 rounded-2xl glass-deep border-white/[0.1] shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(href, location);
        return (
          <Link
            key={href}
            href={href}
            aria-label={label}
            className={`relative flex items-center justify-center w-12 h-11 rounded-xl transition-colors ${
              active ? "text-[#2dffb3]" : "text-white/35"
            }`}
          >
            {active && (
              <motion.span
                layoutId="dock-pill"
                className="absolute inset-0 rounded-xl bg-[#2dffb3]/[0.12] border border-[#2dffb3]/25"
                transition={{ type: "spring", stiffness: 500, damping: 34 }}
              />
            )}
            <Icon
              className="relative w-5 h-5"
              strokeWidth={active ? 2.4 : 1.8}
            />
          </Link>
        );
      })}
    </nav>
  );
}

/* ── Shell ─────────────────────────────────────────────────── */
function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex min-h-dvh w-full">
      <IconRail location={location} />
      <MobileDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        location={location}
      />

      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* blueprint grid texture */}
        <div className="absolute inset-0 bg-blueprint pointer-events-none" />
        <MobileBar onMenu={() => setDrawerOpen(true)} />
        <main className="relative flex-1 flex flex-col pb-24 md:pb-0 min-w-0">
          {children}
        </main>
      </div>

      <MobileDock location={location} />
    </div>
  );
}

function Router() {
  const [location] = useLocation();
  return (
    <Shell>
      <PageTransition routeKey={location}>
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/jobs" component={Jobs} />
          <Route path="/jobs/new" component={CreateJob} />
          <Route path="/jobs/:jobId" component={JobDetail} />
          <Route path="/oracle" component={Oracle} />
          <Route component={NotFound} />
        </Switch>
      </PageTransition>
    </Shell>
  );
}

export default function App() {
  return (
    <SolanaWalletProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <WebGLBackground />
            <div className="noise-overlay" aria-hidden="true" />
            <div className="relative z-10 flex min-h-dvh w-full">
              <Router />
            </div>
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </SolanaWalletProvider>
  );
}
