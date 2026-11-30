import React from "react";
import {
  Briefcase,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  Globe,
  Mail,
  ShieldCheck,
} from "lucide-react";
import type { EngineStatus, SystemCapabilities } from "../types/chess";
import { PIECE_STYLES } from "../constants/themes";

interface AboutViewProps {
  capabilities: SystemCapabilities | null;
  engineStatus: EngineStatus;
}

const DEVELOPER_LINKS = [
  {
    label: "Portfolio Website",
    value: "rifat-bin-alam.vercel.app",
    href: "https://rifat-bin-alam.vercel.app/",
    icon: Globe,
  },
  {
    label: "GitHub",
    value: "github.com/Rifat-Bin-Alam",
    href: "https://github.com/Rifat-Bin-Alam",
    icon: Code2,
  },
  {
    label: "LinkedIn",
    value: "linkedin.com/in/rifat-bin-alam",
    href: "https://www.linkedin.com/in/rifat-bin-alam/",
    icon: Briefcase,
  },
  {
    label: "Email",
    value: "rifat5566123@gmail.com",
    href: "mailto:rifat5566123@gmail.com",
    icon: Mail,
  },
];

export const AboutView: React.FC<AboutViewProps> = ({
  capabilities,
  engineStatus,
}) => {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
      <div className="flex items-center gap-4 border-b border-[var(--cf-border)] pb-5">
        <img
          src="/brand-icon.svg"
          alt="ChessForge"
          className="h-14 w-14 rounded-2xl shadow-lg"
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--cf-text-primary)]">
            ChessForge
          </h1>
          <p className="text-sm text-emerald-400 font-medium">
            Developed by Rifat Bin Alam
          </p>
          <p className="mt-0.5 text-xs text-[var(--cf-text-muted)]">
            Version {capabilities?.appVersion ?? "1.0.0"} • Windows 11 x64 Native Desktop Suite
          </p>
        </div>
      </div>

      {/* Developer Profile & Links */}
      <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
              Rifat Bin Alam — Backend &amp; Full-Stack Developer
            </h2>
            <p className="mt-0.5 text-xs text-[var(--cf-text-secondary)]">
              Specializing in C#, ASP.NET Core/MVC, .NET, Entity Framework Core, SQL, and full-stack MERN web applications.
            </p>
          </div>
          <a
            href="https://rifat-bin-alam.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 sm:mt-0"
          >
            <Globe className="h-3.5 w-3.5" />
            Visit Portfolio
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DEVELOPER_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.label}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-3 py-2 text-xs transition hover:border-emerald-500/50 hover:bg-[var(--cf-bg-hover)]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--cf-text-muted)]">
                      {item.label}
                    </div>
                    <div className="truncate font-medium text-[var(--cf-text-primary)]">
                      {item.value}
                    </div>
                  </div>
                </div>
                <ExternalLink className="h-3 w-3 shrink-0 text-[var(--cf-text-muted)]" />
              </a>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--cf-text-primary)]">
            <Cpu className="h-4 w-4 text-emerald-400" />
            Stockfish Engine
          </div>
          <p className="mt-2 text-xs text-[var(--cf-text-secondary)]">
            {engineStatus.engineName || "Stockfish 19"} (UCI + embedded NNUE)
          </p>
          <p className="mt-1 text-[11px] text-[var(--cf-text-muted)]">
            License: GNU GPL v3.0 • Runs locally as an offline UCI child process.
          </p>
          {capabilities?.stockfishPath && (
            <p className="mt-2 break-all rounded bg-[var(--cf-bg-elevated)] p-2 font-mono text-[10px] text-[var(--cf-text-muted)]">
              {capabilities.stockfishPath}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--cf-text-primary)]">
            <Database className="h-4 w-4 text-emerald-400" />
            Local SQLite Storage
          </div>
          <p className="mt-2 text-xs text-[var(--cf-text-secondary)]">
            All matches, PGN archives, statistics, and preferences are persisted locally with zero cloud dependency.
          </p>
          {capabilities?.databasePath && (
            <p className="mt-2 break-all rounded bg-[var(--cf-bg-elevated)] p-2 font-mono text-[10px] text-[var(--cf-text-muted)]">
              {capabilities.databasePath}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--cf-text-primary)]">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Offline & Hardware Info
          </div>
          <p className="mt-2 text-xs text-[var(--cf-text-secondary)]">
            100% offline execution after installation — no internet connection required for play, engine, or review.
          </p>
          {capabilities && (
            <p className="mt-2 font-mono text-[11px] text-[var(--cf-text-muted)]">
              CPUs: {capabilities.logicalCpus} threads • RAM: {capabilities.totalMemoryMb} MB
            </p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-5">
        <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
          Verified Open-Source Assets & Credits
        </h2>
        <div className="mt-3 divide-y divide-[var(--cf-border)] text-xs">
          {Object.values(PIECE_STYLES).map((ps) => (
            <div key={ps.id} className="flex items-center justify-between py-2">
              <div>
                <span className="font-semibold text-[var(--cf-text-primary)]">
                  {ps.name} Piece Set
                </span>{" "}
                <span className="text-[var(--cf-text-muted)]">
                  by {ps.author}
                </span>
              </div>
              <span className="rounded bg-[var(--cf-bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--cf-text-secondary)]">
                {ps.licenseLabel}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between py-2">
            <div>
              <span className="font-semibold text-[var(--cf-text-primary)]">
                Chess Rules & Validation
              </span>{" "}
              <span className="text-[var(--cf-text-muted)]">chess.js</span>
            </div>
            <span className="rounded bg-[var(--cf-bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--cf-text-secondary)]">
              BSD-2-Clause
            </span>
          </div>
          <div className="flex items-center justify-between py-2">
            <div>
              <span className="font-semibold text-[var(--cf-text-primary)]">
                UI Icons & Desktop Shell
              </span>{" "}
              <span className="text-[var(--cf-text-muted)]">
                Lucide Icons & Tauri v2
              </span>
            </div>
            <span className="rounded bg-[var(--cf-bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--cf-text-secondary)]">
              ISC / MIT / Apache-2.0
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
