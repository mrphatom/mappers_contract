import { useState, useEffect } from "react";
import {
  motion,
  AnimatePresence,
  useScroll,
  useMotionValueEvent,
} from "framer-motion";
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
  LayoutDashboard,
  List,
  PlusCircle,
  Activity,
  Orbit,
  Menu,
  X,
} from "lucide-react";
import { SolanaWalletProvider } from "@/components/wallet-provider";
import { WalletButton } from "@/components/wallet-button";
import WebGLBackground from "@/components/webgl-background";
import { PageTransition, EASE } from "@/components/motion";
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
  { href: "/jobs/new", label: "New", icon: PlusCircle },
  { href: "/oracle", label: "Oracle", icon: Activity },
];

function isActive(href: string, location: string) {
  if (href === "/") return location === "/";
  if (href === "/jobs")
    return location.startsWith("/jobs/") && location !== "/jobs/new";
  if (href === "/jobs/new") return location === "/jobs/new";
  return location === href;
}

/* ── Brand mark ────────────────────────────────────────────── */
function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onClick}
      className="flex items-center gap-2.5 group"
      aria-label="Mappers Protocol — home"
    >
      <div className="relative w-8 h-8 flex items-center justify-center">
        <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-[#2dffb3]/30 to-[#a855f7]/30 blur-md group-hover:blur-lg transition-all duration-300" />
        <div className="relative w-8 h-8 rounded-lg bg-gradient-to-br from-[#2dffb3] to-[#19d3a2] flex items-center justify-center shadow-[0_0_20px_rgba(45,255,179,0.4)]">
          <Orbit
            className="w-[18px] h-[18px] text-[#03130c]"
            strokeWidth={2.4}
          />
        </div>
      </div>
      <div className="leading-none">
        <div className="display font-bold text-[15px] tracking-tight text-white">
          Mappers
        </div>
        <div className="text-[8px] font-mono text-[#2dffb3]/70 uppercase tracking-[0.3em] mt-0.5">
          Escrow Protocol
        </div>
      </div>
    </Link>
  );
}

/* ── Desktop floating navbar ───────────────────────────────── */
function TopBar({ location }: { location: string }) {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 24));

  return (
    <motion.header
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: EASE, delay: 0.1 }}
      className="fixed top-4 inset-x-0 z-40 hidden md:flex justify-center px-4 pointer-events-none"
    >
      <div
        className={`pointer-events-auto flex items-center gap-1 w-full max-w-3xl rounded-2xl border backdrop-blur-2xl transition-all duration-500 ${
          scrolled
            ? "bg-[#070b16]/80 border-white/[0.12] shadow-[0_16px_50px_rgba(0,0,0,0.5)]"
            : "bg-[#070b16]/40 border-white/[0.08]"
        }`}
      >
        <div className="pl-3 pr-1 py-1.5">
          <Brand />
        </div>

        {/* Center segmented nav */}
        <nav className="hidden sm:flex flex-1 items-center justify-center gap-0.5 px-2">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(href, location);
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-mono transition-colors duration-200 ${
                  active
                    ? "text-[#2dffb3]"
                    : "text-white/45 hover:text-white/85"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="topnav-pill"
                    className="absolute inset-0 rounded-xl bg-[#2dffb3]/[0.12] border border-[#2dffb3]/25 shadow-[0_0_16px_rgba(45,255,179,0.15)]"
                    transition={{ type: "spring", stiffness: 480, damping: 36 }}
                  />
                )}
                <Icon
                  className="relative w-3.5 h-3.5"
                  strokeWidth={active ? 2.4 : 1.8}
                />
                <span className="relative">{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right cluster */}
        <div className="flex items-center gap-2 pl-2 pr-2 py-1.5 ml-auto sm:ml-0">
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.06]">
            <span className="pulse-dot bg-[#2dffb3]" />
            <span className="text-[8px] font-mono uppercase tracking-[0.2em] text-white/40">
              Devnet
            </span>
          </div>
          <WalletButton compact />
        </div>
      </div>
    </motion.header>
  );
}

/* ── Mobile top bar + drawer ───────────────────────────────── */
function MobileBar({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="md:hidden fixed top-0 inset-x-0 z-40 flex items-center justify-between px-4 h-16 border-b border-white/[0.06] bg-[#05070f]/70 backdrop-blur-2xl">
      <Brand />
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
    <AnimatePresence>
      {open ? (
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
              <Brand />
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
      ) : null}
    </AnimatePresence>
  );
}

/* ── Mobile bottom dock ────────────────────────────────────── */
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

  // Close drawer on route change
  useEffect(() => setDrawerOpen(false), [location]);

  return (
    <div className="min-h-dvh w-full">
      <TopBar location={location} />
      <MobileBar onMenu={() => setDrawerOpen(true)} />
      <MobileDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        location={location}
      />

      <div className="relative flex flex-col min-h-dvh">
        {/* blueprint grid texture */}
        <div className="absolute inset-0 bg-blueprint pointer-events-none" />
        <main className="relative flex-1 flex flex-col pt-28 md:pt-32 pb-24 md:pb-10 min-w-0">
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
